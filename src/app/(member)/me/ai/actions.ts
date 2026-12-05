'use server';

import { revalidatePath } from 'next/cache';
import { prisma } from '@/server/db/prisma';
import { MAX_MEMBER_MESSAGE, answerMemberOnSite } from '@/server/a-qi/member-ai';
import { MEMBER_INTENT_KIND } from '@/server/a-qi/member-tools';
import { fail, isObjectId, ok, text, type ActionState } from '@/server/tbx/action';
import { ensureWeeklyEvent, getEventByKey } from '@/server/tbx/events';
import { logOperation } from '@/server/tbx/log';
import { registerIntent, type IntentChoice } from '@/server/tbx/participation';
import { requestOrigin } from '@/server/tbx/site-origin';
import { requireMember } from '@/server/tbx/viewer';

/** A confirmation card stays usable for a day; after that the member asks again. */
const CARD_TTL_MS = 24 * 60 * 60 * 1000;

/** The member asks 阿麒 something. The member always comes from the session, never from the form. */
export async function askAQiAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const viewer = await requireMember();
    const message = text(formData, 'message');
    if (!message) throw new Error('請輸入要問阿麒的事。');
    if (message.length > MAX_MEMBER_MESSAGE) throw new Error(`請在 ${MAX_MEMBER_MESSAGE} 字以內。`);
    await answerMemberOnSite({ memberId: viewer.member.id, memberName: viewer.member.displayName, text: message, siteOrigin: await requestOrigin() });
    revalidatePath('/me/ai');
    return ok('');
  } catch (error) {
    return fail(error);
  }
}

async function ownPendingCard(formData: FormData, memberId: string) {
  const id = text(formData, 'noteId');
  if (!isObjectId(id)) throw new Error('找不到這張確認卡。');
  const note = await prisma.agentNote.findFirst({ where: { id, kind: MEMBER_INTENT_KIND, memberId } });
  if (!note) throw new Error('找不到這張確認卡。');
  if (note.status !== 'pending') throw new Error('這張確認卡已經處理過了。');
  return note;
}

/** The member's own click registers what 阿麒 proposed (the same path as the leave form). */
export async function confirmIntentAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const viewer = await requireMember();
    const note = await ownPendingCard(formData, viewer.member.id);
    if (Date.now() - note.createdAt.getTime() > CARD_TTL_MS) throw new Error('這張確認卡超過一天了，請再跟阿麒說一次。');
    const data = (note.data ?? {}) as { choice?: string; substituteName?: string | null };
    const choice = data.choice as IntentChoice;
    if (choice !== 'absent' && choice !== 'substitute' && choice !== 'present') throw new Error('這張確認卡的內容不完整。');
    const eventKey = note.eventKey ?? '';
    const event = (await getEventByKey(eventKey)) ?? (/^\d{4}-\d{2}-\d{2}$/.test(eventKey) ? await ensureWeeklyEvent(eventKey) : null);
    if (!event) throw new Error('找不到這場活動。');
    if (event.status === 'archived' || event.status === 'canceled') throw new Error('這場活動已經結束或取消。');

    await registerIntent({ sessionId: event.id, memberId: viewer.member.id, choice, substituteName: data.substituteName ?? null, source: 'member_ai' });
    await prisma.agentNote.update({
      where: { id: note.id },
      data: { status: 'applied', sessionId: event.id, reviewedBy: viewer.member.displayName, reviewedAt: new Date() },
    });
    await logOperation({
      sessionId: event.id,
      actorRole: 'member',
      actorName: viewer.member.displayName,
      action: `intent_${choice}`,
      targetType: 'Participation',
      metadata: { substituteName: data.substituteName ?? null, via: 'member_ai', noteId: note.id },
    });
    revalidatePath('/me', 'layout');
    revalidatePath(`/console/events/${event.weekId}`, 'layout');
    return ok(`已登記：${note.summary}。幹部的出席表會直接看到。`);
  } catch (error) {
    return fail(error);
  }
}

export async function cancelIntentAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const viewer = await requireMember();
    const note = await ownPendingCard(formData, viewer.member.id);
    await prisma.agentNote.update({ where: { id: note.id }, data: { status: 'dismissed', reviewedBy: viewer.member.displayName, reviewedAt: new Date() } });
    revalidatePath('/me/ai');
    return ok('已取消，沒有登記。');
  } catch (error) {
    return fail(error);
  }
}
