import 'server-only';

import { taipeiDateKey } from '@/lib/tbx/labels';
import { prisma } from '@/server/db/prisma';
import { getAgentConfig } from '@/server/agent/config';
import { budgetTokens } from '@/server/agent/provider';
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

export interface AgentStatus {
  configured: boolean;
  auth: string;
  provider: string;
  models: { digest: string; studio: string };
  dailyTokenBudget: number;
  tokensToday: number;
  runsToday: number;
  lastRun: { job: string; status: string; startedAt: Date } | null;
}

export async function getAgentStatus(): Promise<AgentStatus> {
  const config = getAgentConfig();
  const [today, lastRun] = await Promise.all([
    tokensUsedToday(),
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
    lastRun,
  };
}
