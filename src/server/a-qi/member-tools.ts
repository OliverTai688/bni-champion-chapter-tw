import 'server-only';

import { STATUS_LABEL, eventTypeLabel, formatEventDate, taipeiDateKey, type ParticipationStatusKey } from '@/lib/tbx/labels';
import { prisma } from '@/server/db/prisma';
import { getMemberSeat } from '@/server/tbx/check-in-service';
import { getEventByKey, listUpcomingEvents, upcomingThursdays } from '@/server/tbx/events';
import { DIRECT_SCORECARD_TOOLS } from '@/server/a-qi/scorecard-tools';
import { siteLinksTool } from '@/server/a-qi/site-links';
import { CHAIN_BUSINESS_TOOLS } from '@/server/a-qi/chain-knowledge-tools';
import { currentTimeTool, objectSchema, type AgentTool, type AgentToolContext } from '@/server/agent/tools';

/**
 * The `member_self` tool set for 我的 AI (/me/ai). Every tool works on the signed-in member only
 * (context.memberId, from the site session); none takes a name. Leave and substitute requests are only
 * proposed here: the tool saves a confirmation card (AgentNote `member_intent`) and the member's own click
 * on the page registers it (src/app/(member)/me/ai/actions.ts).
 */

export const MEMBER_INTENT_KIND = 'member_intent';
const CHOICES = ['absent', 'substitute', 'present'] as const;
type Choice = (typeof CHOICES)[number];

export const CHOICE_LABEL: Record<Choice, string> = { absent: '請假', substitute: '找代理', present: '會出席' };

function asObject(input: unknown): Record<string, unknown> {
  return input && typeof input === 'object' && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
}

function str(input: unknown, key: string, max = 60) {
  const value = asObject(input)[key];
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function memberOf(context: AgentToolContext) {
  if (!context.memberId) throw new Error('找不到你的會員身分，請重新登入。');
  return { id: context.memberId, name: context.memberName ?? '' };
}

/** Upcoming meetings, plus Thursdays no leader has created yet (the leave form offers the same). */
async function upcomingOptions() {
  const events = await listUpcomingEvents(8);
  const known = new Set(events.map((event) => event.weekId));
  const thursdays = upcomingThursdays(5).filter((date) => !known.has(date));
  return { events, thursdays };
}

const listMyEventsTool: AgentTool = {
  name: 'list_my_events',
  description: '列出接下來的活動（例會）和他自己在每一場的出席登記：會出席、請假、代理（代理人是誰）。也列出還沒建立、但可以先請假的週四。',
  inputSchema: objectSchema(),
  async run(_input, context) {
    const me = memberOf(context);
    const { events, thursdays } = await upcomingOptions();
    const rows = await prisma.participation.findMany({
      where: { memberId: me.id, sessionId: { in: events.map((event) => event.id) } },
      select: { sessionId: true, status: true, substituteName: true },
    });
    const mine = new Map(rows.map((row) => [row.sessionId, row]));
    return JSON.stringify({
      today: taipeiDateKey(),
      events: events.map((event) => {
        const row = mine.get(event.id);
        const status = (row?.status ?? 'expected') as ParticipationStatusKey;
        return {
          eventKey: event.weekId,
          date: formatEventDate(event.date),
          title: event.title,
          type: eventTypeLabel(event.eventType),
          startsAt: event.startsAt,
          myStatus: status === 'expected' ? '會出席（還沒登記請假）' : (STATUS_LABEL[status] ?? status),
          substitute: row?.status === 'substitute' ? row.substituteName : null,
        };
      }),
      thursdaysNotCreated: thursdays.map((date) => ({ eventKey: date, date: formatEventDate(new Date(`${date}T00:00:00.000Z`)) })),
    });
  },
};

const getMySeatTool: AgentTool = {
  name: 'get_my_seat',
  description: '查他自己在最近一場已公開例會的座位。',
  inputSchema: objectSchema(),
  async run(_input, context) {
    const me = memberOf(context);
    const seat = await getMemberSeat(me.id);
    if (!seat) return JSON.stringify({ seat: null, note: '目前沒有已公開的座位表。' });
    return JSON.stringify({
      date: formatEventDate(seat.date),
      isToday: seat.isToday,
      seat: seat.seatLabel,
      note: seat.seatLabel ? '照 seat 回答。' : '這場座位表上沒有他的位子，可能還沒排好或他已請假。',
      page: '/me',
    });
  },
};

const proposeAttendanceTool: AgentTool = {
  name: 'propose_attendance',
  description:
    '他說某場活動要請假、找代理或改回會出席時用。不會直接登記：會做成一張確認卡，他在頁面上按「確認送出」才會登記。eventKey 從 list_my_events 取得（events 的 eventKey 或 thursdaysNotCreated 的日期）。找代理一定要有代理人姓名，沒說就先問。',
  inputSchema: objectSchema({
    eventKey: { type: 'string', description: '活動的 eventKey，例如 2026-12-10' },
    choice: { type: 'string', enum: [...CHOICES], description: 'absent 請假、substitute 找代理、present 改回會出席' },
    substituteName: { type: 'string', description: '代理人姓名；不是找代理就給空字串' },
  }),
  async run(input, context) {
    const me = memberOf(context);
    const eventKey = str(input, 'eventKey', 80);
    const choice = str(input, 'choice', 20) as Choice;
    const substituteName = str(input, 'substituteName', 40);
    if (!CHOICES.includes(choice)) throw new Error('choice 要是 absent、substitute 或 present。');
    if (choice === 'substitute' && !substituteName) throw new Error('找代理要有代理人姓名，請先問他。');

    const { events, thursdays } = await upcomingOptions();
    const event = events.find((item) => item.weekId === eventKey) ?? null;
    if (!event && !thursdays.includes(eventKey)) {
      const known = eventKey ? await getEventByKey(eventKey) : null;
      throw new Error(known ? '這場活動已經過了或結束，不能再登記。' : '找不到這場活動，先用 list_my_events 查 eventKey。');
    }
    const title = event?.title ?? '每週例會';
    const date = formatEventDate(event?.date ?? new Date(`${eventKey}T00:00:00.000Z`));
    const label = choice === 'substitute' ? `找代理（${substituteName}）` : CHOICE_LABEL[choice];

    // One open card per member and event: a newer request replaces the older one.
    await prisma.agentNote.updateMany({
      where: { kind: MEMBER_INTENT_KIND, memberId: me.id, eventKey, status: 'pending' },
      data: { status: 'dismissed', reviewedBy: '阿麒（被新的要求取代）', reviewedAt: new Date() },
    });
    const note = await prisma.agentNote.create({
      data: {
        kind: MEMBER_INTENT_KIND,
        eventKey,
        sessionId: event?.id ?? null,
        chatId: null,
        memberId: me.id,
        subjectKey: `intent:${eventKey}:${me.id}`,
        summary: `${date} ${title}：${label}`,
        data: { choice, substituteName: choice === 'substitute' ? substituteName : null, title, date },
        confidence: 'high',
        status: 'pending',
        authorName: me.name || null,
        authorMemberId: me.id,
        sourceMessageIds: [],
        history: [],
        reviewedBy: null,
        reviewedAt: null,
      },
    });
    context.proposedNoteIds?.push(note.id);
    return JSON.stringify({
      proposed: true,
      card: note.summary,
      note: '確認卡已經放在你的回覆下面。還沒登記：要他按「確認送出」才會登記，回覆裡用一句話說明這點，不要說已經登記好了。',
    });
  },
};

/**
 * The member's own card (owner, 2026-12-05): in a private chat or 我的 AI, 阿麒 may know who it is talking to.
 * Own data only, from the session or MemberIdentity. Phone, e-mail and leaders' notes stay out, and so does
 * the partner knowledge profile (leaders only). Never offered in a group: there only the industry is
 * background (line-chat.ts).
 */
export const myMemberCardTool: AgentTool = {
  name: 'get_my_member_card',
  description:
    '讀正在跟你說話的這位夥伴自己的會員資料：姓名、行業、公司、自我介紹、目標客戶、行政分組、現在的分會職位、入會日期、導師、他帶的新夥伴。他問「你認識我嗎」「我是做什麼的」「我的職位」時用。只能讀他自己的。',
  inputSchema: objectSchema(),
  async run(_input, context) {
    const me = memberOf(context);
    const now = new Date();
    const member = await prisma.member.findUnique({
      where: { id: me.id },
      select: { displayName: true, industry: true, company: true, intro: true, targetCustomers: true, adminGroup: true, joinedAt: true, mentorId: true },
    });
    if (!member) throw new Error('找不到你的會員資料。');
    const [terms, mentor, mentees] = await Promise.all([
      prisma.roleTerm.findMany({
        where: { memberId: me.id, startsAt: { lte: now }, OR: [{ endsAt: null }, { endsAt: { isSet: false } }, { endsAt: { gte: now } }] },
        select: { role: true },
      }),
      member.mentorId ? prisma.member.findUnique({ where: { id: member.mentorId }, select: { displayName: true } }) : null,
      prisma.member.findMany({ where: { mentorId: me.id, isActive: true }, select: { displayName: true } }),
    ]);
    return JSON.stringify({
      name: member.displayName,
      industry: member.industry,
      company: member.company,
      intro: member.intro,
      targetCustomers: member.targetCustomers,
      adminGroup: member.adminGroup,
      roles: [...new Set(terms.map((term) => term.role))],
      joinedAt: member.joinedAt ? taipeiDateKey(member.joinedAt) : null,
      mentor: mentor?.displayName ?? null,
      mentees: mentees.map((row) => row.displayName),
      page: '/me/profile',
      hint: '這是他自己的資料，可以自然地跟他聊。資料不對或是空的，請他到「我的會員資料」頁更新（用 get_site_links 取連結）。',
    });
  },
};

export const MEMBER_SELF_TOOLS: AgentTool[] = [currentTimeTool, siteLinksTool, myMemberCardTool, ...CHAIN_BUSINESS_TOOLS, listMyEventsTool, getMySeatTool, proposeAttendanceTool, ...DIRECT_SCORECARD_TOOLS];
