import 'server-only';

import { randomUUID } from 'node:crypto';
import type { Prisma, Reminder } from '@prisma/client';
import { prisma } from '@/server/db/prisma';
import { isFriend } from '@/server/line/messaging';
import { logOperation } from '@/server/tbx/log';
import {
  describeRule,
  formatSlot,
  nextOccurrence,
  normalizeRule,
  taipeiParts,
  type ReminderRule,
  type RuleInput,
} from '@/lib/reminders/schedule';

/**
 * Group reminders (PRD-008, ARC-011). Created from an @阿麒 in a group or a private chat with 阿麒,
 * sent as private messages to each assignee. Callers check access; this module checks who may change
 * a reminder (creator, assignee, leader).
 */

export const OPEN_STATUSES = ['scheduled', 'reminding'] as const;
export const REMINDER_STATUSES = ['scheduled', 'reminding', 'sent', 'missed', 'done', 'cancelled'] as const;
export type ReminderStatus = (typeof REMINDER_STATUSES)[number];

export const REMINDER_STATUS_LABEL: Record<string, string> = {
  scheduled: '待提醒',
  reminding: '提醒中',
  sent: '已提醒',
  missed: '未發送',
  done: '完成',
  cancelled: '已刪除',
};

export const SKIP_REASON_LABEL: Record<string, string> = {
  quota: '本月推播額度用完',
  not_friend: '負責人還沒加阿麒好友',
  no_line: '負責人沒有綁定 LINE',
  line_error: 'LINE 發送失敗',
};

export const MAX_TASK_LENGTH = 120;
const MAX_ITEMS = 20;

export interface Assignee {
  name: string;
  memberId: string | null;
  lineUserId: string | null;
  matched: boolean;
  /** Friends with 阿麒, so a private message arrives. Null when unknown. */
  reachable: boolean | null;
}

/** Someone @-mentioned in the message, as LINE reported it. */
export interface MentionRef {
  text: string;
  lineUserId: string | null;
  memberId: string | null;
  memberName: string | null;
}

/** Who is acting: from LINE's userId or the site session, never from message text. */
export interface ReminderActor {
  name: string;
  memberId: string | null;
  lineUserId: string | null;
  leader: boolean;
}

export interface ReminderItemInput {
  task: string;
  assignees: string[];
  note?: string | null;
  unsure?: string[];
  rule: RuleInput;
}

export function isOpen(status: string) {
  return (OPEN_STATUSES as readonly string[]).includes(status);
}

export function readAssignees(value: Prisma.JsonValue): Assignee[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return [];
    const row = item as Record<string, unknown>;
    if (typeof row.name !== 'string') return [];
    return [
      {
        name: row.name,
        memberId: typeof row.memberId === 'string' ? row.memberId : null,
        lineUserId: typeof row.lineUserId === 'string' ? row.lineUserId : null,
        matched: row.matched === true,
        reachable: typeof row.reachable === 'boolean' ? row.reachable : null,
      },
    ];
  });
}

export function readRule(value: Prisma.JsonValue): ReminderRule {
  const row = (value && typeof value === 'object' && !Array.isArray(value) ? value : {}) as Record<string, unknown>;
  const kind = row.kind === 'once' || row.kind === 'daily' || row.kind === 'weekly' ? row.kind : 'before_due';
  return {
    kind,
    at: typeof row.at === 'string' ? row.at : '09:00',
    on: typeof row.on === 'string' ? row.on : null,
    startsOn: typeof row.startsOn === 'string' ? row.startsOn : null,
    endsOn: typeof row.endsOn === 'string' ? row.endsOn : null,
    weekday: typeof row.weekday === 'number' ? row.weekday : null,
  };
}

export function assigneeText(assignees: Assignee[], creatorName: string) {
  if (assignees.length === 0) return creatorName;
  return assignees
    .map((person) => {
      if (!person.matched) return `${person.name}（沒對到夥伴）`;
      if (!person.lineUserId) return `${person.name}（沒綁 LINE）`;
      if (person.reachable === false) return `${person.name}（未加阿麒好友）`;
      return person.name;
    })
    .join('、');
}

export function whenText(reminder: Pick<Reminder, 'rule' | 'dueOn' | 'nextRemindAt' | 'status'>) {
  const rule = describeRule(readRule(reminder.rule), reminder.dueOn ?? null);
  if (!isOpen(reminder.status) || !reminder.nextRemindAt) return rule;
  return `下次 ${formatSlot(reminder.nextRemindAt)}（${rule}）`;
}

function normalizeName(value: string) {
  return value.replace(/^@+/, '').replace(/[\s()（）]/g, '').toLowerCase();
}

const SELF_WORDS = new Set(['我', '自己', '我自己', 'me']);

/** Matches names 阿麒 read to members: @-mentions first (LINE gives their userId), then the roster. */
export async function resolveAssignees(names: string[], mentions: MentionRef[], creator: ReminderActor): Promise<Assignee[]> {
  const roster = await prisma.member.findMany({ where: { isActive: true }, select: { id: true, displayName: true, aliases: true } });
  const result: Assignee[] = [];
  const seen = new Set<string>();
  const wanted = names.map((name) => name.trim()).filter(Boolean).slice(0, 12);

  const push = (person: Assignee) => {
    const key = person.memberId ?? person.lineUserId ?? `name:${normalizeName(person.name)}`;
    if (seen.has(key)) return;
    seen.add(key);
    result.push(person);
  };

  for (const raw of wanted.length > 0 ? wanted : ['我']) {
    const name = normalizeName(raw);
    if (!name) continue;
    if (SELF_WORDS.has(name)) {
      push({ name: creator.name, memberId: creator.memberId, lineUserId: creator.lineUserId, matched: Boolean(creator.memberId || creator.lineUserId), reachable: null });
      continue;
    }
    const mention = mentions.find((item) => {
      const text = normalizeName(item.text);
      return text && (text === name || text.includes(name) || name.includes(text));
    });
    if (mention && (mention.memberId || mention.lineUserId)) {
      push({
        name: mention.memberName ?? mention.text.replace(/^@+/, '').trim(),
        memberId: mention.memberId,
        lineUserId: mention.lineUserId,
        matched: true,
        reachable: null,
      });
      continue;
    }
    const exact = roster.filter(
      (member) => normalizeName(member.displayName) === name || member.aliases.some((alias) => normalizeName(alias) === name),
    );
    const loose =
      exact.length > 0
        ? exact
        : name.length >= 2
          ? roster.filter((member) => {
              const display = normalizeName(member.displayName);
              return display.includes(name) || (display.length >= 2 && name.includes(display));
            })
          : [];
    if (loose.length === 1) {
      push({ name: loose[0].displayName, memberId: loose[0].id, lineUserId: null, matched: true, reachable: null });
    } else {
      push({ name: raw.replace(/^@+/, '').trim().slice(0, 30), memberId: null, lineUserId: null, matched: false, reachable: null });
    }
  }

  // LINE accounts of matched members, then whether a private message would arrive.
  const memberIds = result.filter((person) => person.memberId && !person.lineUserId).map((person) => person.memberId as string);
  if (memberIds.length > 0) {
    const identities = await prisma.memberIdentity.findMany({
      where: { provider: 'line', memberId: { in: memberIds } },
      select: { memberId: true, subject: true },
    });
    const byMember = new Map(identities.map((identity) => [identity.memberId, identity.subject]));
    for (const person of result) if (person.memberId && !person.lineUserId) person.lineUserId = byMember.get(person.memberId) ?? null;
  }
  await Promise.all(
    result.map(async (person) => {
      if (!person.lineUserId) return;
      person.reachable = await isFriend(person.lineUserId).catch(() => null);
    }),
  );
  return result;
}

function sameTask(value: string) {
  return value.replace(/[\s，,。.、！!？?]/g, '').toLowerCase();
}

export interface CreateResult {
  batchId: string;
  created: Reminder[];
  skipped: Array<{ task: string; reason: string }>;
  duplicates: Array<{ task: string; chatName: string }>;
}

/** Creates the reminders from one request. They are live at once (PRD-008 Q5); the card lets people delete them. */
export async function createReminders(input: {
  chatId: string;
  items: ReminderItemInput[];
  actor: ReminderActor;
  mentions: MentionRef[];
  origin: 'line_mention' | 'console';
  sourcePostId?: string | null;
  allowDuplicate?: boolean;
  now?: Date;
}): Promise<CreateResult> {
  const now = input.now ?? new Date();
  const batchId = randomUUID();
  const result: CreateResult = { batchId, created: [], skipped: [], duplicates: [] };

  const recent = input.allowDuplicate
    ? []
    : await prisma.reminder.findMany({
        where: {
          createdByName: input.actor.name,
          chatId: { not: input.chatId },
          status: { in: [...OPEN_STATUSES] },
          createdAt: { gte: new Date(now.getTime() - 24 * 60 * 60 * 1000) },
        },
        select: { task: true, chatId: true },
      });
  const chatNames = new Map(
    (await prisma.lineChat.findMany({ where: { id: { in: [...new Set(recent.map((row) => row.chatId))] } }, select: { id: true, name: true } })).map(
      (chat) => [chat.id, chat.name ?? '另一個群組'],
    ),
  );

  for (const item of input.items.slice(0, MAX_ITEMS)) {
    const task = item.task.trim().slice(0, MAX_TASK_LENGTH);
    if (!task) continue;
    const duplicate = recent.find((row) => sameTask(row.task) === sameTask(task));
    if (duplicate) {
      result.duplicates.push({ task, chatName: chatNames.get(duplicate.chatId) ?? '另一個群組' });
      continue;
    }
    const normalized = normalizeRule(item.rule, now);
    if (!normalized.ok) {
      result.skipped.push({ task, reason: normalized.error });
      continue;
    }
    const assignees = await resolveAssignees(item.assignees, input.mentions, input.actor);
    const review = [...normalized.review, ...(item.unsure ?? []).map((text) => text.trim().slice(0, 60)).filter(Boolean)];
    if (assignees.some((person) => !person.matched)) review.push('有負責人沒對到夥伴');
    const reminder = await prisma.reminder.create({
      data: {
        chatId: input.chatId,
        batchId,
        task,
        note: item.note?.trim().slice(0, 200) || null,
        assignees: assignees as unknown as Prisma.InputJsonValue,
        assigneeMemberIds: [...new Set(assignees.map((person) => person.memberId).filter((id): id is string => Boolean(id)))],
        dueOn: normalized.dueOn,
        rule: normalized.rule as unknown as Prisma.InputJsonValue,
        nextRemindAt: nextOccurrence(normalized.rule, normalized.dueOn, now),
        status: 'scheduled',
        previousStatus: null,
        lastRemindedAt: null,
        lastSkipReason: null,
        needsReview: [...new Set(review)].slice(0, 5),
        origin: input.origin,
        sourceMessageId: null,
        sourcePostId: input.sourcePostId ?? null,
        createdByMemberId: input.actor.memberId,
        createdByName: input.actor.name,
        closedByName: null,
        closedAt: null,
      },
    });
    result.created.push(reminder);
  }

  if (result.created.length > 0) {
    await logOperation({
      actorRole: input.actor.leader ? 'admin' : 'member',
      actorName: input.actor.name,
      action: 'reminder_created',
      targetType: 'Reminder',
      targetId: result.created[0].id,
      metadata: { batchId, count: result.created.length, chatId: input.chatId, origin: input.origin },
    });
  }
  return result;
}

export function canManage(reminder: Pick<Reminder, 'createdByMemberId' | 'assigneeMemberIds' | 'assignees'>, actor: ReminderActor) {
  if (actor.leader) return true;
  if (actor.memberId && (reminder.createdByMemberId === actor.memberId || reminder.assigneeMemberIds.includes(actor.memberId))) return true;
  if (actor.lineUserId && readAssignees(reminder.assignees).some((person) => person.lineUserId === actor.lineUserId)) return true;
  return false;
}

export const NOT_ALLOWED = '只有建立的人、負責人或幹部可以改這個提醒。';

export type CloseAction = 'done' | 'cancel' | 'restore';

export type ChangeResult = { error: string; reminder?: undefined } | { reminder: Reminder; error?: undefined };

/** Done, cancel (soft delete) or restore one reminder. Returns the updated row, or an error message. */
export async function changeReminderStatus(id: string, action: CloseAction, actor: ReminderActor, now = new Date()): Promise<ChangeResult> {
  const reminder = await prisma.reminder.findUnique({ where: { id } });
  if (!reminder) return { error: '找不到這個提醒。' };
  if (!canManage(reminder, actor)) return { error: NOT_ALLOWED };

  let data: Prisma.ReminderUpdateInput;
  if (action === 'restore') {
    if (reminder.status !== 'cancelled' && reminder.status !== 'done') return { reminder };
    const next = nextOccurrence(readRule(reminder.rule), reminder.dueOn ?? null, now);
    const status = next ? (reminder.remindCount > 0 ? 'reminding' : 'scheduled') : reminder.remindCount > 0 ? 'sent' : 'missed';
    data = { status, previousStatus: null, nextRemindAt: next, closedByName: null, closedAt: null };
  } else {
    if (reminder.status === (action === 'done' ? 'done' : 'cancelled')) return { reminder };
    data = {
      status: action === 'done' ? 'done' : 'cancelled',
      previousStatus: reminder.status,
      nextRemindAt: null,
      closedByName: actor.name,
      closedAt: now,
    };
  }
  const updated = await prisma.reminder.update({ where: { id }, data });
  await logOperation({
    actorRole: actor.leader ? 'admin' : 'member',
    actorName: actor.name,
    action: action === 'restore' ? 'reminder_restored' : action === 'done' ? 'reminder_done' : 'reminder_cancelled',
    targetType: 'Reminder',
    targetId: id,
    metadata: { chatId: reminder.chatId },
  });
  return { reminder: updated };
}

/** Changes what, when or who. Fields left undefined stay as they are. */
export async function updateReminder(
  id: string,
  changes: { task?: string; note?: string | null; rule?: RuleInput; assignees?: string[] },
  actor: ReminderActor,
  mentions: MentionRef[] = [],
  now = new Date(),
): Promise<ChangeResult> {
  const reminder = await prisma.reminder.findUnique({ where: { id } });
  if (!reminder) return { error: '找不到這個提醒。' };
  if (!canManage(reminder, actor)) return { error: NOT_ALLOWED };
  const data: Prisma.ReminderUpdateInput = {};
  if (changes.task !== undefined) {
    const task = changes.task.trim().slice(0, MAX_TASK_LENGTH);
    if (!task) return { error: '事項不能是空的。' };
    data.task = task;
  }
  if (changes.note !== undefined) data.note = changes.note?.trim().slice(0, 200) || null;
  if (changes.rule) {
    const normalized = normalizeRule(changes.rule, now);
    if (!normalized.ok) return { error: normalized.error };
    data.rule = normalized.rule as unknown as Prisma.InputJsonValue;
    data.dueOn = normalized.dueOn;
    data.needsReview = normalized.review;
    if (isOpen(reminder.status) || reminder.status === 'sent' || reminder.status === 'missed') {
      data.nextRemindAt = nextOccurrence(normalized.rule, normalized.dueOn, now);
      data.status = reminder.remindCount > 0 ? 'reminding' : 'scheduled';
    }
  }
  if (changes.assignees) {
    const assignees = await resolveAssignees(changes.assignees, mentions, actor);
    data.assignees = assignees as unknown as Prisma.InputJsonValue;
    data.assigneeMemberIds = [...new Set(assignees.map((person) => person.memberId).filter((value): value is string => Boolean(value)))];
  }
  const updated = await prisma.reminder.update({ where: { id }, data });
  await logOperation({
    actorRole: actor.leader ? 'admin' : 'member',
    actorName: actor.name,
    action: 'reminder_updated',
    targetType: 'Reminder',
    targetId: id,
    metadata: { chatId: reminder.chatId, fields: Object.keys(data) },
  });
  return { reminder: updated };
}

/** Reminders in one chat. A 1:1 chat lists the member's own (created or assigned) instead. */
export async function listChatReminders(chatId: string, options: { open?: boolean; take?: number } = {}) {
  return prisma.reminder.findMany({
    where: { chatId, ...(options.open ? { status: { in: [...OPEN_STATUSES] } } : {}) },
    orderBy: [{ nextRemindAt: 'asc' }, { createdAt: 'desc' }],
    take: options.take ?? 200,
  });
}

/**
 * Rows for a 「提醒列表」 card: open reminders first, then ones sent or missed in the last 7 days, so a
 * group whose reminders all went out still sees them (marked 已提醒).
 */
export async function remindersForCard(scope: { chatId: string } | { memberId: string }, now = new Date()) {
  const where: Prisma.ReminderWhereInput =
    'chatId' in scope ? { chatId: scope.chatId } : { OR: [{ assigneeMemberIds: { has: scope.memberId } }, { createdByMemberId: scope.memberId }] };
  const [open, recent] = await Promise.all([
    prisma.reminder.findMany({ where: { ...where, status: { in: [...OPEN_STATUSES] } }, orderBy: [{ nextRemindAt: 'asc' }], take: 20 }),
    prisma.reminder.findMany({
      where: { ...where, status: { in: ['sent', 'missed'] }, updatedAt: { gte: new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000) } },
      orderBy: { updatedAt: 'desc' },
      take: 8,
    }),
  ]);
  return { rows: [...open, ...recent], openCount: open.length };
}

export async function listMemberReminders(memberId: string, options: { open?: boolean; take?: number } = {}) {
  return prisma.reminder.findMany({
    where: {
      OR: [{ assigneeMemberIds: { has: memberId } }, { createdByMemberId: memberId }],
      ...(options.open ? { status: { in: [...OPEN_STATUSES] } } : {}),
    },
    orderBy: [{ nextRemindAt: 'asc' }, { createdAt: 'desc' }],
    take: options.take ?? 200,
  });
}

/** What a page may show: no LINE userIds, no source ids (ARC-011 §7). */
export interface ReminderView {
  id: string;
  chatId: string;
  task: string;
  note: string | null;
  who: string;
  assignees: Array<{ name: string; matched: boolean; reachable: boolean | null; hasLine: boolean }>;
  dueOn: string | null;
  when: string;
  nextRemindAt: Date | null;
  status: string;
  statusLabel: string;
  remindCount: number;
  lastRemindedAt: Date | null;
  skipReason: string | null;
  needsReview: string[];
  createdByName: string;
  closedByName: string | null;
  createdAt: Date;
}

export function toView(reminder: Reminder): ReminderView {
  const assignees = readAssignees(reminder.assignees);
  return {
    id: reminder.id,
    chatId: reminder.chatId,
    task: reminder.task,
    note: reminder.note ?? null,
    who: assigneeText(assignees, reminder.createdByName),
    assignees: assignees.map((person) => ({ name: person.name, matched: person.matched, reachable: person.reachable, hasLine: Boolean(person.lineUserId) })),
    dueOn: reminder.dueOn ?? null,
    when: whenText(reminder),
    nextRemindAt: reminder.nextRemindAt ?? null,
    status: reminder.status,
    statusLabel: REMINDER_STATUS_LABEL[reminder.status] ?? reminder.status,
    remindCount: reminder.remindCount,
    lastRemindedAt: reminder.lastRemindedAt ?? null,
    skipReason: reminder.lastSkipReason ? (SKIP_REASON_LABEL[reminder.lastSkipReason] ?? reminder.lastSkipReason) : null,
    needsReview: reminder.needsReview,
    createdByName: reminder.createdByName,
    closedByName: reminder.closedByName ?? null,
    createdAt: reminder.createdAt,
  };
}

/** Tab on the reminder pages. */
export const REMINDER_TABS = [
  { key: 'open', label: '待提醒', statuses: ['scheduled', 'reminding'] },
  { key: 'sent', label: '已提醒', statuses: ['sent', 'missed'] },
  { key: 'done', label: '完成', statuses: ['done'] },
  { key: 'cancelled', label: '已刪除', statuses: ['cancelled'] },
] as const;

export type ReminderTabKey = (typeof REMINDER_TABS)[number]['key'];

export function tabOf(value: string | undefined): (typeof REMINDER_TABS)[number] {
  return REMINDER_TABS.find((tab) => tab.key === value) ?? REMINDER_TABS[0];
}

/** Start of this month in Taiwan time, for counting this month's private messages. */
export function monthStart(now = new Date()) {
  return new Date(`${taipeiParts(now).dateKey.slice(0, 8)}01T00:00:00+08:00`);
}

export const REMINDER_MONTHLY_PUSH_CAP = (() => {
  const value = Number.parseInt(process.env.REMINDER_MONTHLY_PUSH_CAP ?? '', 10);
  // 160 = 80% of the free 輕用量 plan's 200 messages a month (PRD-008 Q1).
  return Number.isFinite(value) && value > 0 ? value : 160;
})();

export async function sentThisMonth(now = new Date()) {
  return prisma.reminderDelivery.count({ where: { status: 'sent', createdAt: { gte: monthStart(now) } } });
}

/**
 * After a leader teaches 阿麒 a member's LINE name (an alias such as 「春富光電-YI」), open reminders
 * that were assigned to that name before it matched anyone are pointed at the member, so the next
 * reminder reaches them privately. Returns how many reminders changed.
 */
export async function relinkReminderAssignees(memberId: string): Promise<number> {
  const member = await prisma.member.findUnique({ where: { id: memberId }, select: { id: true, displayName: true, aliases: true, isActive: true } });
  if (!member?.isActive) return 0;
  const names = new Set([member.displayName, ...member.aliases].map(normalizeName).filter(Boolean));

  const open = await prisma.reminder.findMany({ where: { status: { in: [...OPEN_STATUSES] } } });
  const identity = await prisma.memberIdentity.findFirst({ where: { provider: 'line', memberId }, select: { subject: true } });
  const lineUserId = identity?.subject ?? null;
  const reachable = lineUserId ? await isFriend(lineUserId).catch(() => null) : null;

  let changed = 0;
  for (const reminder of open) {
    const assignees = readAssignees(reminder.assignees);
    let touched = false;
    const next = assignees.map((person) => {
      if (person.matched || !names.has(normalizeName(person.name))) return person;
      touched = true;
      return { name: member.displayName, memberId: member.id, lineUserId, matched: true, reachable };
    });
    if (!touched) continue;
    const stillUnmatched = next.some((person) => !person.matched);
    await prisma.reminder.update({
      where: { id: reminder.id },
      data: {
        assignees: next as unknown as Prisma.InputJsonValue,
        assigneeMemberIds: [...new Set([...reminder.assigneeMemberIds, member.id])],
        needsReview: stillUnmatched ? reminder.needsReview : reminder.needsReview.filter((item) => item !== '有負責人沒對到夥伴'),
      },
    });
    changed += 1;
  }

  if (changed > 0) {
    await logOperation({
      actorRole: 'system',
      actorName: '阿麒',
      action: 'reminder_assignees_relinked',
      targetType: 'Member',
      targetId: member.id,
      metadata: { displayName: member.displayName, reminders: changed },
    });
  }
  return changed;
}
