import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Bell } from 'lucide-react';
import { ReminderList, ReminderTabs } from '@/components/tbx/reminders/reminder-list';
import { prisma } from '@/server/db/prisma';
import { canSeeGroup, getReminderViewer, visibleGroups } from '@/server/reminders/access';
import { REMINDER_TABS, canManage, tabOf, toView } from '@/server/reminders/service';
import { isObjectId } from '@/server/tbx/action';

export const metadata: Metadata = { title: '群組提醒 | 長冠軍工具箱', robots: { index: false } };

type Params = Promise<{ chatId: string }>;
type SearchParams = Promise<{ tab?: string; focus?: string }>;

function Shell({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto flex w-full max-w-[560px] flex-col gap-4 px-4 pb-16 pt-6">{children}</main>;
}

/**
 * One LINE group's reminders, opened from the card's 「查看全部提醒」 through LIFF (PRD-008 R5.1–R5.3).
 * Only people LINE says are in the group, and leaders, see it.
 */
export default async function GroupRemindersPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const { chatId } = await params;
  if (!isObjectId(chatId)) notFound();
  const chat = await prisma.lineChat.findUnique({ where: { id: chatId } });
  if (!chat || (chat.kind !== 'group' && chat.kind !== 'room')) notFound();

  const viewer = await getReminderViewer();
  if (!viewer.actor) {
    return (
      <Shell>
        <section className="tb-card flex flex-col gap-3 p-5">
          <h1 className="text-lg font-bold">群組提醒</h1>
          <p className="text-sm text-tb-muted">在 LINE 裡打開會自動登入。用瀏覽器開的話，請先用 LINE 登入。</p>
          <Link href={`/login?next=${encodeURIComponent(`/reminders/${chatId}`)}`} className="tb-btn self-start no-underline">
            用 LINE 登入
          </Link>
        </section>
      </Shell>
    );
  }
  if (!(await canSeeGroup(chat, viewer))) {
    return (
      <Shell>
        <section className="tb-card flex flex-col gap-2 p-5">
          <h1 className="text-lg font-bold">看不到這個群組的提醒</h1>
          <p className="text-sm text-tb-muted">只有這個 LINE 群組的成員和領導團隊看得到。你的提醒在「我的提醒」。</p>
          <Link href="/me/reminders" className="tb-btn self-start no-underline">
            我的提醒
          </Link>
        </section>
      </Shell>
    );
  }

  const query = await searchParams;
  const [rows, groups] = await Promise.all([
    prisma.reminder.findMany({ where: { chatId }, orderBy: [{ nextRemindAt: 'asc' }, { createdAt: 'desc' }], take: 300 }),
    visibleGroups(viewer),
  ]);
  const focusParam = typeof query.focus === 'string' && /^[a-f0-9]{24}$/i.test(query.focus) ? query.focus : null;
  const focused = focusParam ? rows.find((row) => row.id === focusParam) ?? null : null;
  // Opened from a LINE card row: show the tab that reminder is in, unless a tab was picked.
  const tab = tabOf(query.tab ?? (focused ? REMINDER_TABS.find((item) => (item.statuses as readonly string[]).includes(focused.status))?.key : undefined));
  const counts = Object.fromEntries(REMINDER_TABS.map((item) => [item.key, rows.filter((row) => (item.statuses as readonly string[]).includes(row.status)).length]));
  const shown = rows.filter((row) => (tab.statuses as readonly string[]).includes(row.status));
  const manage = new Set(viewer.actor ? shown.filter((row) => canManage(row, viewer.actor!)).map((row) => row.id) : []);
  const title = chat.name ?? '未命名群組';

  return (
    <Shell>
      <header className="flex flex-col gap-1">
        <div className="tb-eyebrow flex items-center gap-1">
          <Bell className="h-3.5 w-3.5" aria-hidden="true" />
          群組提醒
        </div>
        <h1 className="text-xl font-bold">{title}</h1>
        <p className="text-sm text-tb-muted">在群組 @阿麒 說要提醒什麼，就會加到這裡。時間到阿麒會私訊負責人，負責人要先加阿麒好友。</p>
      </header>

      {groups.length > 1 ? (
        <nav aria-label="其他群組" className="flex gap-1 overflow-x-auto">
          {groups.map((group) => (
            <Link
              key={group.id}
              href={`/reminders/${group.id}`}
              aria-current={group.id === chat.id ? 'page' : undefined}
              className="tb-chip tb-chip-plain shrink-0 no-underline aria-[current=page]:text-tb-gold"
            >
              {group.name ?? '未命名群組'}
            </Link>
          ))}
        </nav>
      ) : null}

      <ReminderTabs base={`/reminders/${chat.id}`} current={tab.key} counts={counts} />
      <ReminderList
        reminders={shown.map(toView)}
        canManage={manage}
        focusId={focused?.id ?? null}
        emptyTitle={tab.key === 'open' ? '沒有待提醒的事' : `沒有${tab.label}的提醒`}
        emptyHint={tab.key === 'open' ? '在群組 @阿麒，例如「@阿麒 12/9 前提醒小樹確認場地」。' : undefined}
      />
      <p className="text-xs text-tb-faint">
        能完成或刪除的人：建立的人、負責人、幹部。<Link href="/me/reminders">我的提醒</Link>
      </p>
    </Shell>
  );
}
