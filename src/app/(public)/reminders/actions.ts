'use server';

import { revalidatePath } from 'next/cache';
import { prisma } from '@/server/db/prisma';
import { canSeeGroup, canSeeReminder, getReminderViewer } from '@/server/reminders/access';
import { changeReminderStatus, createReminders, updateReminder, type CloseAction } from '@/server/reminders/service';
import { fail, isObjectId, ok, text, type ActionState } from '@/server/tbx/action';
import { logOperation } from '@/server/tbx/log';
import { requireLeader } from '@/server/tbx/viewer';
import type { RuleInput } from '@/lib/reminders/schedule';

/**
 * Reminder actions for the group page, /me/reminders and /console/reminders (PRD-008 R4, R5).
 * Every action re-checks who is acting; ids in the form are never trusted on their own.
 */

function refreshAll(chatId?: string) {
  revalidatePath('/console/reminders');
  revalidatePath('/me/reminders');
  if (chatId) revalidatePath(`/reminders/${chatId}`);
}

async function actingViewer() {
  const viewer = await getReminderViewer();
  if (!viewer.actor) throw new Error('請先用 LINE 登入。');
  return viewer as typeof viewer & { actor: NonNullable<typeof viewer.actor> };
}

const MESSAGES: Record<CloseAction, string> = { done: '已標成完成。', cancel: '已刪除，可以在「已刪除」復原。', restore: '已復原。' };

export async function changeReminderStatusAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const id = text(formData, 'id');
    const action = text(formData, 'action') as CloseAction;
    if (!isObjectId(id) || !['done', 'cancel', 'restore'].includes(action)) throw new Error('找不到這個提醒。');
    const viewer = await actingViewer();
    const reminder = await prisma.reminder.findUnique({ where: { id } });
    if (!reminder || !(await canSeeReminder(reminder, viewer))) throw new Error('找不到這個提醒。');
    const result = await changeReminderStatus(id, action, viewer.actor);
    if (result.error !== undefined) throw new Error(result.error);
    refreshAll(reminder.chatId);
    return ok(MESSAGES[action]);
  } catch (error) {
    return fail(error);
  }
}

function ruleFrom(formData: FormData): RuleInput {
  const weekday = Number.parseInt(text(formData, 'weekday'), 10);
  return {
    kind: text(formData, 'kind') || 'before_due',
    dueOn: text(formData, 'dueOn') || null,
    on: text(formData, 'on') || null,
    at: text(formData, 'at') || null,
    startsOn: text(formData, 'startsOn') || null,
    endsOn: text(formData, 'endsOn') || null,
    weekday: Number.isFinite(weekday) ? weekday : null,
  };
}

function names(value: string) {
  return value
    .split(/[,，、\s]+/)
    .map((name) => name.trim())
    .filter(Boolean);
}

/** Console: add a reminder to a group by hand. */
export async function createReminderAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    await requireLeader();
    const viewer = await actingViewer();
    const chatId = text(formData, 'chatId');
    if (!isObjectId(chatId)) throw new Error('請選擇群組。');
    const chat = await prisma.lineChat.findUnique({ where: { id: chatId } });
    if (!chat || !(await canSeeGroup(chat, viewer))) throw new Error('找不到這個群組。');
    const task = text(formData, 'task');
    if (!task) throw new Error('請填事項。');
    const result = await createReminders({
      chatId,
      items: [{ task, assignees: names(text(formData, 'assignees')), note: text(formData, 'note') || null, rule: ruleFrom(formData) }],
      actor: { ...viewer.actor, leader: true },
      mentions: [],
      origin: 'console',
      allowDuplicate: true,
    });
    if (result.created.length === 0) throw new Error(result.skipped[0]?.reason ?? '沒有建立提醒。');
    refreshAll(chatId);
    const reminder = result.created[0];
    return ok(reminder.needsReview.length > 0 ? `已新增。請確認：${reminder.needsReview.join('、')}` : '已新增。');
  } catch (error) {
    return fail(error);
  }
}

/** Console: change the task, the time or the assignees. Empty fields stay as they are. */
export async function updateReminderAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    await requireLeader();
    const viewer = await actingViewer();
    const id = text(formData, 'id');
    if (!isObjectId(id)) throw new Error('找不到這個提醒。');
    const task = text(formData, 'task');
    const assignees = names(text(formData, 'assignees'));
    const changeTime = text(formData, 'kind') !== '';
    const result = await updateReminder(
      id,
      { task: task || undefined, assignees: assignees.length > 0 ? assignees : undefined, rule: changeTime ? ruleFrom(formData) : undefined },
      { ...viewer.actor, leader: true },
    );
    if (result.error !== undefined) throw new Error(result.error);
    refreshAll(result.reminder.chatId);
    return ok('已更新。');
  } catch (error) {
    return fail(error);
  }
}

/** Console: turn reminders on or off for one group (PRD-008 Q3). */
export async function setGroupRemindersAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const leader = await requireLeader();
    const chatId = text(formData, 'chatId');
    if (!isObjectId(chatId)) throw new Error('找不到這個群組。');
    const enable = text(formData, 'enable') === 'true';
    await prisma.lineChat.update({ where: { id: chatId }, data: { remindersEnabled: enable } });
    await logOperation({
      actorRole: 'admin',
      actorName: leader.leaderName,
      action: enable ? 'reminders_enabled' : 'reminders_disabled',
      targetType: 'LineChat',
      targetId: chatId,
    });
    refreshAll(chatId);
    return ok(enable ? '這個群組可以建立提醒了。' : '這個群組不再建立新提醒；已經有的照常發送。');
  } catch (error) {
    return fail(error);
  }
}
