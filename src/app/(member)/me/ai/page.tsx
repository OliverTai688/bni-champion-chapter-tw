import Link from 'next/link';
import { ActionForm, SubmitButton } from '@/components/tbx/client';
import { stripMarkdown } from '@/lib/plain-text';
import { formatDateTime } from '@/lib/tbx/labels';
import { MAX_MEMBER_MESSAGE, listMemberThread } from '@/server/a-qi/member-ai';
import { getViewer } from '@/server/tbx/viewer';
import { askAQiAction, cancelIntentAction, confirmIntentAction } from './actions';

// 阿麒 answers inside the request; a few tool calls take 10–30 seconds.
export const maxDuration = 300;

const CARD_STATUS: Record<string, string> = {
  applied: '已登記',
  dismissed: '沒有登記',
};

const EXAMPLES = ['下週四我要請假', '12/17 找王小明代理', '我今天坐哪裡？', '我的燈號是什麼？怎麼升燈？'];

export default async function MemberAiPage() {
  const viewer = await getViewer();
  const me = viewer.member!;
  const thread = await listMemberThread(me.id);

  return (
    <>
      <div>
        <div className="tb-eyebrow">我的 AI</div>
        <h1 className="mt-1 text-2xl font-bold">問阿麒</h1>
        <p className="mt-1 text-sm text-tb-muted">
          一句話請假、找代理、查自己的座位和燈號。阿麒只看得到你自己的資料；請假和代理會先給你確認卡，你按「確認送出」才會登記。這裡的對話只有你看得到。
        </p>
      </div>

      {thread.length === 0 ? (
        <section className="tb-card flex flex-col gap-2 p-4 text-sm">
          <p className="font-bold">可以這樣問</p>
          <ul className="m-0 list-none p-0 text-tb-muted">
            {EXAMPLES.map((example) => (
              <li key={example}>・{example}</li>
            ))}
          </ul>
        </section>
      ) : (
        <ol className="tb-card m-0 flex list-none flex-col p-0">
          {thread.map(({ post, cards }) => {
            const fromAQi = post.authorRole === 'a_qi';
            return (
              <li key={post.id} className={`flex flex-col gap-2 border-b border-tb-line px-4 py-3 last:border-b-0 ${fromAQi ? 'bg-tb-surf2' : ''}`}>
                <div className="flex items-baseline gap-2 text-xs text-tb-muted">
                  <span className="font-semibold text-tb-text">{fromAQi ? '阿麒' : '我'}</span>
                  <span>{formatDateTime(post.createdAt)}</span>
                </div>
                <p className={`whitespace-pre-wrap break-words text-sm ${post.kind === 'error' ? 'text-tb-faint' : ''}`}>
                  {fromAQi ? stripMarkdown(post.body) : post.body}
                </p>
                {cards.map((card) => (
                  <div key={card.id} className="flex flex-col gap-2 rounded-lg border border-tb-line bg-tb-surf p-3">
                    <p className="text-sm font-bold">{card.summary}</p>
                    {card.status === 'pending' ? (
                      <div className="flex flex-wrap gap-2">
                        <ActionForm action={confirmIntentAction}>
                          <input type="hidden" name="noteId" value={card.id} />
                          <SubmitButton pendingText="登記中…">確認送出</SubmitButton>
                        </ActionForm>
                        <ActionForm action={cancelIntentAction}>
                          <input type="hidden" name="noteId" value={card.id} />
                          <SubmitButton plain pendingText="處理中…">
                            取消
                          </SubmitButton>
                        </ActionForm>
                      </div>
                    ) : (
                      <span className="tb-chip tb-chip-plain self-start">{CARD_STATUS[card.status] ?? card.status}</span>
                    )}
                  </div>
                ))}
              </li>
            );
          })}
        </ol>
      )}

      <section className="tb-card p-4">
        <ActionForm action={askAQiAction} resetOnSuccess quietSuccess className="flex flex-col gap-3">
          <label className="tb-label" htmlFor="me-ai-message">
            跟阿麒說
            <textarea
              id="me-ai-message"
              name="message"
              className="tb-textarea"
              rows={3}
              maxLength={MAX_MEMBER_MESSAGE}
              required
              placeholder="例：下週四我要請假"
            />
          </label>
          <div>
            <SubmitButton pendingText="阿麒想一下…">送出</SubmitButton>
          </div>
        </ActionForm>
      </section>

      <section className="flex flex-col gap-2 text-sm">
        <p className="text-tb-muted">也可以直接用這些頁面：</p>
        <div className="flex flex-wrap gap-2">
          <Link href="/me/events" className="tb-btn">
            請假或找代理
          </Link>
          <Link href="/me" className="tb-btn">
            我的座位與簽到
          </Link>
          <Link href="/me/scorecard" className="tb-btn">
            我的燈號
          </Link>
        </div>
      </section>
    </>
  );
}
