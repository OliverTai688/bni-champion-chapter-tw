import 'server-only';

import { cache } from 'react';
import type { LineChat, Reminder } from '@prisma/client';
import { getLineIdentity, hasActiveLeadershipTerm } from '@/server/auth/access';
import { prisma } from '@/server/db/prisma';
import { isInChat } from '@/server/line/messaging';
import { getViewer } from '@/server/tbx/viewer';
import type { ReminderActor } from '@/server/reminders/service';

/**
 * Who may see which reminders (PRD-008 R5, ARC-011 §7):
 * - leaders: every group;
 * - a group's page: people LINE says are in that group right now;
 * - /me/reminders: a member's own (assigned or created).
 */

const MEMBERSHIP_TTL_MS = 10 * 60 * 1000;
const membership = new Map<string, { inChat: boolean; at: number }>();

async function inChatCached(chat: Pick<LineChat, 'id' | 'kind' | 'lineId'>, lineUserId: string) {
  const key = `${chat.id}:${lineUserId}`;
  const hit = membership.get(key);
  if (hit && Date.now() - hit.at < MEMBERSHIP_TTL_MS) return hit.inChat;
  const inChat = await isInChat(chat.kind === 'room' ? 'room' : 'group', chat.lineId, lineUserId).catch(() => false);
  membership.set(key, { inChat, at: Date.now() });
  return inChat;
}

export interface ReminderViewer {
  leader: boolean;
  lineUserId: string | null;
  member: { id: string; displayName: string } | null;
  actor: ReminderActor | null;
}

export const getReminderViewer = cache(async (): Promise<ReminderViewer> => {
  const [viewer, line] = await Promise.all([getViewer(), getLineIdentity()]);
  const lineUserId = line?.subject ?? null;
  const member = viewer.member ? { id: viewer.member.id, displayName: viewer.member.displayName } : null;
  const leader = viewer.leader || (member ? await hasActiveLeadershipTerm(member.id) : false);
  const name = member?.displayName ?? viewer.leaderName ?? line?.name ?? null;
  return {
    leader,
    lineUserId,
    member,
    actor: name ? { name, memberId: member?.id ?? null, lineUserId, leader } : null,
  };
});

const GROUP_KINDS = ['group', 'room'];

export async function canSeeGroup(chat: Pick<LineChat, 'id' | 'kind' | 'lineId' | 'leftAt'>, viewer: ReminderViewer) {
  if (!GROUP_KINDS.includes(chat.kind)) return false;
  if (viewer.leader) return true;
  if (!viewer.lineUserId || chat.leftAt) return false;
  return inChatCached(chat, viewer.lineUserId);
}

/** Groups the viewer may open: all for leaders, otherwise the ones LINE says they are in. */
export async function visibleGroups(viewer: ReminderViewer) {
  const chats = await prisma.lineChat.findMany({
    where: { kind: { in: GROUP_KINDS }, OR: [{ leftAt: null }, { leftAt: { isSet: false } }] },
    orderBy: { joinedAt: 'asc' },
  });
  if (viewer.leader) return chats;
  if (!viewer.lineUserId) return [];
  const checks = await Promise.all(chats.map(async (chat) => ((await canSeeGroup(chat, viewer)) ? chat : null)));
  return checks.filter((chat): chat is LineChat => Boolean(chat));
}

/** A single reminder: its group's members, its creator and assignees, and leaders. */
export async function canSeeReminder(reminder: Reminder, viewer: ReminderViewer) {
  if (viewer.leader) return true;
  if (viewer.member && (reminder.createdByMemberId === viewer.member.id || reminder.assigneeMemberIds.includes(viewer.member.id))) return true;
  const chat = await prisma.lineChat.findUnique({ where: { id: reminder.chatId } });
  return chat ? canSeeGroup(chat, viewer) : false;
}
