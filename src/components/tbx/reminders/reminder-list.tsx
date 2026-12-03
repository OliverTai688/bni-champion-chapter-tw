import Link from 'next/link';
import { Bell, CheckCircle2, CircleAlert, Clock3, RotateCcw, Trash2, UserRound } from 'lucide-react';
import { ActionForm, ConfirmSubmit, SubmitButton } from '@/components/tbx/client';
import { Empty } from '@/components/tbx/ui';
import { formatDateTime } from '@/lib/tbx/labels';
import type { ReminderView } from '@/server/reminders/service';
import { changeReminderStatusAction } from '@/app/(public)/reminders/actions';

/** One list of reminders with 完成 / 刪除 / 復原 (PRD-008 R5). Rows are DTOs: no LINE ids. */

const STATUS_CHIP: Record<string, string> = {
  scheduled: 'tb-chip tb-chip-gold',
  reminding: 'tb-chip tb-chip-late',
  sent: 'tb-chip tb-chip-present',
  missed: 'tb-chip tb-chip-absent',
  done: 'tb-chip tb-chip-present',
  cancelled: 'tb-chip',
};

function StatusButton({ id, action, label, icon }: { id: string; action: string; label: string; icon: React.ReactNode }) {
  return (
    <ActionForm action={changeReminderStatusAction} quietSuccess>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="action" value={action} />
      {action === 'cancel' ? (
        <ConfirmSubmit confirmText="確定刪除？" className="tb-btn-sm">
          {icon}
          {label}
        </ConfirmSubmit>
      ) : (
        <SubmitButton plain className="tb-btn-sm" pendingText="處理中…">
          {icon}
          {label}
        </SubmitButton>
      )}
    </ActionForm>
  );
}

export function ReminderList({
  reminders,
  canManage,
  chatNames,
  emptyTitle = '沒有提醒',
  emptyHint,
  extra,
  focusId,
}: {
  reminders: ReminderView[];
  /** The reminder a LINE card row opened (`?focus=`): shown first and highlighted. */
  focusId?: string | null;
  /** Ids the viewer may change (creator, assignee or leader). */
  canManage: Set<string>;
  /** Show which group each reminder came from (my reminders, console). */
  chatNames?: Map<string, { name: string; href?: string }>;
  emptyTitle?: string;
  emptyHint?: string;
  /** Extra controls per row (console edit form). */
  extra?: (reminder: ReminderView) => React.ReactNode;
}) {
  if (reminders.length === 0) return <Empty title={emptyTitle} hint={emptyHint} />;
  const ordered = focusId ? [...reminders].sort((a, b) => Number(b.id === focusId) - Number(a.id === focusId)) : reminders;
  return (
    <ul className="tb-card m-0 list-none p-0">
      {ordered.map((reminder) => {
        const chat = chatNames?.get(reminder.chatId);
        const open = reminder.status === 'scheduled' || reminder.status === 'reminding';
        const closed = reminder.status === 'done' || reminder.status === 'cancelled';
        return (
          <li
            key={reminder.id}
            id={`r-${reminder.id}`}
            aria-current={reminder.id === focusId ? 'true' : undefined}
            className="flex flex-col gap-2 border-b border-tb-line px-4 py-3 last:border-b-0 aria-[current=true]:bg-tb-gold-soft aria-[current=true]:shadow-[inset_3px_0_0_var(--tb-gold)]"
          >
            <div className="flex items-start gap-3">
              <Bell className="mt-0.5 h-4 w-4 shrink-0 text-tb-gold" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <div className="text-[15px] font-bold leading-snug">{reminder.task}</div>
                <div className="mt-1 flex items-start gap-1 text-xs text-tb-muted">
                  <UserRound className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {reminder.who}
                </div>
                <div className="flex items-start gap-1 text-xs text-tb-muted">
                  <Clock3 className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {reminder.when}
                </div>
                {reminder.note ? <div className="text-xs text-tb-muted">{reminder.note}</div> : null}
                {reminder.needsReview.length > 0 && open ? (
                  <div className="flex items-start gap-1 text-xs font-semibold text-tb-warn">
                    <CircleAlert className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    請確認：{reminder.needsReview.join('、')}
                  </div>
                ) : null}
                {reminder.skipReason ? <div className="text-xs font-semibold text-tb-warn">上次未送達：{reminder.skipReason}</div> : null}
                <div className="mt-1 text-xs text-tb-faint">
                  {chat ? (
                    <>
                      {chat.href ? (
                        <Link href={chat.href} className="text-tb-faint">
                          {chat.name}
                        </Link>
                      ) : (
                        chat.name
                      )}
                      ・
                    </>
                  ) : null}
                  {reminder.createdByName} 建立 {formatDateTime(reminder.createdAt)}
                  {reminder.remindCount > 0 ? `・已提醒 ${reminder.remindCount} 次` : ''}
                  {reminder.closedByName ? `・${reminder.closedByName}${reminder.status === 'done' ? '標完成' : '刪除'}` : ''}
                </div>
              </div>
              <span className={STATUS_CHIP[reminder.status] ?? 'tb-chip'}>{reminder.statusLabel}</span>
            </div>
            {canManage.has(reminder.id) ? (
              <div className="flex flex-wrap items-center gap-2 pl-7">
                {!closed ? <StatusButton id={reminder.id} action="done" label="完成" icon={<CheckCircle2 className="h-4 w-4" aria-hidden="true" />} /> : null}
                {!closed ? <StatusButton id={reminder.id} action="cancel" label="刪除" icon={<Trash2 className="h-4 w-4" aria-hidden="true" />} /> : null}
                {closed ? <StatusButton id={reminder.id} action="restore" label="復原" icon={<RotateCcw className="h-4 w-4" aria-hidden="true" />} /> : null}
                {extra?.(reminder)}
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

/** Tabs: 待提醒 / 已提醒 / 完成 / 已刪除, with counts. */
export function ReminderTabs({
  base,
  current,
  counts,
  query = '',
}: {
  base: string;
  current: string;
  counts: Record<string, number>;
  query?: string;
}) {
  const tabs = [
    { key: 'open', label: '待提醒' },
    { key: 'sent', label: '已提醒' },
    { key: 'done', label: '完成' },
    { key: 'cancelled', label: '已刪除' },
  ];
  return (
    <nav aria-label="提醒狀態" className="flex gap-1 overflow-x-auto">
      {tabs.map((tab) => (
        <Link
          key={tab.key}
          href={`${base}?tab=${tab.key}${query}`}
          aria-current={tab.key === current ? 'page' : undefined}
          className="tb-btn tb-btn-sm tb-btn-quiet shrink-0 no-underline aria-[current=page]:bg-tb-surf2 aria-[current=page]:text-tb-gold"
        >
          {tab.label}
          <span className="tb-num ml-1 text-tb-faint">{counts[tab.key] ?? 0}</span>
        </Link>
      ))}
    </nav>
  );
}
