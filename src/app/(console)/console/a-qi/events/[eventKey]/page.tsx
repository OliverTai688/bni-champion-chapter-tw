import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionForm, AutoRefresh, SubmitButton } from '@/components/tbx/client';
import { LeaderOnlyNotice } from '@/components/tbx/members/leader-only';
import { Card, Empty, PageHeader } from '@/components/tbx/ui';
import { formatDateTime } from '@/lib/tbx/labels';
import { draftReport, listSeatDrafts } from '@/server/a-qi/drafts';
import { eventThreadKey, listThreadPosts } from '@/server/a-qi/studio';
import { findLatestSeatMapByWeekId } from '@/server/repositories/seating-workspace-repository';
import { getEventByKey } from '@/server/tbx/events';
import { getProfileAccess } from '@/server/one-to-one/access';
import { isLeader } from '@/server/tbx/viewer';
import { runMeetingPrepAction } from '../../actions';
import { DraftChip } from '../../draft-chip';
import { AQiThread } from '../../thread';

// 「現在排」 and thread replies run 阿麒 inside the request; a seat draft takes a minute or two.
export const maxDuration = 300;

export default async function AQiEventPage({ params }: { params: Promise<{ eventKey: string }> }) {
  if (!(await isLeader())) return <LeaderOnlyNotice />;
  const { eventKey } = await params;
  const event = await getEventByKey(eventKey);
  if (!event || !/^\d{4}-\d{2}-\d{2}$/.test(event.weekId)) notFound();

  const threadKey = eventThreadKey(event.weekId);
  const [posts, drafts, seatMap] = await Promise.all([
    getProfileAccess().then((access) => listThreadPosts(threadKey, { profileAccess: Boolean(access) })),
    listSeatDrafts(event.id),
    findLatestSeatMapByWeekId(event.weekId),
  ]);
  const open = drafts.find((draft) => draft.status === 'draft') ?? null;
  const openReport = open ? draftReport(open) : null;

  return (
    <div className="flex flex-col gap-5">
      <AutoRefresh seconds={15} />
      <PageHeader
        eyebrow="例會準備"
        title={event.title}
        description="阿麒在這裡排座位表草稿，你們可以在下面的對話串要它修改（例如「攝影換成黃杰」）。草稿要按「採用」才會變成正式座位表。"
        actions={
          <Link href={`/console/events/${event.weekId}/seating/grid`} className="tb-btn tb-btn-sm">
            正式座位表{seatMap ? `（第 ${seatMap.version} 版）` : ''}
          </Link>
        }
      />

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <AQiThread
          title="這場例會的對話"
          threadKey={threadKey}
          posts={posts}
          emptyHint="按右邊的「現在排」，或在這裡告訴阿麒這週的特別安排。"
          placeholder="例：攝影換成黃杰／賓2 的執事改成蘇子茵"
        />

        <div className="flex flex-col gap-5">
          <Card title="座位表草稿" aside={open ? <DraftChip draft={open} /> : null}>
            {open ? (
              <div className="flex flex-col gap-2 text-sm">
                <p className="whitespace-pre-wrap">{open.summary || '（沒有說明）'}</p>
                <p className={openReport?.ok ? 'text-tb-ok' : 'text-tb-bad'}>
                  {openReport?.ok ? '檢查通過' : `檢查沒有全部通過（${(openReport?.ruleIssues.length ?? 0) + (openReport?.attendanceIssues.length ?? 0)} 項）`}
                </p>
                <Link href={`/console/a-qi/drafts/${open.id}`} className="font-semibold">
                  看草稿、採用 →
                </Link>
              </div>
            ) : (
              <p className="text-sm text-tb-muted">目前沒有待採用的草稿。</p>
            )}
            <ActionForm action={runMeetingPrepAction} className="mt-3 flex flex-col gap-2">
              <input type="hidden" name="eventKey" value={event.weekId} />
              <SubmitButton pendingText="阿麒排座位中…（一到兩分鐘）">{open ? '重新排一版' : '現在排'}</SubmitButton>
            </ActionForm>
          </Card>

          <Card title="草稿紀錄" bodyClassName="p-0">
            {drafts.length === 0 ? (
              <div className="p-4">
                <Empty title="還沒有草稿" />
              </div>
            ) : (
              <ul className="flex flex-col">
                {drafts.map((draft) => (
                  <li key={draft.id} className="flex items-center justify-between gap-2 border-b border-tb-line px-4 py-2 text-sm last:border-b-0">
                    <Link href={`/console/a-qi/drafts/${draft.id}`}>{formatDateTime(draft.createdAt)}</Link>
                    <DraftChip draft={draft} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
