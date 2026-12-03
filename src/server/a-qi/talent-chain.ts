import 'server-only';

import type { AgentNote, Prisma } from '@prisma/client';
import {
  guestKey,
  looksLikeTalentChain,
  mergeChainEntries,
  parseTalentChains,
  type ChainEntry,
  type ParsedChain,
} from '@/lib/a-qi/talent-chain';
import { matchMemberName, type RosterMember } from '@/lib/a-qi/member-names';
import { taipeiDateKey } from '@/lib/tbx/labels';
import { prisma } from '@/server/db/prisma';
import { logOperation } from '@/server/tbx/log';

/**
 * 阿麒's talent chain book (PRD-009 R1, ARC-012). A 人才接龍 posted in a recorded group is read without
 * any reply and kept by meeting date, also for dates whose meeting does not exist yet. Only 阿麒's own
 * AgentNote rows are written here; real guests (Participation) are created by a leader's import (TC-005).
 */

export const GUEST_KIND = 'guest';
export const CHAIN_KIND = 'talent_chain';
/** Notes that still count for their date. moved and dismissed ones are history only. */
export const OPEN_STATUSES = ['pending', 'confirmed', 'applied'];

export interface GuestConflict {
  field: 'referrer';
  value: string;
  at: string;
  by: string;
}

export interface GuestNoteData {
  entry: ChainEntry;
  referrerMemberId: string | null;
  referrerMemberName: string | null;
  hostMemberId: string | null;
  hostMemberName: string | null;
  conflicts: GuestConflict[];
}

export interface ChainNoteData {
  title: string | null;
  footer: string[];
  links: string[];
}

interface HistoryItem {
  at: string;
  by: string;
  action: 'added' | 'updated' | 'conflict' | 'reposted';
  changes?: string[];
}

export interface ChainRecordResult {
  eventKey: string;
  dateSource: ParsedChain['dateSource'];
  added: number;
  updated: number;
  unchanged: number;
  conflicts: number;
}

function json(value: unknown) {
  return value as Prisma.InputJsonValue;
}

export function readGuestData(note: Pick<AgentNote, 'data'>): GuestNoteData | null {
  const data = note.data as Partial<GuestNoteData> | null;
  if (!data?.entry?.guestName) return null;
  return {
    entry: data.entry,
    referrerMemberId: data.referrerMemberId ?? null,
    referrerMemberName: data.referrerMemberName ?? null,
    hostMemberId: data.hostMemberId ?? null,
    hostMemberName: data.hostMemberName ?? null,
    conflicts: Array.isArray(data.conflicts) ? data.conflicts : [],
  };
}

function history(note: Pick<AgentNote, 'history'>): HistoryItem[] {
  return Array.isArray(note.history) ? (note.history as unknown as HistoryItem[]) : [];
}

function guestData(entry: ChainEntry, roster: RosterMember[], conflicts: GuestConflict[] = []): GuestNoteData {
  const referrer = matchMemberName(entry.referrer, roster);
  const host = matchMemberName(entry.host, roster);
  return {
    entry,
    referrerMemberId: referrer?.id ?? null,
    referrerMemberName: referrer?.displayName ?? null,
    hostMemberId: host?.id ?? null,
    hostMemberName: host?.displayName ?? null,
    conflicts,
  };
}

function guestSummary(data: GuestNoteData) {
  const { entry } = data;
  const name = entry.englishName ? `${entry.guestName} ${entry.englishName}` : entry.guestName;
  const referrer = data.referrerMemberName ?? entry.referrer ?? '未填';
  return `${name}｜${entry.industry ?? '專業別未填'}｜引薦 ${referrer}`.slice(0, 200);
}

/** The name to credit: the member's name, else the last LINE name seen for this account. */
async function authorNameFor(lineUserId: string | null, memberName: string | null) {
  if (memberName || !lineUserId) return memberName;
  const known = await prisma.lineMessage.findFirst({
    where: { lineUserId, senderName: { not: null } },
    orderBy: { sentAt: 'desc' },
    select: { senderName: true },
  });
  return known?.senderName ?? null;
}

async function recordChain(
  chain: ParsedChain,
  source: { chatId: string; messageId: string; authorName: string | null; authorMemberId: string | null },
  roster: RosterMember[],
): Promise<ChainRecordResult> {
  const { eventKey } = chain;
  const by = source.authorName ?? '群組成員';
  const at = new Date().toISOString();
  const session = await prisma.meetingSession.findUnique({ where: { weekId: eventKey }, select: { id: true } });

  const notes = await prisma.agentNote.findMany({ where: { kind: GUEST_KIND, eventKey, status: { in: OPEN_STATUSES } } });
  const byKey = new Map<string, { note: AgentNote; data: GuestNoteData }>();
  for (const note of notes) {
    const data = readGuestData(note);
    if (data) byKey.set(guestKey(data.entry), { note, data });
  }
  const merged = mergeChainEntries(
    [...byKey.values()].map((item) => item.data.entry),
    chain.entries,
  );

  // A date written in the title is trusted; an assumed date waits for a leader.
  const status = chain.dateSource === 'header' ? 'confirmed' : 'pending';
  const confidence = chain.dateSource === 'header' ? 'high' : 'medium';
  for (const entry of merged.added) {
    const data = guestData(entry, roster);
    await prisma.agentNote.create({
      data: {
        kind: GUEST_KIND,
        eventKey,
        sessionId: session?.id ?? null,
        chatId: source.chatId,
        memberId: data.referrerMemberId,
        subjectKey: `guest:${eventKey}:${guestKey(entry)}`,
        summary: guestSummary(data),
        data: json(data),
        confidence,
        status,
        authorName: source.authorName,
        authorMemberId: source.authorMemberId,
        sourceMessageIds: [source.messageId],
        history: json([{ at, by, action: 'added' } satisfies HistoryItem]),
        reviewedBy: null,
        reviewedAt: null,
      },
    });
  }

  const touched = new Map<string, { after?: ChainEntry; changes: string[]; conflicts: GuestConflict[] }>();
  const touch = (key: string) => {
    const item = touched.get(key) ?? { changes: [], conflicts: [] };
    touched.set(key, item);
    return item;
  };
  for (const update of merged.updated) {
    const item = touch(update.key);
    item.after = update.after;
    item.changes.push(...update.changes);
  }
  for (const conflict of merged.conflicts) {
    if (conflict.reason !== 'referrer' || !conflict.incoming) continue;
    touch(conflict.key).conflicts.push({ field: 'referrer', value: conflict.incoming, at, by });
  }
  for (const entry of merged.unchanged) touch(guestKey(entry));

  for (const [key, item] of touched) {
    const current = byKey.get(key);
    if (!current) continue;
    const { note, data } = current;
    const known = new Set(data.conflicts.map((conflict) => `${conflict.field}:${conflict.value}`));
    const newConflicts = item.conflicts.filter((conflict) => !known.has(`${conflict.field}:${conflict.value}`));
    const next = item.after ? guestData(item.after, roster, [...data.conflicts, ...newConflicts]) : { ...data, conflicts: [...data.conflicts, ...newConflicts] };
    const action: HistoryItem['action'] = newConflicts.length > 0 ? 'conflict' : item.after ? 'updated' : 'reposted';
    const changes = [...item.changes, ...newConflicts.map(() => 'referrer')];
    await prisma.agentNote.update({
      where: { id: note.id },
      data: {
        data: json(next),
        summary: guestSummary(next),
        memberId: next.referrerMemberId,
        sessionId: note.sessionId ?? session?.id ?? null,
        // A conflict needs a leader; otherwise keep the status the note had.
        status: newConflicts.length > 0 && note.status === 'confirmed' ? 'pending' : note.status,
        sourceMessageIds: note.sourceMessageIds.includes(source.messageId) ? undefined : { push: source.messageId },
        history: json([...history(note), { at, by, action, ...(changes.length > 0 ? { changes } : {}) } satisfies HistoryItem]),
      },
    });
  }

  await recordChainNotes(chain, source, session?.id ?? null);

  return {
    eventKey,
    dateSource: chain.dateSource,
    added: merged.added.length,
    updated: merged.updated.length,
    unchanged: merged.unchanged.length,
    conflicts: merged.conflicts.length,
  };
}

/** One note per date for what follows the guests (form link, 行前通知). The latest non-empty version wins. */
async function recordChainNotes(chain: ParsedChain, source: { chatId: string; messageId: string; authorName: string | null; authorMemberId: string | null }, sessionId: string | null) {
  const subjectKey = `chain:${chain.eventKey}`;
  const existing = await prisma.agentNote.findFirst({ where: { kind: CHAIN_KIND, subjectKey } });
  const previous = (existing?.data ?? null) as Partial<ChainNoteData> | null;
  const data: ChainNoteData = {
    title: chain.title ?? previous?.title ?? null,
    footer: chain.footer.length > 0 ? chain.footer.slice(0, 30) : (previous?.footer ?? []),
    links: chain.links.length > 0 ? chain.links.slice(0, 10) : (previous?.links ?? []),
  };
  if (!existing) {
    await prisma.agentNote.create({
      data: {
        kind: CHAIN_KIND,
        eventKey: chain.eventKey,
        sessionId,
        chatId: source.chatId,
        memberId: null,
        subjectKey,
        summary: `${chain.eventKey} 人才接龍`,
        data: json(data),
        confidence: chain.dateSource === 'header' ? 'high' : 'medium',
        status: chain.dateSource === 'header' ? 'confirmed' : 'pending',
        authorName: source.authorName,
        authorMemberId: source.authorMemberId,
        sourceMessageIds: [source.messageId],
        history: json([]),
        reviewedBy: null,
        reviewedAt: null,
      },
    });
    return;
  }
  await prisma.agentNote.update({
    where: { id: existing.id },
    data: {
      data: json(data),
      sessionId: existing.sessionId ?? sessionId,
      sourceMessageIds: existing.sourceMessageIds.includes(source.messageId) ? undefined : { push: source.messageId },
    },
  });
}

/**
 * Reads one recorded group message and keeps any talent chain in it. Silent: nothing is sent to LINE.
 * Safe to call twice for the same message (a redelivered webhook): the second call does nothing.
 */
export async function recordTalentChain(input: {
  chatId: string;
  messageId: string;
  text: string;
  sentAt: Date;
  lineUserId: string | null;
  memberId: string | null;
  memberName: string | null;
}): Promise<ChainRecordResult[]> {
  if (!looksLikeTalentChain(input.text)) return [];
  const seen = await prisma.agentNote.findFirst({ where: { sourceMessageIds: { has: input.messageId } }, select: { id: true } });
  if (seen) return [];

  const chains = parseTalentChains(input.text, { today: taipeiDateKey(input.sentAt) });
  if (chains.length === 0) return [];
  const roster = await prisma.member.findMany({
    where: { isActive: true, category: 'member' },
    select: { id: true, displayName: true, aliases: true },
  });
  const source = {
    chatId: input.chatId,
    messageId: input.messageId,
    authorName: await authorNameFor(input.lineUserId, input.memberName),
    authorMemberId: input.memberId,
  };

  const results: ChainRecordResult[] = [];
  for (const chain of chains) results.push(await recordChain(chain, source, roster));

  // Counts only: no guest names in the operation log (ARC-012 §7).
  await logOperation({
    actorRole: 'system',
    actorName: '阿麒',
    action: 'talent_chain_recorded',
    targetType: 'AgentNote',
    targetId: null,
    metadata: json({ chatId: input.chatId, chains: results }),
  });
  return results;
}

/**
 * R2.6: when someone deletes their group messages, notes keep what 阿麒 concluded but drop the quoted line.
 */
export async function forgetNoteQuotes(messageIds: string[]) {
  if (messageIds.length === 0) return;
  const notes = await prisma.agentNote.findMany({
    where: { kind: GUEST_KIND, sourceMessageIds: { hasSome: messageIds } },
    select: { id: true, data: true },
  });
  for (const note of notes) {
    const data = readGuestData(note);
    if (!data || !data.entry.raw) continue;
    await prisma.agentNote.update({ where: { id: note.id }, data: { data: json({ ...data, entry: { ...data.entry, raw: '' } }) } });
  }
}

export interface ChainDateSummary {
  eventKey: string;
  guests: number;
  pending: number;
  hasMeeting: boolean;
  /** When a guest of this date last changed, so a leader can see the chain is fresh. */
  lastUpdatedAt: Date;
}

/** Dates with a talent chain from a week ago on, for the 阿麒 studio (TC-002, read only). */
export async function listChainDates(today = taipeiDateKey()): Promise<ChainDateSummary[]> {
  const from = new Date(`${today}T00:00:00+08:00`);
  from.setUTCDate(from.getUTCDate() - 7);
  const notes = await prisma.agentNote.findMany({
    where: { kind: GUEST_KIND, eventKey: { gte: taipeiDateKey(from) }, status: { in: OPEN_STATUSES } },
    select: { eventKey: true, status: true, sessionId: true, updatedAt: true },
  });
  const byDate = new Map<string, ChainDateSummary>();
  for (const note of notes) {
    if (!note.eventKey) continue;
    const item = byDate.get(note.eventKey) ?? { eventKey: note.eventKey, guests: 0, pending: 0, hasMeeting: false, lastUpdatedAt: note.updatedAt };
    item.guests += 1;
    if (note.status === 'pending') item.pending += 1;
    if (note.sessionId) item.hasMeeting = true;
    if (note.updatedAt > item.lastUpdatedAt) item.lastUpdatedAt = note.updatedAt;
    byDate.set(note.eventKey, item);
  }
  const keys = [...byDate.keys()];
  if (keys.length > 0) {
    // A meeting created after the chain was recorded still counts.
    const sessions = await prisma.meetingSession.findMany({ where: { weekId: { in: keys } }, select: { weekId: true } });
    for (const session of sessions) {
      const item = byDate.get(session.weekId);
      if (item) item.hasMeeting = true;
    }
  }
  return [...byDate.values()].sort((a, b) => a.eventKey.localeCompare(b.eventKey));
}
