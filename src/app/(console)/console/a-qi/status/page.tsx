import { ActionForm, SubmitButton } from '@/components/tbx/client';
import { LeaderOnlyNotice } from '@/components/tbx/members/leader-only';
import { Card, Empty, PageHeader, Stat } from '@/components/tbx/ui';
import { formatDateTime } from '@/lib/tbx/labels';
import { prisma } from '@/server/db/prisma';
import { AI_NOT_CONFIGURED_TEXT } from '@/server/agent/config';
import { formatUsd } from '@/server/agent/pricing';
import { getAgentStatus } from '@/server/agent/runs';
import { isLeader } from '@/server/tbx/viewer';
import { checkAgentAction } from '../actions';

// AI status, connection test and the log of 阿麒's work.

const JOB_LABEL: Record<string, string> = {
  digest: '讀群組',
  meeting_prep: '例會準備',
  studio_reply: '交流區回覆',
  line_reply: 'LINE 回覆',
  check: '連線測試',
};

const STATUS_LABEL: Record<string, string> = {
  running: '進行中',
  ok: '完成',
  failed: '失敗',
  skipped_budget: '超過用量，略過',
};

const SKIP_LABEL: Record<string, string> = {
  daily: '今天的 token 上限',
  month_chat: '本月聊天額度用完',
  month_total: '本月額度用完',
};

const AUTH_LABEL: Record<string, string> = { api_key: 'API 金鑰', federation: '身份聯合（Vercel OIDC）' };

const TRIGGER_LABEL: Record<string, string> = { cron: '排程', leader: '幹部', webhook: 'LINE' };

function formatTokens(value: number) {
  return value >= 10_000 ? `${Math.round(value / 1000).toLocaleString('zh-TW')}k` : value.toLocaleString('zh-TW');
}

export default async function AQiStatusPage() {
  if (!(await isLeader())) return <LeaderOnlyNotice />;
  const [status, runs] = await Promise.all([
    getAgentStatus(),
    prisma.agentRun.findMany({ orderBy: { startedAt: 'desc' }, take: 50 }),
  ]);
  const overBudget = status.tokensToday >= status.dailyTokenBudget;
  // ARC-009 §8.1: two months in a row at 80% of the cap is when to talk with the chapter about a budget.
  const reviewLine = status.monthlyBudgetUsd * 0.8;
  const talkToChapter = status.thisMonth.totalUsd >= reviewLine && status.lastMonth.totalUsd >= reviewLine;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow="阿麒工作室"
        title="AI 狀態"
        description="阿麒用的模型、這個月的費用、今天的用量，以及每一次工作的紀錄。"
      />

      <Card
        title="AI 狀態"
        aside={status.configured ? <span className="tb-chip tb-chip-present">已設定</span> : <span className="tb-chip">AI 未設定</span>}
      >
        <div className="flex flex-col gap-4 text-sm">
          {status.configured ? (
            <>
              <div className="flex flex-wrap gap-y-3">
                <Stat
                  value={formatUsd(status.thisMonth.totalUsd)}
                  total={formatUsd(status.monthlyBudgetUsd)}
                  label="本月 AI 費用"
                  hint="台灣時間每月 1 號重算。到上限時，阿麒說「需要休息」，下個月 1 號恢復。"
                  tone={status.thisMonth.totalUsd >= reviewLine ? 'gold' : undefined}
                />
                <Stat
                  value={formatUsd(status.thisMonth.chatUsd)}
                  total={formatUsd(status.chatBudgetUsd)}
                  label="夥伴聊天"
                  hint="夥伴在 LINE 找阿麒。用完時只有聊天休息。"
                  tone={status.thisMonth.chatUsd >= status.chatBudgetUsd ? 'bad' : undefined}
                />
                <Stat
                  value={formatUsd(status.thisMonth.adminUsd)}
                  label={`行政工作（保留 ${formatUsd(status.adminReserveUsd)}）`}
                  hint="幹部在 LINE 或交流區的要求、例會準備。聊天用不到這一份。"
                />
                <Stat value={formatUsd(status.lastMonth.totalUsd)} label="上個月 AI 費用" />
              </div>
              {talkToChapter ? (
                <p className="rounded-lg border border-tb-line p-3 text-sm">
                  這個月和上個月都用到上限的 80%（{formatUsd(reviewLine)}）以上，可以帶著用量跟分會討論預算了。
                </p>
              ) : null}
              <div className="flex flex-wrap gap-y-3">
                <Stat
                  value={formatTokens(status.tokensToday)}
                  total={formatTokens(status.dailyTokenBudget)}
                  label="今天的 token 用量"
                  hint="台灣時間 0 點重算。超過時，排程的工作會略過，幹部按的照常執行。"
                  tone={overBudget ? 'bad' : undefined}
                />
                <Stat value={status.runsToday} label="今天執行次數" />
              </div>
              <p className="text-xs text-tb-muted">
                模型：夥伴聊天 {status.models.chat}・幹部的要求、例會準備和交流區 {status.models.studio}・讀群組 {status.models.digest}
                {status.provider === 'fake' ? '（本機測試用的假模型）' : `・登入方式：${AUTH_LABEL[status.auth] ?? status.auth}`}
              </p>
              <ActionForm action={checkAgentAction}>
                <SubmitButton plain pendingText="阿麒回覆中…">
                  連線測試
                </SubmitButton>
              </ActionForm>
            </>
          ) : (
            <p>
              {AI_NOT_CONFIGURED_TEXT}擁有者在 Vercel 設定 <code>ANTHROPIC_API_KEY</code>，或設定身份聯合（
              <code>ANTHROPIC_FEDERATION_RULE_ID</code>、<code>ANTHROPIC_ORGANIZATION_ID</code>），重新部署後，這裡會顯示用量，也可以做連線測試。
            </p>
          )}
        </div>
      </Card>

      <Card title="最近的工作" bodyClassName="p-0">
        {runs.length === 0 ? (
          <div className="p-4">
            <Empty title="阿麒還沒有做過任何工作" />
          </div>
        ) : (
          <div className="tb-table-wrap">
            <table className="tb-table">
              <thead>
                <tr>
                  <th>時間</th>
                  <th>工作</th>
                  <th>來源</th>
                  <th>模型</th>
                  <th>輸入</th>
                  <th>輸出</th>
                  <th>狀態</th>
                </tr>
              </thead>
              <tbody>
                {runs.map((run) => (
                  <tr key={run.id}>
                    <td className="text-xs text-tb-muted">{formatDateTime(run.startedAt)}</td>
                    <td>{JOB_LABEL[run.job] ?? run.job}</td>
                    <td className="text-xs">{TRIGGER_LABEL[run.trigger] ?? run.trigger}</td>
                    <td className="text-xs">{run.model}</td>
                    <td className="tb-num">
                      {formatTokens(run.inputTokens + run.cacheWriteTokens + run.cacheReadTokens)}
                      {run.cacheReadTokens > 0 ? <div className="text-[11px] text-tb-faint">快取 {formatTokens(run.cacheReadTokens)}</div> : null}
                    </td>
                    <td className="tb-num">{formatTokens(run.outputTokens)}</td>
                    <td className="text-xs">
                      {STATUS_LABEL[run.status] ?? run.status}
                      {run.status === 'skipped_budget' && run.stopReason ? (
                        <div className="text-tb-faint">{SKIP_LABEL[run.stopReason] ?? run.stopReason}</div>
                      ) : null}
                      {run.error ? <div className="max-w-[32ch] break-words text-tb-faint">{run.error}</div> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
