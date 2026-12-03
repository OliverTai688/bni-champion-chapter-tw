import 'server-only';

import { Prisma, type Reminder } from '@prisma/client';
import { prisma } from '@/server/db/prisma';
import { LineApiError, getMessageQuota, isFriend, pushMessage } from '@/server/line/messaging';
import { logOperation } from '@/server/tbx/log';
import { dueCard } from '@/server/reminders/flex';
import { OPEN_STATUSES, REMINDER_MONTHLY_PUSH_CAP, readAssignees, readRule, sentThisMonth } from '@/server/reminders/service';
import { isQuietHour, nextOccurrence, slotKey } from '@/lib/reminders/schedule';

/**
 * Sends due reminders as private messages, one per assignee per slot (PRD-008 R3, Q2; ARC-011 §6).
 * Each private message costs one of the month's push messages, so the run stops at the cap.
 */

const BATCH = 300;

type Outcome = 'sent' | 'quota' | 'not_friend' | 'no_line' | 'line_error';

export async function deliverDueReminders(origin: string, now = new Date()) {
  if (isQuietHour(now)) return { skipped: 'quiet_hours' as const };

  const due = await prisma.reminder.findMany({
    where: { status: { in: [...OPEN_STATUSES] }, nextRemindAt: { lte: now } },
    orderBy: { nextRemindAt: 'asc' },
    take: BATCH,
  });
  if (due.length === 0) return { due: 0 };

  const slot = slotKey(now);
  const outcomes = new Map<string, Outcome[]>(due.map((reminder) => [reminder.id, []]));

  // Members who bound LINE after the reminder was made still get it: look their LINE account up now.
  const unboundIds = [
    ...new Set(due.flatMap((reminder) => readAssignees(reminder.assignees).filter((person) => person.memberId && !person.lineUserId).map((person) => person.memberId as string))),
  ];
  const lineByMember = new Map(
    unboundIds.length > 0
      ? (await prisma.memberIdentity.findMany({ where: { provider: 'line', memberId: { in: unboundIds } }, select: { memberId: true, subject: true } })).map(
          (identity) => [identity.memberId, identity.subject] as const,
        )
      : [],
  );

  // Who gets what: one private message per LINE account, listing all of their reminders.
  const byRecipient = new Map<string, { memberId: string | null; reminders: Reminder[] }>();
  for (const reminder of due) {
    const people = readAssignees(reminder.assignees).map((person) =>
      person.lineUserId || !person.memberId ? person : { ...person, lineUserId: lineByMember.get(person.memberId) ?? null },
    );
    const reachable = people.filter((person) => person.lineUserId);
    if (reachable.length === 0) outcomes.get(reminder.id)?.push('no_line');
    for (const person of reachable) {
      const key = person.lineUserId as string;
      const entry = byRecipient.get(key) ?? { memberId: person.memberId, reminders: [] };
      entry.reminders.push(reminder);
      byRecipient.set(key, entry);
    }
  }

  const chats = await prisma.lineChat.findMany({ where: { id: { in: [...new Set(due.map((reminder) => reminder.chatId))] } }, select: { id: true, name: true, kind: true } });
  const chatNames = new Map(chats.map((chat) => [chat.id, chat.kind === 'user' ? '私訊阿麒' : (chat.name ?? 'LINE 群組')]));

  let ourSent = await sentThisMonth(now);
  const lineQuota = byRecipient.size > 0 ? await getMessageQuota().catch(() => ({ limit: null, used: null })) : { limit: null, used: null };
  let lineUsed = lineQuota.used ?? 0;
  let quotaHit = false;
  let sent = 0;

  for (const [recipient, entry] of byRecipient) {
    const ids = entry.reminders.map((reminder) => reminder.id);
    const mark = (outcome: Outcome) => ids.forEach((id) => outcomes.get(id)?.push(outcome));

    let delivery;
    try {
      delivery = await prisma.reminderDelivery.create({
        data: { recipient, memberId: entry.memberId, slotKey: slot, reminderIds: ids, status: 'sending', reason: null },
      });
    } catch (error) {
      // Another run already took this slot for this person.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') continue;
      throw error;
    }
    const finish = (status: 'sent' | 'skipped' | 'failed', reason: string | null) =>
      prisma.reminderDelivery.update({ where: { id: delivery.id }, data: { status, reason } });

    const overCap = ourSent + 1 > REMINDER_MONTHLY_PUSH_CAP || (lineQuota.limit !== null && lineUsed + 1 > lineQuota.limit);
    if (quotaHit || overCap) {
      quotaHit = true;
      mark('quota');
      await finish('skipped', 'quota');
      continue;
    }
    const friend = await isFriend(recipient).catch(() => null);
    if (friend === false) {
      mark('not_friend');
      await finish('skipped', 'not_friend');
      continue;
    }
    try {
      await pushMessage(recipient, [dueCard(entry.reminders, chatNames, origin)]);
      ourSent += 1;
      lineUsed += 1;
      sent += 1;
      mark('sent');
      await finish('sent', null);
    } catch (error) {
      const quota = error instanceof LineApiError && error.status === 429;
      if (quota) quotaHit = true;
      mark(quota ? 'quota' : 'line_error');
      await finish(quota ? 'skipped' : 'failed', quota ? 'quota' : 'line_error');
      console.error('[reminders] push failed', error instanceof Error ? error.message : 'unknown');
    }
  }

  // Move every due reminder on to its next time, whether or not this slot reached everyone.
  for (const reminder of due) {
    const results = outcomes.get(reminder.id) ?? [];
    const delivered = results.includes('sent');
    const problem = results.find((result) => result !== 'sent') ?? null;
    const remindCount = reminder.remindCount + (delivered ? 1 : 0);
    const next = nextOccurrence(readRule(reminder.rule), reminder.dueOn ?? null, now);
    await prisma.reminder.update({
      where: { id: reminder.id },
      data: {
        remindCount,
        lastRemindedAt: delivered ? now : reminder.lastRemindedAt,
        lastSkipReason: problem,
        nextRemindAt: next,
        status: next ? (remindCount > 0 ? 'reminding' : 'scheduled') : remindCount > 0 ? 'sent' : 'missed',
      },
    });
  }

  await logOperation({
    actorRole: 'system',
    actorName: '阿麒',
    action: 'reminders_sent',
    targetType: 'Reminder',
    metadata: { slot, due: due.length, recipients: byRecipient.size, sent, quotaHit },
  });
  return { due: due.length, recipients: byRecipient.size, sent, quotaHit };
}
