import Link from 'next/link';
import { ActionForm, AutoRefresh, SubmitButton } from '@/components/tbx/client';
import { LeaderOnlyNotice } from '@/components/tbx/members/leader-only';
import { Card, Empty, PageHeader, Stat } from '@/components/tbx/ui';
import { stripMarkdown } from '@/lib/plain-text';
import { formatDateTime } from '@/lib/tbx/labels';
import { prisma } from '@/server/db/prisma';
import { MAIN_THREAD, MAX_POST_LENGTH, listThreadPosts } from '@/server/a-qi/studio';
import { AI_NOT_CONFIGURED_TEXT } from '@/server/agent/config';
import { getAgentStatus } from '@/server/agent/runs';
import { isLeader } from '@/server/tbx/viewer';
import { postToThreadAction } from './actions';

// 阿麒 answers inside the posting request, so the action needs more than the default time.
export const maxDuration = 120;

const KIND_LABEL: Record<string, string> = {
  observation: '觀察',
  proposal: '提案',
  report: '回報',
  question: '問題',
};

function formatTokens(value: number) {
  return value >= 10_000 ? `${Math.round(value / 1000).toLocaleString('zh-TW')}k` : value.toLocaleString('zh-TW');
}

export default async function AQiStudioPage() {
  if (!(await isLeader())) return <LeaderOnlyNotice />;
  const [posts, status, memoryCount] = await Promise.all([
    listThreadPosts(MAIN_THREAD),
    getAgentStatus(),
    prisma.agentMemory.count({ where: { isActive: true } }),
  ]);

  return (
    <div className="flex flex-col gap-5">
      <AutoRefresh seconds={15} />
      <PageHeader
        eyebrow="阿麒工作室"
        title="交流區"
        description="領導團隊和阿麒共用的對話。阿麒會回報、提案、問問題；你們可以下指令或回覆。阿麒做的東西都要幹部採用才會變成正式資料。"
      />

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_300px]">
        <Card title="主對話串" aside={<span>每 15 秒自動更新</span>} bodyClassName="p-0">
          {posts.length === 0 ? (
            <div className="p-4">
              <Empty title="還沒有對話" hint="試著問阿麒：「下一場例會是哪天？有幾位來賓？」" />
            </div>
          ) : (
            <ol className="flex flex-col">
              {posts.map((post) => {
                const fromAQi = post.authorRole === 'a_qi';
                return (
                  <li
                    key={post.id}
                    className={`flex flex-col gap-1 border-b border-tb-line px-4 py-3 last:border-b-0 ${fromAQi ? 'bg-tb-surf2' : ''}`}
                  >
                    <div className="flex flex-wrap items-baseline gap-2 text-xs text-tb-muted">
                      <span className="font-semibold text-tb-text">{post.author}</span>
                      {fromAQi ? <span className="tb-chip tb-chip-gold">阿麒</span> : <span className="tb-chip tb-chip-plain">幹部</span>}
                      {KIND_LABEL[post.kind] ? <span className="tb-chip tb-chip-plain">{KIND_LABEL[post.kind]}</span> : null}
                      <span>{formatDateTime(post.createdAt)}</span>
                    </div>
                    <p className={`whitespace-pre-wrap break-words text-sm ${post.kind === 'error' ? 'text-tb-faint' : ''}`}>{fromAQi ? stripMarkdown(post.body) : post.body}</p>
                  </li>
                );
              })}
            </ol>
          )}
          <div className="border-t border-tb-line p-3">
            <ActionForm action={postToThreadAction} resetOnSuccess quietSuccess className="flex flex-col gap-2">
              <input type="hidden" name="threadKey" value={MAIN_THREAD} />
              <label className="sr-only" htmlFor="studio-body">
                發文
              </label>
              <textarea
                id="studio-body"
                name="body"
                className="tb-textarea"
                rows={3}
                maxLength={MAX_POST_LENGTH}
                required
                placeholder="例：下一場例會有哪些來賓？／以後新夥伴都排在導師正後方"
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-tb-faint">阿麒通常幾秒到半分鐘內回覆。</span>
                <SubmitButton pendingText="阿麒思考中…">送出</SubmitButton>
              </div>
            </ActionForm>
          </div>
        </Card>

        <div className="flex flex-col gap-5">
          <Card title="AI" aside={status.configured ? <span className="tb-chip tb-chip-present">已設定</span> : <span className="tb-chip">未設定</span>}>
            {status.configured ? (
              <div className="flex flex-col gap-2">
                <Stat
                  value={formatTokens(status.tokensToday)}
                  total={formatTokens(status.dailyTokenBudget)}
                  label="今天的 token 用量"
                  tone={status.tokensToday >= status.dailyTokenBudget ? 'bad' : undefined}
                />
                <Link href="/console/a-qi/status" className="text-xs">
                  看每一次工作的紀錄
                </Link>
              </div>
            ) : (
              <p className="text-sm">{AI_NOT_CONFIGURED_TEXT}</p>
            )}
          </Card>
          <Card title="記憶">
            <p className="text-sm">
              阿麒記住了 <span className="tb-num font-semibold">{memoryCount}</span> 件事。
            </p>
            <Link href="/console/a-qi/memory" className="text-xs">
              查看、修改或刪除
            </Link>
          </Card>
          <Card title="之後會出現在這裡">
            <p className="text-xs text-tb-muted">待確認的事項（阿麒從群組整理出來的來賓、請假、代理）和座位表草稿，會在下一批功能上線後顯示。</p>
          </Card>
        </div>
      </div>
    </div>
  );
}
