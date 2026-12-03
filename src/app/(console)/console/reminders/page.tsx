import Link from 'next/link';
import { ActionForm, SubmitButton } from '@/components/tbx/client';
import { LeaderOnlyNotice } from '@/components/tbx/members/leader-only';
import { ReminderList, ReminderTabs } from '@/components/tbx/reminders/reminder-list';
import { Card, PageHeader, Stat } from '@/components/tbx/ui';
import { taipeiDateKey } from '@/lib/tbx/labels';
import { prisma } from '@/server/db/prisma';
import { getMessageQuota } from '@/server/line/messaging';
import { getReminderViewer } from '@/server/reminders/access';
import { REMINDER_MONTHLY_PUSH_CAP, REMINDER_TABS, sentThisMonth, tabOf, toView, type ReminderView } from '@/server/reminders/service';
import { isObjectId } from '@/server/tbx/action';
import { isLeader } from '@/server/tbx/viewer';
import { createReminderAction, setGroupRemindersAction, updateReminderAction } from '@/app/(public)/reminders/actions';

export const dynamic = 'force-dynamic';

type SearchParams = Promise<{ tab?: string; chat?: string }>;

const KIND_OPTIONS = [
  { value: 'before_due', label: '期限前一天和當天' },
  { value: 'once', label: '指定日期一次' },
  { value: 'daily', label: '每天，到結束日' },
  { value: 'weekly', label: '每週' },
];

const WEEKDAY_OPTIONS = ['日', '一', '二', '三', '四', '五', '六'];

function RuleFields({ optional }: { optional?: boolean }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <label className="tb-label col-span-2">
        提醒方式
        <select name="kind" className="tb-select" defaultValue={optional ? '' : 'before_due'}>
          {optional ? <option value="">不改時間</option> : null}
          {KIND_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <label className="tb-label">
        期限
        <input type="date" name="dueOn" className="tb-input" />
      </label>
      <label className="tb-label">
        時間
        <input type="time" name="at" className="tb-input" defaultValue="09:00" step={600} />
      </label>
      <label className="tb-label">
        指定日期（一次）
        <input type="date" name="on" className="tb-input" />
      </label>
      <label className="tb-label">
        結束日（每天／每週）
        <input type="date" name="endsOn" className="tb-input" />
      </label>
      <label className="tb-label">
        每週哪天
        <select name="weekday" className="tb-select" defaultValue="-1">
          <option value="-1">—</option>
          {WEEKDAY_OPTIONS.map((label, index) => (
            <option key={label} value={index}>
              週{label}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

function EditButton({ reminder }: { reminder: ReminderView }) {
  return (
    <details className="w-full">
      <summary className="tb-btn tb-btn-sm tb-btn-quiet inline-flex cursor-pointer list-none">修改</summary>
      <ActionForm action={updateReminderAction} className="mt-3 flex flex-col gap-3">
        <input type="hidden" name="id" value={reminder.id} />
        <label className="tb-label">
          事項
          <input name="task" className="tb-input" defaultValue={reminder.task} maxLength={120} />
        </label>
        <label className="tb-label">
          負責人（用頓號或逗號分開；空白代表不改）
          <input name="assignees" className="tb-input" placeholder={reminder.assignees.map((person) => person.name).join('、')} />
        </label>
        <RuleFields optional />
        <SubmitButton pendingText="儲存中…">儲存</SubmitButton>
      </ActionForm>
    </details>
  );
}

/** Every group's reminders for leaders (PRD-008 R5.4): filter, add, edit, turn a group off, watch the quota. */
export default async function ConsoleRemindersPage({ searchParams }: { searchParams: SearchParams }) {
  if (!(await isLeader())) return <LeaderOnlyNotice />;
  const params = await searchParams;
  const tab = tabOf(params.tab);
  const chatFilter = params.chat && isObjectId(params.chat) ? params.chat : null;

  const [groups, rows, sent, quota, viewer] = await Promise.all([
    prisma.lineChat.findMany({ where: { kind: { in: ['group', 'room'] } }, orderBy: { joinedAt: 'asc' } }),
    prisma.reminder.findMany({ where: chatFilter ? { chatId: chatFilter } : {}, orderBy: [{ nextRemindAt: 'asc' }, { createdAt: 'desc' }], take: 500 }),
    sentThisMonth(),
    getMessageQuota().catch(() => ({ limit: null, used: null })),
    getReminderViewer(),
  ]);
  const userChats = await prisma.lineChat.findMany({
    where: { kind: 'user', id: { in: [...new Set(rows.map((row) => row.chatId))] } },
    select: { id: true },
  });
  const chatNames = new Map<string, { name: string; href?: string }>([
    ...groups.map((group) => [group.id, { name: group.name ?? '未命名群組', href: `/console/reminders?chat=${group.id}` }] as const),
    ...userChats.map((chat) => [chat.id, { name: '私訊阿麒' }] as const),
  ]);
  const counts = Object.fromEntries(REMINDER_TABS.map((item) => [item.key, rows.filter((row) => (item.statuses as readonly string[]).includes(row.status)).length]));
  const shown = rows.filter((row) => (tab.statuses as readonly string[]).includes(row.status));
  const manage = new Set(viewer.actor ? shown.map((row) => row.id) : []);
  const activeGroups = groups.filter((group) => !group.leftAt);
  const query = chatFilter ? `&chat=${chatFilter}` : '';

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow="阿麒"
        title="提醒"
        description="在 LINE 群組 @阿麒 或私訊阿麒交代的提醒。時間到阿麒會私訊每位負責人（一人算一則推播），負責人要加阿麒好友才收得到。"
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="待提醒" value={counts.open ?? 0} />
        <Stat label="本月提醒私訊" value={sent} total={REMINDER_MONTHLY_PUSH_CAP} />
        <Stat label="LINE 本月已用" value={quota.used ?? '—'} total={quota.limit ?? undefined} />
        <Stat label="今天" value={taipeiDateKey().slice(5).replace('-', '/')} />
      </div>
      <p className="-mt-2 text-xs text-tb-faint">
        阿麒是 LINE 輕用量方案，每月 200 則（所有推播一起算）。提醒私訊到 {REMINDER_MONTHLY_PUSH_CAP} 則就停發，網站會標「未發送」。晚上 10 點到早上 8 點不發。
      </p>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1fr_360px]">
        <div className="flex flex-col gap-3">
          <nav aria-label="群組" className="flex flex-wrap gap-1">
            <Link href={`/console/reminders?tab=${tab.key}`} className="tb-chip tb-chip-plain no-underline" aria-current={chatFilter ? undefined : 'page'}>
              全部
            </Link>
            {groups.map((group) => (
              <Link
                key={group.id}
                href={`/console/reminders?tab=${tab.key}&chat=${group.id}`}
                aria-current={chatFilter === group.id ? 'page' : undefined}
                className="tb-chip tb-chip-plain no-underline aria-[current=page]:text-tb-gold"
              >
                {group.name ?? '未命名群組'}
              </Link>
            ))}
          </nav>
          <ReminderTabs base="/console/reminders" current={tab.key} counts={counts} query={query} />
          <ReminderList
            reminders={shown.map(toView)}
            canManage={manage}
            chatNames={chatNames}
            emptyTitle={tab.key === 'open' ? '沒有待提醒的事' : `沒有${tab.label}的提醒`}
            extra={(reminder) => (reminder.status === 'cancelled' || reminder.status === 'done' ? null : <EditButton reminder={reminder} />)}
          />
        </div>

        <div className="flex flex-col gap-5">
          <Card title="新增提醒">
            <ActionForm action={createReminderAction} className="flex flex-col gap-3" resetOnSuccess>
              <label className="tb-label">
                群組
                <select name="chatId" className="tb-select" defaultValue={chatFilter ?? activeGroups[0]?.id ?? ''} required>
                  {activeGroups.map((group) => (
                    <option key={group.id} value={group.id}>
                      {group.name ?? '未命名群組'}
                    </option>
                  ))}
                </select>
              </label>
              <label className="tb-label">
                事項
                <input name="task" className="tb-input" maxLength={120} required placeholder="例如：12/17 BOD 場地佈置確認" />
              </label>
              <label className="tb-label">
                負責人（名字，用頓號分開；空白就是你自己）
                <input name="assignees" className="tb-input" placeholder="例如：蘇冠霖、陳泓睿" />
              </label>
              <label className="tb-label">
                補充
                <input name="note" className="tb-input" maxLength={200} />
              </label>
              <RuleFields />
              <SubmitButton pendingText="新增中…">新增提醒</SubmitButton>
            </ActionForm>
          </Card>

          <Card title="群組的提醒功能" bodyClassName="p-0">
            <ul className="m-0 list-none p-0">
              {activeGroups.map((group) => {
                const on = group.remindersEnabled !== false;
                return (
                  <li key={group.id} className="flex items-center gap-3 border-b border-tb-line px-4 py-3 last:border-b-0">
                    <span className="min-w-0 flex-1 text-sm">
                      <span className="block font-semibold">{group.name ?? '未命名群組'}</span>
                      <span className="text-xs text-tb-faint">{group.aiChatEnabled === false ? 'AI 對話已關，@阿麒 不會建立提醒' : on ? '開啟' : '關閉'}</span>
                    </span>
                    <ActionForm action={setGroupRemindersAction} quietSuccess>
                      <input type="hidden" name="chatId" value={group.id} />
                      <input type="hidden" name="enable" value={on ? 'false' : 'true'} />
                      <SubmitButton plain className="tb-btn-sm" pendingText="…">
                        {on ? '關閉' : '開啟'}
                      </SubmitButton>
                    </ActionForm>
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>
      </div>
    </div>
  );
}
