import 'server-only';

import type { AgentDraft, Prisma } from '@prisma/client';
import { prisma } from '@/server/db/prisma';
import { AiInputError, GRID_COLUMNS, SEAT_TYPES, evaluateGridArrangement, saveGridArrangement, type AiSeat, type SeatType } from '@/server/ai/seating-service';
import { findLatestSeatMapByWeekId } from '@/server/repositories/seating-workspace-repository';
import { getEventByKey } from '@/server/tbx/events';
import { logOperation } from '@/server/tbx/log';

/**
 * 阿麒's seat map drafts (PRD-005 R5, ARC-009 §5.2). A draft lives only in AgentDraft: the public
 * page and the grid editor never read it. It becomes the official seat map only when a leader
 * adopts it, which re-runs the checks and saves through saveGridArrangement.
 */

export const SEAT_DRAFT = 'seat_map';
export const A_QI_DRAFT_AUTHOR = '阿麒';

export interface SeatDraftGuest {
  guestNumber: string;
  name: string;
  industry: string;
  /** Member display name of whoever invited the guest. */
  referrer: string;
}

export interface SeatDraftContent {
  topRoles: Array<{ role: string; name: string }>;
  rows: Array<Array<AiSeat | null>>;
  heroes: string[];
  /** Guest details for registering them when the draft is adopted. Older drafts have none. */
  guests?: SeatDraftGuest[];
}

export interface SeatDraftReason {
  target: string;
  reason: string;
}

export type SeatDraftReport = Awaited<ReturnType<typeof evaluateGridArrangement>>['report'];

function str(value: unknown, max: number) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function list(value: unknown) {
  return Array.isArray(value) ? value : [];
}

/** Model input → stored content. Empty names are empty seats; rows are padded to 4 seats. */
export function normalizeSeatDraft(input: unknown): SeatDraftContent {
  const source = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
  const topRoles = list(source.topRoles)
    .map((role) => (role && typeof role === 'object' ? (role as Record<string, unknown>) : {}))
    .map((role) => ({ role: str(role.role, 20), name: str(role.name, 40) }))
    .filter((role) => role.role);
  const rows = list(source.rows).map((row, rowIndex) => {
    const seats = list(row);
    if (seats.length > GRID_COLUMNS) throw new AiInputError(`rows[${rowIndex}] 超過 ${GRID_COLUMNS} 格。`);
    const normalized = seats.map((seat): AiSeat | null => {
      const value = seat && typeof seat === 'object' ? (seat as Record<string, unknown>) : {};
      const name = str(value.name, 40);
      if (!name) return null;
      const type = (SEAT_TYPES as readonly string[]).includes(str(value.type, 10)) ? (str(value.type, 10) as SeatType) : 'member';
      const guestNumber = str(value.guestNumber, 10);
      const hostFor = str(value.hostFor, 10);
      return { name, type, ...(guestNumber ? { guestNumber } : {}), ...(hostFor ? { hostFor } : {}) };
    });
    return [...normalized, ...Array<null>(GRID_COLUMNS - normalized.length).fill(null)];
  });
  // Trailing empty rows carry nothing.
  while (rows.length > 0 && rows[rows.length - 1].every((seat) => seat === null)) rows.pop();
  if (rows.length === 0) throw new AiInputError('草稿沒有任何座位。');
  const heroes = list(source.heroes).map((name) => str(name, 40)).filter(Boolean);
  const guests = list(source.guests)
    .map((guest) => (guest && typeof guest === 'object' ? (guest as Record<string, unknown>) : {}))
    .map((guest) => ({ guestNumber: str(guest.guestNumber, 10), name: str(guest.name, 40), industry: str(guest.industry, 80), referrer: str(guest.referrer, 40) }))
    .filter((guest) => guest.name)
    .slice(0, 30);
  return { topRoles, rows, heroes, guests };
}

function normalizeReasons(input: unknown): SeatDraftReason[] {
  return list(input)
    .map((item) => (item && typeof item === 'object' ? (item as Record<string, unknown>) : {}))
    .map((item) => ({ target: str(item.target, 60), reason: str(item.reason, 300) }))
    .filter((item) => item.target && item.reason)
    .slice(0, 40);
}

async function loadWeeklyEvent(eventKey: string) {
  const event = await getEventByKey(eventKey);
  if (!event) throw new AiInputError(`找不到活動 ${eventKey}。`, 404);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(event.weekId)) throw new AiInputError('這場活動不是每週例會，沒有格狀座位表。', 409);
  return event;
}

/** Checks a draft without saving anything. */
export async function evaluateSeatDraft(eventKey: string, input: unknown) {
  const content = normalizeSeatDraft(input);
  const { report } = await evaluateGridArrangement(eventKey, content);
  return { content, report };
}

/**
 * Saves a new version of the event's seat draft. The previous open draft becomes `superseded`.
 * A draft that fails the checks is still saved, with its problems listed, so leaders can see why.
 */
export async function saveSeatDraft(input: {
  eventKey: string;
  arrangement: unknown;
  summary: unknown;
  rationale: unknown;
  openQuestions: unknown;
  runId?: string | null;
}) {
  const event = await loadWeeklyEvent(input.eventKey);
  const { content, report } = await evaluateSeatDraft(event.weekId, input.arrangement);
  const latestMap = await findLatestSeatMapByWeekId(event.weekId);
  const previous = await prisma.agentDraft.findFirst({
    where: { sessionId: event.id, kind: SEAT_DRAFT },
    orderBy: { version: 'desc' },
    select: { id: true, version: true, status: true },
  });

  await prisma.agentDraft.updateMany({
    where: { sessionId: event.id, kind: SEAT_DRAFT, status: 'draft' },
    data: { status: 'superseded' },
  });
  const version = (previous?.version ?? 0) + 1;
  const draft = await prisma.agentDraft.create({
    data: {
      kind: SEAT_DRAFT,
      sessionId: event.id,
      eventKey: event.weekId,
      title: `${event.title} 座位表草稿 第 ${version} 版`,
      summary: str(input.summary, 1000),
      content: content as unknown as Prisma.InputJsonValue,
      rationale: normalizeReasons(input.rationale) as unknown as Prisma.InputJsonValue,
      validation: report as unknown as Prisma.InputJsonValue,
      openQuestions: list(input.openQuestions).map((question) => str(question, 200)).filter(Boolean).slice(0, 10),
      status: 'draft',
      version,
      parentId: previous?.id ?? null,
      baseVersion: latestMap?.version ?? null,
      runId: input.runId ?? null,
      createdBy: A_QI_DRAFT_AUTHOR,
      adoptedBy: null,
      adoptedAt: null,
    },
  });
  return { draft, report };
}

export async function getOpenSeatDraft(sessionId: string) {
  return prisma.agentDraft.findFirst({ where: { sessionId, kind: SEAT_DRAFT, status: 'draft' }, orderBy: { version: 'desc' } });
}

export async function listSeatDrafts(sessionId: string) {
  return prisma.agentDraft.findMany({ where: { sessionId, kind: SEAT_DRAFT }, orderBy: { version: 'desc' }, take: 20 });
}

export function draftContent(draft: Pick<AgentDraft, 'content'>) {
  return draft.content as unknown as SeatDraftContent;
}

export function draftReport(draft: Pick<AgentDraft, 'validation'>) {
  return (draft.validation ?? null) as unknown as SeatDraftReport | null;
}

export function draftReasons(draft: Pick<AgentDraft, 'rationale'>) {
  return (Array.isArray(draft.rationale) ? draft.rationale : []) as unknown as SeatDraftReason[];
}

/**
 * A leader adopts a draft: re-check, then save it as a new official seat map version.
 * Refuses when the official seat map changed after the draft was made, unless `overwrite`.
 */
export async function adoptSeatDraft(draftId: string, leaderName: string, options: { overwrite?: boolean } = {}) {
  const draft = await prisma.agentDraft.findUnique({ where: { id: draftId } });
  if (!draft || draft.kind !== SEAT_DRAFT || !draft.eventKey) throw new Error('找不到這份草稿。');
  if (draft.status !== 'draft') throw new Error('這份草稿已經不是最新的待採用版本。');

  const latestMap = await findLatestSeatMapByWeekId(draft.eventKey);
  const currentVersion = latestMap?.version ?? null;
  if (!options.overwrite && currentVersion !== draft.baseVersion) {
    throw new Error(`正式座位表在草稿之後改過（現在是第 ${currentVersion} 版）。請讓阿麒重排，或確定要覆蓋再按「仍然採用」。`);
  }

  // Claim the draft first so two leaders cannot adopt it twice.
  const { count } = await prisma.agentDraft.updateMany({ where: { id: draft.id, status: 'draft' }, data: { status: 'adopting' } });
  if (count === 0) throw new Error('這份草稿剛被處理過，請重新整理。');
  try {
    const content = draftContent(draft);
    const result = await saveGridArrangement(
      draft.eventKey,
      { ...content, reason: `採用阿麒的草稿第 ${draft.version} 版` },
      `阿麒草稿（${leaderName} 採用）`,
    );
    await prisma.agentDraft.update({
      where: { id: draft.id },
      data: {
        status: 'adopted',
        adoptedBy: leaderName,
        adoptedAt: new Date(),
        resultRef: { seatMapVersion: result.version } as Prisma.InputJsonValue,
      },
    });
    await logOperation({
      sessionId: draft.sessionId,
      actorRole: 'admin',
      actorName: leaderName,
      action: 'agent_draft_adopted',
      targetType: 'AgentDraft',
      targetId: draft.id,
      metadata: { kind: draft.kind, draftVersion: draft.version, seatMapVersion: result.version, overwrite: Boolean(options.overwrite) },
    });
    return { seatMapVersion: result.version, editorUrl: result.editorUrl, eventKey: draft.eventKey, content };
  } catch (error) {
    await prisma.agentDraft.update({ where: { id: draft.id }, data: { status: 'draft' } });
    if (error instanceof AiInputError) throw new Error(`沒有採用：${error.message}`);
    throw error;
  }
}

/** Keeps the follow-up results (guests, gifts, public page, poll) with the adopted draft. */
export async function recordDraftSetup(draftId: string, setup: Array<{ step: string; ok: boolean; message: string }>) {
  const draft = await prisma.agentDraft.findUnique({ where: { id: draftId }, select: { resultRef: true } });
  const current = draft?.resultRef && typeof draft.resultRef === 'object' && !Array.isArray(draft.resultRef) ? draft.resultRef : {};
  await prisma.agentDraft.update({ where: { id: draftId }, data: { resultRef: { ...current, setup } as Prisma.InputJsonValue } });
}

export function draftSetup(draft: Pick<AgentDraft, 'resultRef'>) {
  const ref = draft.resultRef as { setup?: Array<{ step: string; ok: boolean; message: string }> } | null;
  return Array.isArray(ref?.setup) ? ref.setup : [];
}

export async function discardSeatDraft(draftId: string, leaderName: string) {
  const draft = await prisma.agentDraft.findUnique({ where: { id: draftId }, select: { id: true, sessionId: true, status: true, version: true } });
  if (!draft) throw new Error('找不到這份草稿。');
  if (draft.status !== 'draft') throw new Error('只有待採用的草稿可以標成不採用。');
  await prisma.agentDraft.update({ where: { id: draft.id }, data: { status: 'discarded' } });
  await logOperation({
    sessionId: draft.sessionId,
    actorRole: 'admin',
    actorName: leaderName,
    action: 'agent_draft_discarded',
    targetType: 'AgentDraft',
    targetId: draft.id,
    metadata: { draftVersion: draft.version },
  });
}
