import 'server-only';

import type { AgentNote, AgentPost } from '@prisma/client';
import { stripMarkdown } from '@/lib/plain-text';
import { taipeiDateKey } from '@/lib/tbx/labels';
import { prisma } from '@/server/db/prisma';
import { hasActiveLeadershipTerm } from '@/server/auth/access';
import { MEMBER_INTENT_KIND, MEMBER_SELF_TOOLS } from '@/server/a-qi/member-tools';
import { VERIFY_PAST_WORK, withActionRecords, withoutActionRecords } from '@/server/a-qi/past-actions';
import { A_QI_AUTHOR, MAX_POST_LENGTH, STUDIO_TIMEOUT_MS, toTurns } from '@/server/a-qi/studio';
import { AI_NOT_CONFIGURED_TEXT } from '@/server/agent/config';
import { dynamicContext, studioSystemPrompt } from '@/server/agent/prompts';
import { runAgent } from '@/server/agent/run-agent';
import type { AgentToolContext } from '@/server/agent/tools';

/**
 * 我的 AI (/me/ai): a member talks to 阿麒 on the website about their own things only (ARC-009 §7.1.2).
 * The thread `member:<memberId>` is read by that member's page and nowhere else. The member comes from
 * the site session; the tools never take a name.
 */

const HISTORY_POSTS = 20;
const PAGE_POSTS = 40;
export const MAX_MEMBER_MESSAGE = 1000;

export function memberThreadKey(memberId: string) {
  return `member:${memberId}`;
}

export const MEMBER_CONTEXT = [
  '這裡是分會網站的「我的 AI」，你在和這位夥伴一對一說話，只有他自己看得到。',
  '你能幫他做的事：查接下來的活動和他自己的出席登記（list_my_events）、請假或找代理（propose_attendance，只會做成確認卡，他按「確認送出」才登記）、查他自己的座位（get_my_seat）、查他自己的燈號（get_my_scorecard）、讀他自己的會員資料（get_my_member_card，他問「你認識我嗎」「我是做什麼的」時用）、給網站頁面連結（get_site_links）。',
  '只談他自己的資料：別人的出席、座位、燈號都不查也不說，被問到就說這裡只能看自己的。',
  '請假或代理前先用 list_my_events 確認是哪一場；他說「下週」「這週四」時換算成日期再確認。找代理沒說代理人姓名就先問。',
  '服務範圍裡的一般問題（簡報、一對一、商業知識）照常回答；範圍外的照「服務範圍」的方式回。',
  '回覆簡短、純文字。',
].join('\n');

export interface MemberThreadPost {
  post: AgentPost;
  cards: AgentNote[];
}

/** The member's own thread, oldest first, with the confirmation cards each answer proposed. */
export async function listMemberThread(memberId: string): Promise<MemberThreadPost[]> {
  const posts = (
    await prisma.agentPost.findMany({ where: { threadKey: memberThreadKey(memberId) }, orderBy: { createdAt: 'desc' }, take: PAGE_POSTS })
  ).reverse();
  const noteIds = posts.flatMap((post) => post.noteIds);
  const notes = noteIds.length
    ? await prisma.agentNote.findMany({ where: { id: { in: noteIds }, kind: MEMBER_INTENT_KIND, memberId } })
    : [];
  return posts.map((post) => ({ post, cards: notes.filter((note) => post.noteIds.includes(note.id)) }));
}

/** Saves the member's message, runs 阿麒 on it inside the request, and saves the answer. */
export async function answerMemberOnSite(input: { memberId: string; memberName: string; text: string; siteOrigin?: string | null }) {
  const threadKey = memberThreadKey(input.memberId);
  const post = await prisma.agentPost.create({
    data: {
      threadKey,
      author: input.memberName,
      authorRole: 'member',
      kind: 'instruction',
      body: input.text.slice(0, MAX_POST_LENGTH),
      replyToId: null,
      draftId: null,
      noteIds: [],
      runId: null,
    },
  });
  const history = (await prisma.agentPost.findMany({ where: { threadKey }, orderBy: { createdAt: 'desc' }, take: HISTORY_POSTS })).reverse();
  const isLeader = await hasActiveLeadershipTerm(input.memberId);
  const context: AgentToolContext = {
    memberId: input.memberId,
    memberName: input.memberName,
    memberIsLeader: isLeader,
    authorName: input.memberName,
    threadPostId: post.id,
    origin: null,
    siteOrigin: input.siteOrigin ?? null,
    proposedNoteIds: [],
  };

  const result = await runAgent({
    job: 'member_reply',
    trigger: 'leader',
    // Like LINE: partners spend the chat share, leaders' own requests the admin share (ARC-009 §8.1).
    pool: isLeader ? 'admin' : 'chat',
    stableSystem: studioSystemPrompt(),
    dynamicSystem: dynamicContext([
      `今天是 ${taipeiDateKey()}（台灣時間）。`,
      `和你說話的是分會會員 ${input.memberName}（已登入網站）。`,
      MEMBER_CONTEXT,
      VERIFY_PAST_WORK,
    ]),
    prompt: toTurns(await withActionRecords(history)),
    tools: MEMBER_SELF_TOOLS,
    context,
    maxRounds: 6,
    maxTokens: 8000,
    effort: 'medium',
    timeoutMs: STUDIO_TIMEOUT_MS,
  });

  const body =
    result.status === 'ok'
      ? withoutActionRecords(stripMarkdown(result.text)) || '（阿麒沒有回覆內容）'
      : result.status === 'not_configured'
        ? AI_NOT_CONFIGURED_TEXT
        : result.status === 'skipped_budget'
          ? result.message
          : result.error;

  return prisma.agentPost.create({
    data: {
      threadKey,
      author: A_QI_AUTHOR,
      authorRole: 'a_qi',
      kind: result.status === 'ok' ? 'reply' : 'error',
      body: body.slice(0, 8000),
      replyToId: post.id,
      draftId: null,
      noteIds: context.proposedNoteIds ?? [],
      runId: 'runId' in result ? result.runId : null,
    },
  });
}
