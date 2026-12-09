import 'server-only';

import { parseDutyPost, parseHeroPost, type DutyRole } from '@/lib/a-qi/meeting-roles';
import { matchMemberName, type RosterMember } from '@/lib/a-qi/member-names';
import { prisma } from '@/server/db/prisma';

/**
 * A meeting's 值日生／音控／攝影 and 英雄榜 as posted in the recorded groups (資訊組 posts them the day
 * before; 英雄榜 also goes to 公開討論區). Read for get_seating_context so 阿麒 seats them without being
 * told. Only names and roles leave this module: the seat map shows them anyway.
 */

export interface PostedName {
  /** As written in the post, e.g. "Johnson🌾" or "家均". */
  written: string;
  /** The member's full name, or null when no single member matches. */
  member: string | null;
}

export interface MeetingRoles {
  duties: { roles: Partial<Record<DutyRole, PostedName[]>>; sources: Array<{ group: string; at: string }> } | null;
  heroes: { names: PostedName[]; group: string; at: string } | null;
}

const LOOK_BACK_DAYS = 28;
const POST_LIMIT = 200;
const ROLES: DutyRole[] = ['duty', 'sound', 'photo'];

/** Letters and digits only, so "Johnson🌾" and "! chris 吳振綱" compare by their name. */
function bare(value: string) {
  return value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

async function lineNames(): Promise<Map<string, string>> {
  // LINE display names of bound members, and of senders the webhook matched to a member.
  const [identities, senders] = await Promise.all([
    prisma.memberIdentity.findMany({ where: { provider: 'line' }, select: { displayName: true, memberId: true } }),
    prisma.lineMessage.groupBy({ by: ['senderName', 'memberId'], where: { memberId: { not: null }, senderName: { not: null } } }),
  ]);
  const byName = new Map<string, string>();
  for (const row of [...identities.map((item) => ({ name: item.displayName, memberId: item.memberId })), ...senders.map((item) => ({ name: item.senderName, memberId: item.memberId }))]) {
    const key = row.name ? bare(row.name) : '';
    if (key && row.memberId) byName.set(key, row.memberId);
  }
  return byName;
}

export async function meetingRolesFor(eventKey: string): Promise<MeetingRoles> {
  const until = new Date(`${eventKey}T12:00:00+08:00`);
  const since = new Date(until.getTime() - LOOK_BACK_DAYS * 86_400_000);
  const chats = await prisma.lineChat.findMany({
    where: { kind: { in: ['group', 'room'] }, archiveEnabled: true },
    select: { id: true, name: true },
  });
  const chatName = new Map(chats.map((chat) => [chat.id, chat.name ?? '未命名群組']));
  const posts = await prisma.lineMessage.findMany({
    where: {
      chatId: { in: [...chatName.keys()] },
      sentAt: { gte: since, lte: until },
      OR: [{ deletedAt: null }, { deletedAt: { isSet: false } }],
      AND: [{ OR: ['英雄榜', '值日', '音控', '聲控', '攝影'].map((word) => ({ text: { contains: word } })) }],
    },
    orderBy: { sentAt: 'desc' },
    take: POST_LIMIT,
    select: { chatId: true, text: true, sentAt: true },
  });

  // Newest first: each role, and the 英雄榜, comes from the latest post that has it (a correction wins).
  const written: Partial<Record<DutyRole, string[]>> = {};
  const sources: Array<{ group: string; at: string }> = [];
  let heroes: { names: string[]; group: string; at: string } | null = null;
  for (const post of posts) {
    const text = post.text ?? '';
    const group = chatName.get(post.chatId) ?? '未命名群組';
    const at = post.sentAt.toISOString();
    const duty = parseDutyPost(text, eventKey);
    if (duty) {
      let used = false;
      for (const role of ROLES) {
        if (written[role] || !duty[role]) continue;
        written[role] = duty[role];
        used = true;
      }
      if (used) sources.push({ group, at });
    }
    if (!heroes) {
      const names = parseHeroPost(text, eventKey);
      if (names) heroes = { names, group, at };
    }
    if (heroes && ROLES.every((role) => written[role])) break;
  }

  if (!heroes && sources.length === 0) return { duties: null, heroes: null };

  const [roster, byLineName] = await Promise.all([
    prisma.member.findMany({ where: { isActive: true, category: 'member' }, select: { id: true, displayName: true, aliases: true } }),
    lineNames(),
  ]);
  const nameById = new Map(roster.map((member) => [member.id, member.displayName]));
  const resolve = (text: string): PostedName => {
    const member = matchMemberName(text, roster as RosterMember[]) ?? matchMemberName(text.replace(/[^\p{L}\p{N}\s]/gu, '').trim(), roster as RosterMember[]);
    if (member) return { written: text, member: member.displayName };
    const bound = byLineName.get(bare(text));
    return { written: text, member: bound ? nameById.get(bound) ?? null : null };
  };

  const roles: Partial<Record<DutyRole, PostedName[]>> = {};
  for (const role of ROLES) if (written[role]) roles[role] = written[role].map(resolve);
  return {
    duties: sources.length > 0 ? { roles, sources } : null,
    heroes: heroes ? { names: heroes.names.map(resolve), group: heroes.group, at: heroes.at } : null,
  };
}
