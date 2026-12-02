import Link from 'next/link';
import type { AgentPost } from '@prisma/client';
import { ActionForm, SubmitButton } from '@/components/tbx/client';
import { Card, Empty } from '@/components/tbx/ui';
import { stripMarkdown } from '@/lib/plain-text';
import { formatDateTime } from '@/lib/tbx/labels';
import { MAX_POST_LENGTH } from '@/server/a-qi/studio';
import { postToThreadAction } from './actions';

const KIND_LABEL: Record<string, string> = {
  observation: '觀察',
  proposal: '提案',
  report: '回報',
  question: '問題',
};

/** One 交流區 thread: the posts, oldest first, and the composer. Shared by the main and event threads. */
export function AQiThread({
  title,
  threadKey,
  posts,
  emptyHint,
  placeholder,
}: {
  title: string;
  threadKey: string;
  posts: AgentPost[];
  emptyHint: string;
  placeholder: string;
}) {
  return (
    <Card title={title} aside={<span>每 15 秒自動更新</span>} bodyClassName="p-0">
      {posts.length === 0 ? (
        <div className="p-4">
          <Empty title="還沒有對話" hint={emptyHint} />
        </div>
      ) : (
        <ol className="flex flex-col">
          {posts.map((post) => {
            const fromAQi = post.authorRole === 'a_qi';
            return (
              <li key={post.id} className={`flex flex-col gap-1 border-b border-tb-line px-4 py-3 last:border-b-0 ${fromAQi ? 'bg-tb-surf2' : ''}`}>
                <div className="flex flex-wrap items-baseline gap-2 text-xs text-tb-muted">
                  <span className="font-semibold text-tb-text">{post.author}</span>
                  {fromAQi ? <span className="tb-chip tb-chip-gold">阿麒</span> : <span className="tb-chip tb-chip-plain">幹部</span>}
                  {KIND_LABEL[post.kind] ? <span className="tb-chip tb-chip-plain">{KIND_LABEL[post.kind]}</span> : null}
                  <span>{formatDateTime(post.createdAt)}</span>
                </div>
                <p className={`whitespace-pre-wrap break-words text-sm ${post.kind === 'error' ? 'text-tb-faint' : ''}`}>
                  {fromAQi ? stripMarkdown(post.body) : post.body}
                </p>
                {post.draftId ? (
                  <Link href={`/console/a-qi/drafts/${post.draftId}`} className="self-start text-sm font-semibold">
                    看座位表草稿 →
                  </Link>
                ) : null}
              </li>
            );
          })}
        </ol>
      )}
      <div className="border-t border-tb-line p-3">
        <ActionForm action={postToThreadAction} resetOnSuccess quietSuccess className="flex flex-col gap-2">
          <input type="hidden" name="threadKey" value={threadKey} />
          <label className="sr-only" htmlFor={`thread-${threadKey}`}>
            發文
          </label>
          <textarea
            id={`thread-${threadKey}`}
            name="body"
            className="tb-textarea"
            rows={3}
            maxLength={MAX_POST_LENGTH}
            required
            placeholder={placeholder}
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-tb-faint">阿麒通常幾秒到半分鐘內回覆；排座位草稿要一到兩分鐘。</span>
            <SubmitButton pendingText="阿麒思考中…">送出</SubmitButton>
          </div>
        </ActionForm>
      </div>
    </Card>
  );
}
