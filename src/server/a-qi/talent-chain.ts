import 'server-only';

import type { AgentNote, Prisma } from '@prisma/client';
import {
  chainNotices,
  guestKey,
  looksLikeTalentChain,
  mergeChainEntries,
  parseTalentChains,
  type ChainEntry,
  type ParsedChain,
} from '@/lib/a-qi/talent-chain';
import { matchMemberName, type RosterMember } from '@/lib/a-qi/member-names';
import { planStandingRule, type StandingRule } from '@/lib/a-qi/seating-rules';
import { taipeiDateKey } from '@/lib/tbx/labels';
import { prisma } from '@/server/db/prisma';
import { MAX_MEMORY_LENGTH } from '@/server/a-qi/memory';
import { isEventPublic } from '@/server/tbx/events';
import { logOperation } from '@/server/tbx/log';
import { addGuest } from '@/server/tbx/participation';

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

/** Where a guest came from: a recorded group message, or an @阿麒 request (messageId may be missing). */
export interface ChainSource {
  chatId: string | null;
  messageId: string | null;
  authorName: string | null;
  authorMemberId: string | null;
}

export interface ChainRecordResult {
  eventKey: string;
  /** The guest notes this post touched, in the order of its lines. */
  noteIds: string[];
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

async function recordChain(chain: ParsedChain, source: ChainSource, roster: RosterMember[]): Promise<ChainRecordResult> {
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
  const idByKey = new Map<string, string>([...byKey].map(([key, item]) => [key, item.note.id]));
  for (const entry of merged.added) {
    const data = guestData(entry, roster);
    const created = await prisma.agentNote.create({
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
        sourceMessageIds: source.messageId ? [source.messageId] : [],
        history: json([{ at, by, action: 'added' } satisfies HistoryItem]),
        reviewedBy: null,
        reviewedAt: null,
      },
    });
    idByKey.set(guestKey(entry), created.id);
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
    // "柏詠" and "王柏詠" are the same member: not a conflict for a leader.
    const was = matchMemberName(conflict.existing, roster);
    if (was && was.id === matchMemberName(conflict.incoming, roster)?.id) continue;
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
        sourceMessageIds: !source.messageId || note.sourceMessageIds.includes(source.messageId) ? undefined : { push: source.messageId },
        history: json([...history(note), { at, by, action, ...(changes.length > 0 ? { changes } : {}) } satisfies HistoryItem]),
      },
    });
  }

  if (chain.title || chain.footer.length > 0 || chain.links.length > 0) await recordChainNotes(chain, source, session?.id ?? null);

  return {
    eventKey,
    noteIds: [...new Set(chain.entries.map((entry) => idByKey.get(guestKey(entry))).filter((id): id is string => Boolean(id)))],
    dateSource: chain.dateSource,
    added: merged.added.length,
    updated: merged.updated.length,
    unchanged: merged.unchanged.length,
    conflicts: merged.conflicts.length,
  };
}

/** One note per date for what follows the guests (form link, 行前通知). The latest non-empty version wins. */
async function recordChainNotes(chain: ParsedChain, source: ChainSource, sessionId: string | null) {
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
        sourceMessageIds: source.messageId ? [source.messageId] : [],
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
      sourceMessageIds: !source.messageId || existing.sourceMessageIds.includes(source.messageId) ? undefined : { push: source.messageId },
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

/**
 * Dates with a talent chain from `from` (default today, Taiwan time) on. The chain is where future
 * meetings' guests come from, so past dates are left out (owner, 2026-12-03).
 */
export async function listChainDates(from = taipeiDateKey()): Promise<ChainDateSummary[]> {
  const notes = await prisma.agentNote.findMany({
    where: { kind: GUEST_KIND, eventKey: { gte: from }, status: { in: OPEN_STATUSES } },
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

// ---------------------------------------------------------------------------
// @阿麒: add, read, change and move guests; seating instructions (PRD-009 R2, R4; ARC-012 §4)
// ---------------------------------------------------------------------------

export const SEATING_NOTE_KIND = 'seating_note';

async function roster() {
  return prisma.member.findMany({ where: { isActive: true, category: 'member' }, select: { id: true, displayName: true, aliases: true } });
}

/**
 * Guests someone gave 阿麒 in their own words (one line, not the chain format). Merged exactly like a
 * posted chain, so a guest already in the book is updated, not added twice.
 */
export async function recordGuests(input: { eventKey: string; entries: ChainEntry[]; source: ChainSource }): Promise<ChainRecordResult> {
  const chain: ParsedChain = {
    eventKey: input.eventKey,
    dateSource: 'header',
    title: null,
    columns: [],
    columnsSource: 'default',
    entries: input.entries,
    footer: [],
    links: [],
  };
  const result = await recordChain(chain, input.source, await roster());
  await logOperation({
    actorRole: 'system',
    actorName: '阿麒',
    action: 'talent_chain_recorded',
    targetType: 'AgentNote',
    targetId: null,
    metadata: json({ chatId: input.source.chatId, via: 'a_qi_tool', chains: [result] }),
  });
  return result;
}

/** One guest as cards, tools and the chain page show it. No LINE ids, no message text. */
export interface ChainGuestView {
  id: string;
  number: number;
  guestName: string;
  englishName: string | null;
  industry: string | null;
  referrer: string | null;
  referrerMemberName: string | null;
  host: string | null;
  hostMemberName: string | null;
  relationIndex: number | null;
  joinIntent: number | null;
  purpose: string | null;
  notes: string[];
  /** Waits for a leader: assumed date, or a different referrer was posted. */
  pending: boolean;
  /** Chain fields still empty, as labels (專業別, 引薦人, …): left blank until someone fills them in. */
  missing: string[];
  /** A leader imported this guest into the meeting's guests (TC-005); the Participation it became. */
  applied: boolean;
  participationId: string | null;
  conflicts: string[];
  updatedAt: Date;
}

/** The chain's columns, in the group's order, with the label people use. */
export const CHAIN_FIELD_LABELS = [
  ['industry', '專業別'],
  ['referrer', '引薦人'],
  ['relationIndex', '關係指數'],
  ['joinIntent', '加入意願'],
  ['purpose', '目的'],
  ['host', '執事'],
] as const;

export function missingFields(entry: Pick<ChainEntry, 'industry' | 'referrer' | 'relationIndex' | 'joinIntent' | 'purpose' | 'host'>) {
  return CHAIN_FIELD_LABELS.filter(([field]) => entry[field] === null || entry[field] === '').map(([, label]) => label);
}

export interface ChainDateView {
  eventKey: string;
  hasMeeting: boolean;
  guests: ChainGuestView[];
  chain: ChainNoteData | null;
  updatedAt: Date | null;
}

/** Older notes may hold a line written to 阿麒 among the notices; readers never see it. */
function cleanChainNote(data: ChainNoteData): ChainNoteData {
  return { title: data.title ?? null, footer: chainNotices(data.footer ?? []), links: data.links ?? [] };
}

export async function chainForDate(eventKey: string): Promise<ChainDateView> {
  const [notes, chainNote, session] = await Promise.all([
    prisma.agentNote.findMany({ where: { kind: GUEST_KIND, eventKey, status: { in: OPEN_STATUSES } }, orderBy: { createdAt: 'asc' } }),
    prisma.agentNote.findFirst({ where: { kind: CHAIN_KIND, subjectKey: `chain:${eventKey}` } }),
    prisma.meetingSession.findUnique({ where: { weekId: eventKey }, select: { id: true } }),
  ]);
  const guests: ChainGuestView[] = [];
  for (const note of notes) {
    const data = readGuestData(note);
    if (!data) continue;
    const { entry } = data;
    guests.push({
      id: note.id,
      number: guests.length + 1,
      guestName: entry.guestName,
      englishName: entry.englishName,
      industry: entry.industry,
      referrer: entry.referrer,
      referrerMemberName: data.referrerMemberName,
      host: entry.host,
      hostMemberName: data.hostMemberName,
      relationIndex: entry.relationIndex,
      joinIntent: entry.joinIntent,
      purpose: entry.purpose,
      notes: entry.notes,
      pending: note.status === 'pending',
      missing: missingFields(entry),
      applied: note.status === 'applied',
      participationId: typeof (note.data as { participationId?: unknown } | null)?.participationId === 'string' ? ((note.data as { participationId: string }).participationId) : null,
      conflicts: data.conflicts.map((conflict) => `另一則寫引薦人是「${conflict.value}」（${conflict.by}）`),
      updatedAt: note.updatedAt,
    });
  }
  const times = [...notes.map((note) => note.updatedAt), ...(chainNote ? [chainNote.updatedAt] : [])];
  return {
    eventKey,
    hasMeeting: Boolean(session),
    guests,
    chain: chainNote?.data ? cleanChainNote(chainNote.data as unknown as ChainNoteData) : null,
    updatedAt: times.length > 0 ? new Date(Math.max(...times.map((time) => time.getTime()))) : null,
  };
}

function nameKey(value: string) {
  return value.normalize('NFKC').replace(/[\s()（）]/g, '').toLowerCase();
}

/** Finds one open guest of a date by name: exact key first, then a unique partial match. */
async function findGuest(eventKey: string, name: string) {
  const notes = await prisma.agentNote.findMany({ where: { kind: GUEST_KIND, eventKey, status: { in: OPEN_STATUSES } } });
  const wanted = nameKey(name);
  const rows = notes.map((note) => ({ note, data: readGuestData(note) })).filter((row): row is { note: AgentNote; data: GuestNoteData } => row.data !== null);
  const exact = rows.filter((row) => guestKey(row.data.entry) === wanted || nameKey(`${row.data.entry.guestName}${row.data.entry.englishName ?? ''}`) === wanted);
  if (exact.length === 1) return exact[0];
  const loose = rows.filter((row) => wanted.length >= 2 && (nameKey(row.data.entry.guestName).includes(wanted) || nameKey(row.data.entry.englishName ?? '').includes(wanted)));
  return loose.length === 1 ? loose[0] : null;
}

export type GuestFieldChanges = Partial<Pick<ChainEntry, 'industry' | 'referrer' | 'host' | 'relationIndex' | 'joinIntent' | 'purpose' | 'englishName'>> & { note?: string | null };

/**
 * Changes, moves or cancels one guest. Returns what really happened, so 阿麒 only says what was done.
 * A move keeps the old note as `moved` (history) and records the guest under the new date.
 */
export async function updateGuest(input: {
  eventKey: string;
  guestName: string;
  action: 'update' | 'move' | 'cancel';
  changes: GuestFieldChanges;
  moveTo: string | null;
  source: ChainSource;
}): Promise<{ ok: true; action: string; eventKey: string; noteId: string; changed: string[] } | { ok: false; reason: string }> {
  const found = await findGuest(input.eventKey, input.guestName);
  if (!found) return { ok: false, reason: `${input.eventKey} 的接龍裡找不到「${input.guestName}」，或有兩位名字很像。先用 list_chain 看名單。` };
  const { note, data } = found;
  const at = new Date().toISOString();
  const by = input.source.authorName ?? '群組成員';
  const members = await roster();

  if (input.action === 'cancel') {
    await prisma.agentNote.update({
      where: { id: note.id },
      data: { status: 'dismissed', history: json([...history(note), { at, by, action: 'updated', changes: ['cancelled'] } satisfies HistoryItem]) },
    });
    return { ok: true, action: 'cancelled', eventKey: input.eventKey, noteId: note.id, changed: [] };
  }

  const entry: ChainEntry = { ...data.entry, notes: [...data.entry.notes] };
  const changed: string[] = [];
  for (const field of ['industry', 'referrer', 'host', 'purpose', 'englishName'] as const) {
    const value = input.changes[field];
    if (typeof value === 'string' && value.trim() && value.trim() !== entry[field]) {
      entry[field] = value.trim();
      changed.push(field);
    }
  }
  for (const field of ['relationIndex', 'joinIntent'] as const) {
    const value = input.changes[field];
    if (typeof value === 'number' && value >= 1 && value <= 5 && value !== entry[field]) {
      entry[field] = value;
      changed.push(field);
    }
  }
  const extra = input.changes.note?.trim();
  if (extra && !entry.notes.includes(extra)) {
    entry.notes.push(extra);
    changed.push('notes');
  }

  if (input.action === 'move') {
    if (!input.moveTo || !/^\d{4}-\d{2}-\d{2}$/.test(input.moveTo)) return { ok: false, reason: '要改到哪一天？請給 YYYY-MM-DD。' };
    if (input.moveTo === input.eventKey) return { ok: false, reason: '新日期和原本的一樣。' };
    const moved = await recordGuests({ eventKey: input.moveTo, entries: [entry], source: input.source });
    await prisma.agentNote.update({
      where: { id: note.id },
      data: {
        status: 'moved',
        history: json([...history(note), { at, by, action: 'updated', changes: [`moved:${input.moveTo}`] } satisfies HistoryItem]),
      },
    });
    return { ok: true, action: 'moved', eventKey: input.moveTo, noteId: moved.noteIds[0] ?? note.id, changed };
  }

  if (changed.length === 0) return { ok: true, action: 'unchanged', eventKey: input.eventKey, noteId: note.id, changed };
  // A person correcting the referrer settles an earlier conflict.
  const conflicts = changed.includes('referrer') ? [] : data.conflicts;
  const next = guestData(entry, members, conflicts);
  await prisma.agentNote.update({
    where: { id: note.id },
    data: {
      data: json(next),
      summary: guestSummary(next),
      memberId: next.referrerMemberId,
      status: note.status === 'pending' && conflicts.length === 0 && changed.includes('referrer') ? 'confirmed' : note.status,
      sourceMessageIds: !input.source.messageId || note.sourceMessageIds.includes(input.source.messageId) ? undefined : { push: input.source.messageId },
      history: json([...history(note), { at, by, action: 'updated', changes: changed } satisfies HistoryItem]),
    },
  });
  return { ok: true, action: 'updated', eventKey: input.eventKey, noteId: note.id, changed };
}

export interface GuestEdit {
  guestName: string;
  englishName: string | null;
  industry: string | null;
  referrer: string | null;
  relationIndex: number | null;
  joinIntent: number | null;
  purpose: string | null;
  host: string | null;
  notes: string[];
}

const EDIT_FIELDS = ['guestName', 'englishName', 'industry', 'referrer', 'relationIndex', 'joinIntent', 'purpose', 'host'] as const;

/**
 * A member or leader editing one chain guest on the chain page (owner, 2026-12-04). Unlike a repost,
 * what they type is what is kept: a cleared field becomes blank. The copy text is built from these
 * notes, so it follows at once. A renamed guest must not collide with another guest of that date.
 */
export async function editChainGuest(input: { eventKey: string; noteId: string; edit: GuestEdit; actorName: string }) {
  const note = await prisma.agentNote.findFirst({ where: { id: input.noteId, kind: GUEST_KIND, eventKey: input.eventKey, status: { in: OPEN_STATUSES } } });
  const data = note ? readGuestData(note) : null;
  if (!note || !data) throw new Error('找不到這位接龍來賓，可能已經被移走或取消。');
  const guestName = input.edit.guestName.trim();
  if (!guestName || guestName.length > 30) throw new Error('請填來賓姓名（30 字以內）。');

  const entry: ChainEntry = { ...data.entry, ...input.edit, guestName, notes: input.edit.notes };
  const key = guestKey(entry);
  if (key !== guestKey(data.entry)) {
    const others = await prisma.agentNote.findMany({ where: { kind: GUEST_KIND, eventKey: input.eventKey, status: { in: OPEN_STATUSES }, id: { not: note.id } } });
    if (others.some((other) => { const otherData = readGuestData(other); return otherData !== null && guestKey(otherData.entry) === key; })) {
      throw new Error(`這天已經有一位「${guestName}」。`);
    }
  }

  const changed: string[] = EDIT_FIELDS.filter((field) => !same(data.entry[field], entry[field]));
  if (data.entry.notes.join('\n') !== entry.notes.join('\n')) changed.push('notes');
  if (changed.length === 0) return { changed };

  // Fixing the referrer here settles a referrer conflict, as it does through 阿麒.
  const conflicts = changed.includes('referrer') ? [] : data.conflicts;
  const next = guestData(entry, await roster(), conflicts);
  await prisma.agentNote.update({
    where: { id: note.id },
    data: {
      data: json(next),
      summary: guestSummary(next),
      subjectKey: `guest:${input.eventKey}:${key}`,
      memberId: next.referrerMemberId,
      status: note.status === 'pending' && data.conflicts.length > 0 && conflicts.length === 0 ? 'confirmed' : note.status,
      history: json([...history(note), { at: new Date().toISOString(), by: input.actorName, action: 'updated', changes: [...changed, 'web'] } satisfies HistoryItem]),
    },
  });
  return { changed };
}

function same(a: string | number | null, b: string | number | null) {
  return (a ?? null) === (b ?? null);
}

export interface SeatingNoteData {
  text: string;
  subjects: string[];
  subjectMemberIds: string[];
}

export interface SeatingNoteResult {
  saved: boolean;
  kind: 'standing' | 'date';
  id: string | null;
  replaced: string | null;
  reason?: string;
  /** Standing rule waiting for a leader on the memory page; the old rule stays in force. */
  pending?: boolean;
  /** Meeting dates a one-time or multi-week instruction was written for. */
  dates?: string[];
  /** Active rules about the same people: ask whether to replace them or keep both. */
  conflicts?: { id: string; text: string; by: string }[];
}

/**
 * A seating instruction from any group (PRD-009 R4). One date → an AgentNote for that date; "every week
 * from now on" → a seating memory every draft reads. Recorded for bound and unbound people alike (Q4).
 * For a date, a correction replaces the same person's previous instruction for that date. Standing rules
 * replace others only by id, and may need a leader's confirmation (ARC-009 §8.3).
 */
export async function recordSeatingNote(input: {
  eventKey: string | null;
  text: string;
  subjects: string[];
  correction: boolean;
  source: ChainSource;
  threadPostId: string | null;
  /** Standing rules only: ids of the active rules this one replaces. */
  replaces?: string[];
  /** Standing rules only: the speaker wants both rules kept. */
  keepBoth?: boolean;
  /** Leaders replace any standing rule at once; everyone else needs confirmation for others' rules. */
  actorIsLeader?: boolean;
  /** Dated instructions: how many weekly meetings from eventKey on (1–8). */
  weeks?: number;
}): Promise<SeatingNoteResult> {
  const text = input.text.trim();
  if (!text) return { saved: false, kind: input.eventKey ? 'date' : 'standing', id: null, replaced: null, reason: '沒有內容。' };
  const author = input.source.authorName ?? '群組成員';

  if (!input.eventKey) {
    if (text.length > MAX_MEMORY_LENGTH) return { saved: false, kind: 'standing', id: null, replaced: null, reason: `長期規則請在 ${MAX_MEMORY_LENGTH} 字以內。` };
    return recordStandingRule({ ...input, text, author });
  }

  // Anyone may change seats for the meetings they name; only open-ended rules need more (ARC-009 §8.3).
  const dates = weeklyDates(input.eventKey, input.weeks ?? 1);
  const results: SeatingNoteResult[] = [];
  for (const eventKey of dates) results.push(await recordDateNote({ ...input, eventKey, text, author }));
  return {
    saved: results.some((result) => result.saved),
    kind: 'date',
    id: results[0]?.id ?? null,
    replaced: results.map((result) => result.replaced).filter(Boolean).join('；') || null,
    dates,
  };
}

/** The meeting date and the weekly ones after it; meetings are weekly, a skipped week simply gets an unused note. */
function weeklyDates(first: string, weeks: number) {
  const count = Math.min(Math.max(Math.trunc(weeks) || 1, 1), MAX_NOTE_WEEKS);
  const start = new Date(`${first}T00:00:00Z`);
  return Array.from({ length: count }, (_, index) => {
    const day = new Date(start.getTime() + index * 7 * 86_400_000);
    return day.toISOString().slice(0, 10);
  });
}

const MAX_NOTE_WEEKS = 8;

async function recordDateNote(input: {
  eventKey: string;
  text: string;
  author: string;
  subjects: string[];
  correction: boolean;
  source: ChainSource;
}): Promise<SeatingNoteResult> {
  const { text, author } = input;
  const at = new Date().toISOString();
  let replaced: string | null = null;
  if (input.correction) {
    const previous = await prisma.agentNote.findFirst({
      where: {
        kind: SEATING_NOTE_KIND,
        eventKey: input.eventKey,
        status: { in: OPEN_STATUSES },
        authorName: author,
        ...(input.source.messageId ? { NOT: { sourceMessageIds: { has: input.source.messageId } } } : {}),
      },
      orderBy: { createdAt: 'desc' },
    });
    if (previous) {
      await prisma.agentNote.update({
        where: { id: previous.id },
        data: { status: 'dismissed', history: json([...history(previous), { at, by: author, action: 'updated', changes: ['replaced'] } satisfies HistoryItem]) },
      });
      replaced = previous.summary;
    }
  }
  const members = await roster();
  const matched = input.subjects.map((name) => matchMemberName(name, members)).filter((member): member is RosterMember => member !== null);
  const session = await prisma.meetingSession.findUnique({ where: { weekId: input.eventKey }, select: { id: true } });
  const data: SeatingNoteData = { text, subjects: input.subjects.slice(0, 8), subjectMemberIds: [...new Set(matched.map((member) => member.id))] };
  const note = await prisma.agentNote.create({
    data: {
      kind: SEATING_NOTE_KIND,
      eventKey: input.eventKey,
      sessionId: session?.id ?? null,
      chatId: input.source.chatId,
      memberId: data.subjectMemberIds[0] ?? null,
      subjectKey: `seat:${input.eventKey}`,
      summary: text.slice(0, 200),
      data: json(data),
      confidence: 'high',
      status: 'confirmed',
      authorName: input.source.authorName,
      authorMemberId: input.source.authorMemberId,
      sourceMessageIds: input.source.messageId ? [input.source.messageId] : [],
      history: json([{ at, by: author, action: 'added' } satisfies HistoryItem]),
      reviewedBy: null,
      reviewedAt: null,
    },
  });
  return { saved: true, kind: 'date', id: note.id, replaced };
}

const STANDING_RULE_SELECT = { id: true, text: true, createdBy: true, authorMemberId: true, subjects: true, subjectMemberIds: true } as const;

function toStandingRule(row: { id: string; text: string; createdBy: string; authorMemberId: string | null; subjects: string[] | null; subjectMemberIds: string[] | null }): StandingRule {
  return { ...row, authorMemberId: row.authorMemberId ?? null, subjects: row.subjects ?? [], subjectMemberIds: row.subjectMemberIds ?? [] };
}

async function recordStandingRule(input: {
  text: string;
  author: string;
  subjects: string[];
  source: ChainSource;
  threadPostId: string | null;
  replaces?: string[];
  keepBoth?: boolean;
  actorIsLeader?: boolean;
}): Promise<SeatingNoteResult> {
  const { text, author } = input;
  const members = await roster();
  const matched = input.subjects.map((name) => matchMemberName(name, members)).filter((member): member is RosterMember => member !== null);
  const subjectMemberIds = [...new Set(matched.map((member) => member.id))];
  const subjectNames = [...new Set([...input.subjects, ...matched.map((member) => member.displayName)])];
  const waiting = await prisma.agentMemory.findFirst({ where: { scope: 'seating', status: 'pending', text }, select: { id: true } });
  if (waiting) return { saved: false, kind: 'standing', id: waiting.id, replaced: null, pending: true, reason: '同樣的更動已經在等幹部確認。' };
  const active = (await prisma.agentMemory.findMany({ where: { scope: 'seating', isActive: true }, select: STANDING_RULE_SELECT })).map(toStandingRule);
  const plan = planStandingRule(
    { text, subjectNames, subjectMemberIds, replaces: input.replaces ?? [], keepBoth: input.keepBoth === true },
    active,
    { name: author, memberId: input.source.authorMemberId, isLeader: input.actorIsLeader === true },
  );

  if (plan.action === 'duplicate') return { saved: false, kind: 'standing', id: plan.id, replaced: null, reason: '已經記過同樣的規則。' };
  if (plan.action === 'ask') {
    return {
      saved: false,
      kind: 'standing',
      id: null,
      replaced: null,
      conflicts: plan.conflicts.map((rule) => ({ id: rule.id, text: rule.text, by: rule.createdBy })),
      reason: plan.unknownIds.length > 0 ? 'replaces 裡有不是目前規則的 id，請從 conflicts 選。' : '目前有講到同一個人的規則，還沒存。',
    };
  }

  const replacing = active.filter((rule) => plan.replaceIds.includes(rule.id));
  const fields = {
    scope: 'seating',
    text,
    sourcePostIds: input.threadPostId ? [input.threadPostId] : [],
    createdBy: author,
    updatedBy: null,
    authorMemberId: input.source.authorMemberId,
    subjects: input.subjects.slice(0, 8),
    subjectMemberIds,
    replaces: plan.replaceIds,
  };

  if (plan.action === 'pending') {
    const memory = await prisma.agentMemory.create({ data: { ...fields, isActive: false, status: 'pending' } });
    await logOperation({
      actorRole: 'member',
      actorName: author,
      action: 'agent_memory_proposed',
      targetType: 'AgentMemory',
      targetId: memory.id,
      metadata: { replaces: plan.replaceIds },
    });
    await prisma.agentPost.create({
      data: {
        threadKey: 'main',
        author: '阿麒',
        authorRole: 'a_qi',
        kind: 'report',
        body: [`${author} 想更改座位規則，請到記憶頁確認（採用前，原本的規則照常有效）：`, ...replacing.map((rule) => `原本：${rule.text}`), `改成：${text}`].join('\n'),
        replyToId: null,
        draftId: null,
        noteIds: [],
        runId: null,
      },
    });
    return { saved: true, kind: 'standing', id: memory.id, replaced: null, pending: true };
  }

  const memory = await prisma.agentMemory.create({ data: { ...fields, isActive: true } });
  if (replacing.length > 0) {
    await prisma.agentMemory.updateMany({
      where: { id: { in: plan.replaceIds }, isActive: true },
      data: { isActive: false, status: 'replaced', replacedById: memory.id, updatedBy: author },
    });
    await logOperation({
      actorRole: input.actorIsLeader ? 'admin' : 'member',
      actorName: author,
      action: 'agent_memory_replaced',
      targetType: 'AgentMemory',
      targetId: memory.id,
      metadata: { replaces: plan.replaceIds },
    });
  }
  return { saved: true, kind: 'standing', id: memory.id, replaced: replacing.map((rule) => rule.text).join('；') || null };
}

/** Seating instructions for one date, for seat drafts and the chain page. */
export async function seatingNotesFor(eventKey: string) {
  const notes = await prisma.agentNote.findMany({
    where: { kind: SEATING_NOTE_KIND, eventKey, status: { in: OPEN_STATUSES } },
    orderBy: { createdAt: 'asc' },
    select: { id: true, summary: true, authorName: true, createdAt: true },
  });
  return notes.map((note) => ({ id: note.id, text: note.summary, by: note.authorName ?? '群組成員', at: note.createdAt.toISOString() }));
}

/** Every date from today on that has a talent chain, oldest first (PRD-009 R2.3 "@阿麒 人才接龍"). */
export async function upcomingChains(today = taipeiDateKey(), limit = 8): Promise<ChainDateView[]> {
  const dates = (await listChainDates(today)).slice(0, limit);
  return Promise.all(dates.map((item) => chainForDate(item.eventKey)));
}

// ---------------------------------------------------------------------------
// Leaders: chain guests → the meeting's guests (PRD-009 R5, TC-005)
// ---------------------------------------------------------------------------

function sameName(value: string) {
  return value.normalize('NFKC').replace(/\s+/g, '').toLowerCase();
}

/** What goes into Participation.note: the chain facts a guest row has no column for. */
function importNote(guest: ChainGuestView) {
  const parts = [
    `接龍 #${guest.number}`,
    guest.englishName,
    !guest.referrerMemberName && guest.referrer ? `引薦 ${guest.referrer}` : null,
    !guest.hostMemberName && guest.host ? `執事 ${guest.host}` : null,
    guest.relationIndex || guest.joinIntent ? `關係 ${guest.relationIndex ?? '-'}・意願 ${guest.joinIntent ?? '-'}` : null,
    guest.purpose ? `目的 ${guest.purpose}` : null,
    ...guest.notes,
  ];
  return parts.filter(Boolean).join('・').slice(0, 300);
}

export interface ChainImportResult {
  created: string[];
  linked: string[];
  skipped: Array<{ name: string; reason: string }>;
}

/**
 * Turns chain guests of a date into the meeting's guests (Participation kind=guest). A leader's server
 * action calls this; 阿麒 never does. A guest whose name is already a guest of the meeting (registered by
 * hand or by an adopted seat draft) is linked, not added twice. `noteIds` limits it to some guests; without
 * it, every confirmed guest that is not in yet is imported (pending ones wait for a leader to pick them).
 */
export async function importChainGuests(input: { eventKey: string; noteIds?: string[]; actorName: string }): Promise<ChainImportResult> {
  const session = await prisma.meetingSession.findUnique({ where: { weekId: input.eventKey }, select: { id: true } });
  if (!session) throw new Error('這天的例會還沒建立，建立後才能匯入來賓。');
  await prisma.agentNote.updateMany({
    where: { eventKey: input.eventKey, OR: [{ sessionId: null }, { sessionId: { isSet: false } }] },
    data: { sessionId: session.id },
  });

  const [view, participations, notes] = await Promise.all([
    chainForDate(input.eventKey),
    prisma.participation.findMany({ where: { sessionId: session.id, kind: 'guest' }, select: { id: true, displayName: true } }),
    prisma.agentNote.findMany({ where: { kind: GUEST_KIND, eventKey: input.eventKey, status: { in: OPEN_STATUSES } } }),
  ]);
  const byName = new Map(participations.map((row) => [sameName(row.displayName), row.id]));
  const stillThere = new Set(participations.map((row) => row.id));
  const noteById = new Map(notes.map((note) => [note.id, note]));
  const wanted = input.noteIds ? new Set(input.noteIds) : null;
  const result: ChainImportResult = { created: [], linked: [], skipped: [] };
  const at = new Date().toISOString();

  for (const guest of view.guests) {
    if (wanted && !wanted.has(guest.id)) continue;
    if (guest.applied && guest.participationId && stillThere.has(guest.participationId)) continue;
    if (!wanted && guest.pending) {
      result.skipped.push({ name: guest.guestName, reason: '待確認，請逐位確認後匯入' });
      continue;
    }
    const note = noteById.get(guest.id);
    const data = note ? readGuestData(note) : null;
    if (!note || !data) continue;

    let participationId = byName.get(sameName(guest.guestName)) ?? null;
    if (participationId) {
      result.linked.push(guest.guestName);
    } else {
      const created = await addGuest({
        sessionId: session.id,
        displayName: guest.guestName,
        guestIndustry: guest.industry,
        hostMemberId: data.hostMemberId,
        invitedByMemberId: data.referrerMemberId,
        note: importNote(guest),
      });
      participationId = created.id;
      byName.set(sameName(guest.guestName), created.id);
      result.created.push(guest.guestName);
    }
    await prisma.agentNote.update({
      where: { id: note.id },
      data: {
        status: 'applied',
        data: json({ ...data, participationId }),
        reviewedBy: input.actorName,
        reviewedAt: new Date(),
        history: json([...history(note), { at, by: input.actorName, action: 'updated', changes: ['imported'] } satisfies HistoryItem]),
      },
    });
  }

  if (result.created.length > 0 || result.linked.length > 0) {
    await logOperation({
      sessionId: session.id,
      actorRole: 'admin',
      actorName: input.actorName,
      action: 'talent_chain_imported',
      targetType: 'Participation',
      targetId: null,
      metadata: json({ eventKey: input.eventKey, created: result.created.length, linked: result.linked.length }),
    });
  }
  return result;
}

/** A leader decides a chain guest will not come (不採用). The note stays as history. */
export async function dismissChainGuest(input: { eventKey: string; noteId: string; actorName: string }) {
  const note = await prisma.agentNote.findFirst({ where: { id: input.noteId, kind: GUEST_KIND, eventKey: input.eventKey } });
  if (!note) throw new Error('找不到這位接龍來賓。');
  await prisma.agentNote.update({
    where: { id: note.id },
    data: {
      status: 'dismissed',
      reviewedBy: input.actorName,
      reviewedAt: new Date(),
      history: json([...history(note), { at: new Date().toISOString(), by: input.actorName, action: 'updated', changes: ['dismissed'] } satisfies HistoryItem]),
    },
  });
}

// ---------------------------------------------------------------------------
// "@阿麒 明天來賓": a meeting's guests with their hosts (TC-006; owner chose no push, 2026-12-03)
// ---------------------------------------------------------------------------

export interface MeetingGuestRow {
  number: number;
  name: string;
  industry: string | null;
  referrer: string | null;
  host: string | null;
  /** chain: still only in the 人才接龍, not yet one of the meeting's guests. */
  source: 'meeting' | 'chain';
}

export interface MeetingGuestList {
  eventKey: string;
  hasMeeting: boolean;
  guests: MeetingGuestRow[];
  /** The public seat map, when the event page is published. */
  seatMapPath: string | null;
}

/**
 * The meeting's guests (Participation kind=guest) with their hosts, then chain guests not imported yet.
 * Without a meeting, only the chain. Read-only; for the free reply card, never pushed.
 */
export async function meetingGuestList(eventKey: string): Promise<MeetingGuestList> {
  const [session, chain, members] = await Promise.all([
    prisma.meetingSession.findUnique({ where: { weekId: eventKey }, select: { id: true, weekId: true, publicSlug: true, publicStatus: true } }),
    chainForDate(eventKey),
    prisma.member.findMany({ select: { id: true, displayName: true } }),
  ]);
  const nameOf = new Map(members.map((member) => [member.id, member.displayName]));
  const rows: MeetingGuestRow[] = [];
  const listed = new Set<string>();

  if (session) {
    const guests = await prisma.participation.findMany({
      where: { sessionId: session.id, kind: 'guest', status: { not: 'absent' } },
      orderBy: { createdAt: 'asc' },
    });
    const fromChain = new Map(chain.guests.map((guest) => [sameName(guest.guestName), guest]));
    for (const guest of guests) {
      const chainGuest = fromChain.get(sameName(guest.displayName));
      listed.add(sameName(guest.displayName));
      rows.push({
        number: rows.length + 1,
        name: guest.displayName,
        industry: guest.guestIndustry ?? chainGuest?.industry ?? null,
        referrer: (guest.invitedByMemberId ? nameOf.get(guest.invitedByMemberId) : null) ?? chainGuest?.referrerMemberName ?? chainGuest?.referrer ?? null,
        host: (guest.hostMemberId ? nameOf.get(guest.hostMemberId) : null) ?? chainGuest?.hostMemberName ?? chainGuest?.host ?? null,
        source: 'meeting',
      });
    }
  }
  for (const guest of chain.guests) {
    if (listed.has(sameName(guest.guestName))) continue;
    rows.push({
      number: rows.length + 1,
      name: guest.guestName,
      industry: guest.industry,
      referrer: guest.referrerMemberName ?? guest.referrer,
      host: guest.hostMemberName ?? guest.host,
      source: 'chain',
    });
  }

  const published = session ? isEventPublic(session.publicStatus) : false;
  const slug = session?.publicSlug && !session.publicSlug.startsWith('__') ? session.publicSlug : eventKey;
  return { eventKey, hasMeeting: Boolean(session), guests: rows, seatMapPath: published ? `/e/${encodeURIComponent(slug)}` : null };
}
