import Link from 'next/link';
import { AutoRefresh } from '@/components/tbx/client';
import { LeaderOnlyNotice } from '@/components/tbx/members/leader-only';
import { Card, PageHeader, Stat } from '@/components/tbx/ui';
import { formatDateTime, taipeiDateKey } from '@/lib/tbx/labels';
import { prisma } from '@/server/db/prisma';
import { listPrepMeetings } from '@/server/a-qi/meeting-prep';
import { listChainDates } from '@/server/a-qi/talent-chain';
import { MAIN_THREAD, listThreadPosts } from '@/server/a-qi/studio';
import { AI_NOT_CONFIGURED_TEXT } from '@/server/agent/config';
import { formatUsd } from '@/server/agent/pricing';
import { getAgentStatus } from '@/server/agent/runs';
import { getProfileAccess } from '@/server/one-to-one/access';
import { isLeader } from '@/server/tbx/viewer';
import { DraftChip } from './draft-chip';
import { AQiThread } from './thread';

// 阿麒 answers inside the posting request (a seat draft can take a minute or two).
export const maxDuration = 300;

export default async function AQiStudioPage() {
  if (!(await isLeader())) return <LeaderOnlyNotice />;
  const [posts, status, memoryCount, meetings, chainDates] = await Promise.all([
    getProfileAccess().then((access) => listThreadPosts(MAIN_THREAD, { profileAccess: Boolean(access) })),
    getAgentStatus(),
    prisma.agentMemory.count({ where: { isActive: true } }),
    listPrepMeetings(),
    listChainDates(),
  ]);
  const today = taipeiDateKey();
  const nextMeetings = meetings.filter((meeting) => meeting.weekId >= today).slice(0, 3);

  return (
    <div className="flex flex-col gap-5">
      <AutoRefresh seconds={15} />
      <PageHeader
        eyebrow="阿麒工作室"
        title="交流區"
        description="領導團隊和阿麒共用的對話。阿麒會回報、提案、問問題；你們可以下指令或回覆。阿麒做的東西都要幹部採用才會變成正式資料。"
      />

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_300px]">
        <AQiThread
          title="主對話串"
          threadKey={MAIN_THREAD}
          posts={posts}
          emptyHint="試著問阿麒：「下一場例會是哪天？有幾位來賓？」"
          placeholder="例：下一場例會有哪些來賓？／以後新夥伴都排在導師正後方"
        />

        <div className="flex flex-col gap-5">
          <Card title="AI" aside={status.configured ? <span className="tb-chip tb-chip-present">已設定</span> : <span className="tb-chip">未設定</span>}>
            {status.configured ? (
              <div className="flex flex-col gap-2">
                <Stat
                  value={formatUsd(status.thisMonth.totalUsd)}
                  total={formatUsd(status.monthlyBudgetUsd)}
                  label="本月 AI 費用"
                  tone={status.thisMonth.totalUsd >= status.monthlyBudgetUsd * 0.8 ? 'gold' : undefined}
                />
                <p className="text-xs text-tb-muted">
                  夥伴聊天 {formatUsd(status.thisMonth.chatUsd)} / {formatUsd(status.chatBudgetUsd)}・行政工作 {formatUsd(status.thisMonth.adminUsd)}
                </p>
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
          <Card title="例會準備" aside={<Link href="/console/a-qi/events">全部</Link>}>
            {nextMeetings.length === 0 ? (
              <p className="text-sm text-tb-muted">接下來沒有例會。</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {nextMeetings.map((meeting) => (
                  <li key={meeting.id} className="flex items-center justify-between gap-2 text-sm">
                    <Link href={`/console/a-qi/events/${meeting.weekId}`}>{meeting.title}</Link>
                    <DraftChip draft={meeting.latestDraft} />
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-2 text-xs text-tb-faint">阿麒在例會前一天 18:00 自動排座位表草稿，也可以到例會頁按「現在排」。</p>
          </Card>
          <Card title="人才接龍">
            {chainDates.length === 0 ? (
              <p className="text-sm text-tb-muted">群組裡還沒有新的人才接龍。</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {chainDates.map((item) => (
                  <li key={item.eventKey} className="flex flex-col gap-0.5 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <Link href={`/chain/${item.eventKey}`} className="tb-num">
                        {item.eventKey.slice(5).replace('-', '/')}
                      </Link>
                      <span className="flex items-center gap-1">
                        <span className="tb-chip tb-chip-guest">
                          來賓 <span className="tb-num">{item.guests}</span>
                        </span>
                        {item.pending > 0 ? (
                          <span className="tb-chip tb-chip-late">
                            待確認 <span className="tb-num">{item.pending}</span>
                          </span>
                        ) : null}
                        {item.hasMeeting ? null : <span className="tb-chip tb-chip-plain">例會尚未建立</span>}
                      </span>
                    </div>
                    <span className="text-xs text-tb-faint">更新於 {formatDateTime(item.lastUpdatedAt)}</span>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-2 text-xs text-tb-faint">
              阿麒從有記錄的群組不出聲地收錄人才接龍，依例會日期整理（今天以後），例會還沒建立也收得到。點日期看完整接龍；匯入成正式來賓的功能在下一批。
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}
