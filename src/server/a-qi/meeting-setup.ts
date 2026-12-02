import 'server-only';

import { STAR_POLL_TITLE } from '@/components/tbx/polls/shared';
import { prisma } from '@/server/db/prisma';
import type { SeatDraftContent } from '@/server/a-qi/drafts';
import { updateEventPublication } from '@/server/repositories/event-publication-repository';
import { getEventByKey } from '@/server/tbx/events';
import { logOperation } from '@/server/tbx/log';
import { addGuest } from '@/server/tbx/participation';
import { createStarPoll } from '@/server/tbx/polls';

/**
 * What the weekly-seating skill does after the seat map is saved, for an adopted 阿麒 draft:
 * register the guests, carry over undrawn gifts, publish the event page, open the public
 * 長冠軍之星 poll. Every step is skipped when it was already done, so it is safe to run again.
 * A failing step is reported and does not stop the others or undo the adoption.
 */

export interface SetupStep {
  step: string;
  ok: boolean;
  message: string;
}

async function memberIdByName(name: string | undefined) {
  const value = name?.trim();
  if (!value) return null;
  const member = await prisma.member.findFirst({ where: { displayName: value, isActive: true }, select: { id: true } });
  return member?.id ?? null;
}

async function registerGuests(sessionId: string, content: SeatDraftContent) {
  const seats = content.rows.flat();
  const guests = seats.filter((seat) => seat?.type === 'guest');
  if (guests.length === 0) return '這場沒有來賓。';
  const existing = new Set(
    (await prisma.participation.findMany({ where: { sessionId, kind: 'guest' }, select: { displayName: true } })).map((row) => row.displayName),
  );
  const created: string[] = [];
  for (const seat of guests) {
    if (!seat || existing.has(seat.name)) continue;
    const detail = content.guests?.find((guest) => guest.guestNumber === seat.guestNumber || guest.name === seat.name);
    const host = seats.find((other) => other?.type === 'host' && other.hostFor && other.hostFor === seat.guestNumber);
    const [hostMemberId, invitedByMemberId] = await Promise.all([memberIdByName(host?.name), memberIdByName(detail?.referrer)]);
    const note = [seat.guestNumber, !invitedByMemberId && detail?.referrer ? `引薦 ${detail.referrer}` : null].filter(Boolean).join('・');
    await addGuest({
      sessionId,
      displayName: seat.name,
      guestIndustry: detail?.industry?.trim() || null,
      hostMemberId,
      invitedByMemberId,
      note: note || null,
    });
    created.push(seat.name);
  }
  return created.length > 0 ? `登記了 ${created.length} 位來賓。` : '來賓都已經登記過。';
}

/** Copies the newest earlier meeting's undrawn gifts (remaining quantity), like copy-gifts.mjs. */
async function carryOverGifts(session: { id: string; weekId: string }, actorName: string) {
  if ((await prisma.gift.count({ where: { sessionId: session.id } })) > 0) return '這場已經有禮物，沒有沿用。';
  const previous = await prisma.meetingSession.findMany({
    where: { weekId: { lt: session.weekId } },
    orderBy: { weekId: 'desc' },
    take: 8,
    select: { id: true, weekId: true },
  });
  for (const source of previous) {
    const gifts = await prisma.gift.findMany({ where: { sessionId: source.id }, include: { awards: true }, orderBy: { position: 'asc' } });
    if (gifts.length === 0) continue;
    let position = 0;
    const copied: string[] = [];
    const flagged: string[] = [];
    for (const gift of gifts) {
      const remaining = gift.quantity - gift.awards.filter((award) => award.status === 'awarded').length;
      if (remaining <= 0) continue;
      const created = await prisma.gift.create({
        data: {
          sessionId: session.id,
          name: gift.name,
          quantity: remaining,
          donorMemberId: gift.donorMemberId,
          donorName: gift.donorName,
          note: gift.note,
          position: position++,
        },
      });
      await logOperation({
        sessionId: session.id,
        actorRole: 'admin',
        actorName,
        action: 'gift_created',
        targetType: 'Gift',
        targetId: created.id,
        reason: `沿用 ${source.weekId} 未抽出的禮物`,
        metadata: { name: created.name, quantity: created.quantity, copiedFromGiftId: gift.id },
      });
      copied.push(`${gift.name} x${remaining}`);
      // Notes like "9/3抽" may mean it was drawn on paper before: leaders should check.
      if (/抽/.test(gift.note ?? '')) flagged.push(`${gift.name}（${gift.note}）`);
    }
    if (copied.length === 0) return `${source.weekId} 的禮物都抽完了，沒有沿用。`;
    return `沿用 ${source.weekId} 的 ${copied.length} 項禮物。${flagged.length > 0 ? `請確認：${flagged.join('、')}` : ''}`;
  }
  return '前幾場都沒有禮物可以沿用。';
}

async function publish(weekId: string, publicStatus: string, actorName: string) {
  if (publicStatus === 'published' || publicStatus === 'live') return '活動頁已經公開。';
  const updated = await updateEventPublication(weekId, 'publish', actorName);
  return updated ? '已公開活動頁。' : '找不到這場活動，沒有公開。';
}

async function openStarPoll(sessionId: string, actorName: string) {
  const polls = await prisma.livePoll.findMany({ where: { sessionId }, select: { title: true, status: true, metadata: true } });
  const star = polls.find((poll) => poll.title === STAR_POLL_TITLE || (poll.metadata as { kind?: string } | null)?.kind === 'star');
  if (star) return `長冠軍之星投票已經建立（${star.status === 'open' ? '進行中' : star.status}）。`;
  const result = await createStarPoll({ sessionId, eligibility: 'public', openNow: true });
  await logOperation({
    sessionId,
    actorRole: 'admin',
    actorName,
    action: 'live_poll_created',
    targetType: 'LivePoll',
    targetId: result.pollId,
    metadata: { title: STAR_POLL_TITLE, eligibility: 'public', hasVoteCode: false, status: result.status, source: 'a_qi_adopt' },
  });
  return '已開啟長冠軍之星投票（公開，不用投票碼）。';
}

export async function setUpAdoptedMeeting(eventKey: string, content: SeatDraftContent, actorName: string): Promise<SetupStep[]> {
  const event = await getEventByKey(eventKey);
  if (!event) return [{ step: '例會', ok: false, message: '找不到這場例會。' }];
  const steps: Array<[string, () => Promise<string>]> = [
    ['來賓', () => registerGuests(event.id, content)],
    ['禮物', () => carryOverGifts(event, actorName)],
    ['公開', () => publish(event.weekId, event.publicStatus, actorName)],
    ['投票', () => openStarPoll(event.id, actorName)],
  ];
  const results: SetupStep[] = [];
  for (const [step, run] of steps) {
    try {
      results.push({ step, ok: true, message: await run() });
    } catch (error) {
      results.push({ step, ok: false, message: error instanceof Error ? error.message : '失敗' });
    }
  }
  return results;
}
