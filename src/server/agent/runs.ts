import 'server-only';

import { taipeiDateKey } from '@/lib/tbx/labels';
import { prisma } from '@/server/db/prisma';
import { chatBudgetUsd, getAgentConfig, type AgentConfig, type BudgetPool } from '@/server/agent/config';
import { budgetTokens } from '@/server/agent/provider';
import { formatUsd, usageCostUsd } from '@/server/agent/pricing';
import { logOperation } from '@/server/tbx/log';

/** Daily token budget (ARC-009 §8). Days run on Taiwan time. */

export function taipeiDayStart(now: Date = new Date()) {
  return new Date(`${taipeiDateKey(now)}T00:00:00+08:00`);
}

export async function tokensUsedToday(now: Date = new Date()) {
  const { _sum, _count } = await prisma.agentRun.aggregate({
    where: { startedAt: { gte: taipeiDayStart(now) } },
    _sum: { inputTokens: true, outputTokens: true, cacheReadTokens: true, cacheWriteTokens: true },
    _count: { _all: true },
  });
  return {
    tokens: budgetTokens({
      inputTokens: _sum.inputTokens ?? 0,
      outputTokens: _sum.outputTokens ?? 0,
      cacheReadTokens: _sum.cacheReadTokens ?? 0,
      cacheWriteTokens: _sum.cacheWriteTokens ?? 0,
    }),
    runs: _count._all,
  };
}

const BUDGET_NOTICE_ACTION = 'agent_budget_exceeded';

/**
 * Tells leaders once a day, in 交流區's main thread, that automatic work stopped for the budget.
 * The operation log entry is the once-a-day marker and the audit record.
 */
export async function noticeBudgetExceededOnce(used: number, budget: number, job: string) {
  const already = await prisma.operationLog.findFirst({
    where: { action: BUDGET_NOTICE_ACTION, createdAt: { gte: taipeiDayStart() } },
    select: { id: true },
  });
  if (already) return false;
  await logOperation({
    actorRole: 'system',
    actorName: '阿麒',
    action: BUDGET_NOTICE_ACTION,
    targetType: 'AgentRun',
    metadata: { used, budget, job },
  });
  await prisma.agentPost.create({
    data: {
      threadKey: 'main',
      author: '阿麒',
      authorRole: 'a_qi',
      kind: 'report',
      body: `今天的 AI 用量已經到上限（${used.toLocaleString('zh-TW')} / ${budget.toLocaleString('zh-TW')} token），排程的工作先暫停，明天台灣時間 0 點恢復。幹部在這裡發文，阿麒照常回覆。`,
      replyToId: null,
      draftId: null,
      noteIds: [],
      runId: null,
    },
  });
  return true;
}

/*
 * Monthly budget in US dollars (ARC-009 §8.1). Months run on Taiwan time. Members' chat spends the chat
 * share; leaders' work spends the rest, so chat can never use up the admin reserve.
 */

/** Stop a little before the line: a run's cost is only known once it ends. */
const RUN_HEADROOM_USD = 0.5;

/** First moment of a Taiwan calendar month; `offset` -1 is last month. */
export function taipeiMonthStart(now: Date = new Date(), offset = 0) {
  const [year, month] = taipeiDateKey(now).split('-').map(Number);
  const first = new Date(Date.UTC(year, month - 1 + offset, 1));
  const key = `${first.getUTCFullYear()}-${String(first.getUTCMonth() + 1).padStart(2, '0')}`;
  return new Date(`${key}-01T00:00:00+08:00`);
}

export interface MonthSpend {
  totalUsd: number;
  chatUsd: number;
  adminUsd: number;
  runs: number;
}

/** Runs written before the pool was recorded: LINE replies were chat, everything else leaders' work. */
function poolOf(job: string, pool: string | null): BudgetPool {
  if (pool === 'chat' || pool === 'admin') return pool;
  return job === 'line_reply' || job === 'member_reply' ? 'chat' : 'admin';
}

export async function spendBetween(from: Date, to?: Date): Promise<MonthSpend> {
  // A plain read, summed here: Prisma's MongoDB groupBy panics on runs that predate the budgetPool field.
  const runs = await prisma.agentRun.findMany({
    where: { startedAt: to ? { gte: from, lt: to } : { gte: from } },
    select: { model: true, job: true, budgetPool: true, inputTokens: true, outputTokens: true, cacheReadTokens: true, cacheWriteTokens: true },
  });
  const spend: MonthSpend = { totalUsd: 0, chatUsd: 0, adminUsd: 0, runs: runs.length };
  for (const run of runs) {
    const cost = usageCostUsd(run.model, run);
    spend.totalUsd += cost;
    if (poolOf(run.job, run.budgetPool) === 'chat') spend.chatUsd += cost;
    else spend.adminUsd += cost;
  }
  return spend;
}

export type MonthlyBlock = 'month_total' | 'month_chat';

/** Whether a run from this pool must wait for next month. */
export async function monthlyBudgetBlock(pool: BudgetPool, config: AgentConfig = getAgentConfig()) {
  const spend = await spendBetween(taipeiMonthStart());
  let block: MonthlyBlock | null = null;
  if (spend.totalUsd + RUN_HEADROOM_USD >= config.monthlyBudgetUsd) block = 'month_total';
  else if (pool === 'chat' && spend.chatUsd + RUN_HEADROOM_USD >= chatBudgetUsd(config)) block = 'month_chat';
  return { block, spend };
}

export const BUDGET_TEXT = {
  daily: '今天的 AI 用量已經到上限，排程的工作先略過，明天恢復。',
  month_chat: '這個月大家聊天的 AI 額度用完了，阿麒需要休息，下個月 1 號回來。',
  month_total: '這個月的 AI 額度用完了，阿麒需要休息，下個月 1 號回來。',
} as const;

const MONTHLY_NOTICE_ACTION: Record<MonthlyBlock, string> = {
  month_chat: 'agent_monthly_chat_budget_exceeded',
  month_total: 'agent_monthly_budget_exceeded',
};

/** Tells leaders once a month, in 交流區's main thread, which share of the monthly budget ran out. */
export async function noticeMonthlyBudgetOnce(block: MonthlyBlock, spend: MonthSpend, config: AgentConfig = getAgentConfig()) {
  const action = MONTHLY_NOTICE_ACTION[block];
  const already = await prisma.operationLog.findFirst({
    where: { action, createdAt: { gte: taipeiMonthStart() } },
    select: { id: true },
  });
  if (already) return false;
  await logOperation({
    actorRole: 'system',
    actorName: '阿麒',
    action,
    targetType: 'AgentRun',
    metadata: { totalUsd: spend.totalUsd, chatUsd: spend.chatUsd, adminUsd: spend.adminUsd, budgetUsd: config.monthlyBudgetUsd },
  });
  const body =
    block === 'month_chat'
      ? `這個月夥伴聊天的額度用完了（${formatUsd(spend.chatUsd)} / ${formatUsd(chatBudgetUsd(config))}）。夥伴找阿麒聊天會收到「需要休息，下個月 1 號回來」；幹部的工作用行政保留額度，照常進行。`
      : `這個月的 AI 額度用完了（${formatUsd(spend.totalUsd)} / ${formatUsd(config.monthlyBudgetUsd)}），阿麒下個月 1 號恢復。這段時間排座位和例會準備請用手動的方式。`;
  await prisma.agentPost.create({
    data: { threadKey: 'main', author: '阿麒', authorRole: 'a_qi', kind: 'report', body, replyToId: null, draftId: null, noteIds: [], runId: null },
  });
  return true;
}

export interface AgentStatus {
  configured: boolean;
  auth: string;
  provider: string;
  models: { digest: string; studio: string };
  dailyTokenBudget: number;
  tokensToday: number;
  runsToday: number;
  monthlyBudgetUsd: number;
  adminReserveUsd: number;
  chatBudgetUsd: number;
  thisMonth: MonthSpend;
  lastMonth: MonthSpend;
  lastRun: { job: string; status: string; startedAt: Date } | null;
}

export async function getAgentStatus(): Promise<AgentStatus> {
  const config = getAgentConfig();
  const [today, thisMonth, lastMonth, lastRun] = await Promise.all([
    tokensUsedToday(),
    spendBetween(taipeiMonthStart()),
    spendBetween(taipeiMonthStart(new Date(), -1), taipeiMonthStart()),
    prisma.agentRun.findFirst({ orderBy: { startedAt: 'desc' }, select: { job: true, status: true, startedAt: true } }),
  ]);
  return {
    configured: config.configured,
    auth: config.auth,
    provider: config.provider,
    models: config.models,
    dailyTokenBudget: config.dailyTokenBudget,
    tokensToday: today.tokens,
    runsToday: today.runs,
    monthlyBudgetUsd: config.monthlyBudgetUsd,
    adminReserveUsd: config.adminReserveUsd,
    chatBudgetUsd: chatBudgetUsd(config),
    thisMonth,
    lastMonth,
    lastRun,
  };
}
