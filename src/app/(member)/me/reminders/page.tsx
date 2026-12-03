import Link from 'next/link';
import { A_QI_ADD_FRIEND_URL } from '@/lib/line-client';
import { ReminderList, ReminderTabs } from '@/components/tbx/reminders/reminder-list';
import { prisma } from '@/server/db/prisma';
import { getReminderViewer, visibleGroups } from '@/server/reminders/access';
import { REMINDER_TABS, canManage, listMemberReminders, tabOf, toView } from '@/server/reminders/service';
import { getViewer } from '@/server/tbx/viewer';

type SearchParams = Promise<{ tab?: string; focus?: string }>;

/** Reminders assigned to me or created by me, across groups (PRD-008 R5.5). */
export default async function MyRemindersPage({ searchParams }: { searchParams: SearchParams }) {
  const viewer = await getViewer();
  const me = viewer.member!;
  const reminderViewer = await getReminderViewer();
  const params = await searchParams;

  const [rows, groups] = await Promise.all([listMemberReminders(me.id, { take: 300 }), visibleGroups(reminderViewer)]);
  const chats = await prisma.lineChat.findMany({ where: { id: { in: [...new Set(rows.map((row) => row.chatId))] } }, select: { id: true, name: true, kind: true } });
  const visible = new Set(groups.map((group) => group.id));
  const chatNames = new Map(
    chats.map((chat) => [
      chat.id,
      chat.kind === 'user' ? { name: '私訊阿麒' } : { name: chat.name ?? 'LINE 群組', href: visible.has(chat.id) ? `/reminders/${chat.id}` : undefined },
    ]),
  );
  const focusParam = typeof params.focus === 'string' && /^[a-f0-9]{24}$/i.test(params.focus) ? params.focus : null;
  const focused = focusParam ? rows.find((row) => row.id === focusParam) ?? null : null;
  // Opened from a LINE card row: show the tab that reminder is in, unless a tab was picked.
  const tab = tabOf(params.tab ?? (focused ? REMINDER_TABS.find((item) => (item.statuses as readonly string[]).includes(focused.status))?.key : undefined));
  const counts = Object.fromEntries(REMINDER_TABS.map((item) => [item.key, rows.filter((row) => (item.statuses as readonly string[]).includes(row.status)).length]));
  const shown = rows.filter((row) => (tab.statuses as readonly string[]).includes(row.status));
  const actor = reminderViewer.actor;
  const manage = new Set(actor ? shown.filter((row) => canManage(row, actor)).map((row) => row.id) : []);

  return (
    <>
      <div>
        <div className="tb-eyebrow">提醒</div>
        <h1 className="mt-1 text-2xl font-bold">我的提醒</h1>
        <p className="mt-1 text-sm text-tb-muted">
          交代給你的，和你請阿麒提醒的。時間到阿麒會私訊你，要先
          <a href={A_QI_ADD_FRIEND_URL}>加阿麒好友</a>。
        </p>
      </div>

      <ReminderTabs base="/me/reminders" current={tab.key} counts={counts} />
      <ReminderList
        reminders={shown.map(toView)}
        canManage={manage}
        chatNames={chatNames}
        focusId={focused?.id ?? null}
        emptyTitle={tab.key === 'open' ? '沒有待提醒的事' : `沒有${tab.label}的提醒`}
        emptyHint={tab.key === 'open' ? '私訊阿麒「提醒我 12/9 前交簡報」，或在群組 @阿麒。' : undefined}
      />

      {groups.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-base font-bold">群組的提醒</h2>
          <div className="flex flex-wrap gap-2">
            {groups.map((group) => (
              <Link key={group.id} href={`/reminders/${group.id}`} className="tb-chip tb-chip-plain no-underline">
                {group.name ?? '未命名群組'}
              </Link>
            ))}
          </div>
        </section>
      ) : null}
    </>
  );
}
