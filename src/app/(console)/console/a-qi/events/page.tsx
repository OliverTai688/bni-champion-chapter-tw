import Link from 'next/link';
import { LeaderOnlyNotice } from '@/components/tbx/members/leader-only';
import { Card, Empty, PageHeader } from '@/components/tbx/ui';
import { formatDateTime, taipeiDateKey } from '@/lib/tbx/labels';
import { listPrepMeetings } from '@/server/a-qi/meeting-prep';
import { isLeader } from '@/server/tbx/viewer';
import { DraftChip } from '../draft-chip';

export default async function AQiEventsPage() {
  if (!(await isLeader())) return <LeaderOnlyNotice />;
  const meetings = await listPrepMeetings(10);
  const today = taipeiDateKey();

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow="阿麒工作室"
        title="例會準備"
        description="阿麒在例會前一天 18:00 自動排座位表草稿。打開一場例會可以看草稿、要阿麒修改，或按「現在排」。草稿要幹部採用才會變成正式座位表。"
      />
      <Card title="例會" bodyClassName="p-0">
        {meetings.length === 0 ? (
          <div className="p-4">
            <Empty title="接下來沒有例會" hint="到「活動」建立下一場例會後，這裡就會出現。" />
          </div>
        ) : (
          <ul className="flex flex-col">
            {meetings.map((meeting) => (
              <li key={meeting.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-tb-line px-4 py-3 last:border-b-0">
                <div className="flex flex-col">
                  <Link href={`/console/a-qi/events/${meeting.weekId}`} className="font-semibold">
                    {meeting.title}
                  </Link>
                  <span className="text-xs text-tb-muted">
                    {meeting.weekId < today ? '已經過了・' : ''}
                    {meeting.seatMapVersion ? `正式座位表第 ${meeting.seatMapVersion} 版` : '還沒有正式座位表'}
                    {meeting.latestDraft ? `・草稿 ${formatDateTime(meeting.latestDraft.createdAt)}` : ''}
                  </span>
                </div>
                <DraftChip draft={meeting.latestDraft} />
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
