import 'server-only';

import { Prisma } from '@prisma/client';
import { prisma } from '@/server/db/prisma';
import { LineApiError, getMessageQuota, isFriend, pushMessage, text } from '@/server/line/messaging';
import { REMINDER_MONTHLY_PUSH_CAP, sentThisMonth } from '@/server/reminders/service';

/**
 * Questions from the Wednesday seating run (weekly-seating skill, ask-confirm.mjs) to the partner who confirms
 * the seat map (戴宇星, owner's choice 2026-12-09). The run has no LINE token, so it writes an AgentNote
 * (kind seating_question, status pending) and the reminders cron sends it here as one private message.
 * Same monthly push cap and ReminderDelivery count as reminders; one message per question note.
 */

export const SEATING_QUESTION_KIND = 'seating_question';
const MAX_AGE_MS = 2 * 24 * 60 * 60 * 1000;
const MAX_TEXT = 1500;

interface QuestionData {
  toMemberId: string;
  toName: string;
  sentAt?: string;
  skipped?: string;
}

function readData(value: Prisma.JsonValue | null): QuestionData | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const data = value as Record<string, unknown>;
  return typeof data.toMemberId === 'string' && typeof data.toName === 'string' ? (data as unknown as QuestionData) : null;
}

export async function deliverSeatingQuestions(now = new Date()) {
  const pending = await prisma.agentNote.findMany({
    where: { kind: SEATING_QUESTION_KIND, status: 'pending', createdAt: { gte: new Date(now.getTime() - MAX_AGE_MS) } },
    orderBy: { createdAt: 'asc' },
    take: 5,
  });
  if (pending.length === 0) return { pending: 0, sent: 0 };

  let ourSent = await sentThisMonth(now);
  const lineQuota = await getMessageQuota().catch(() => ({ limit: null, used: null }));
  let lineUsed = lineQuota.used ?? 0;
  let sent = 0;

  for (const note of pending) {
    const data = readData(note.data);
    const close = (status: 'sent' | 'skipped', reason: string | null) =>
      prisma.agentNote.update({
        where: { id: note.id },
        data: {
          status,
          data: { ...(data ?? {}), ...(status === 'sent' ? { sentAt: now.toISOString() } : { skipped: reason }) } as Prisma.InputJsonValue,
        },
      });
    if (!data) {
      await close('skipped', 'no_recipient');
      continue;
    }
    const identity = await prisma.memberIdentity.findFirst({ where: { provider: 'line', memberId: data.toMemberId }, select: { subject: true } });
    if (!identity) {
      await close('skipped', 'no_line');
      continue;
    }
    if (ourSent + 1 > REMINDER_MONTHLY_PUSH_CAP || (lineQuota.limit !== null && lineUsed + 1 > lineQuota.limit)) {
      // Leave it pending: next month, or a leader reads it on the console. Old ones age out.
      break;
    }

    let delivery;
    try {
      delivery = await prisma.reminderDelivery.create({
        data: { recipient: identity.subject, memberId: data.toMemberId, slotKey: `seating-question:${note.id}`, reminderIds: [], status: 'sending', reason: null },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') continue; // another run took it
      throw error;
    }
    const finish = (status: 'sent' | 'skipped' | 'failed', reason: string | null) =>
      prisma.reminderDelivery.update({ where: { id: delivery.id }, data: { status, reason } });

    if ((await isFriend(identity.subject).catch(() => null)) === false) {
      await finish('skipped', 'not_friend');
      await close('skipped', 'not_friend');
      continue;
    }
    try {
      await pushMessage(identity.subject, [text(note.summary.slice(0, MAX_TEXT))]);
      ourSent += 1;
      lineUsed += 1;
      sent += 1;
      await finish('sent', null);
      await close('sent', null);
    } catch (error) {
      const quota = error instanceof LineApiError && error.status === 429;
      await finish(quota ? 'skipped' : 'failed', quota ? 'quota' : 'line_error');
      console.error('[seating-questions] push failed', error instanceof Error ? error.message : 'unknown');
      if (quota) break;
    }
  }
  return { pending: pending.length, sent };
}
