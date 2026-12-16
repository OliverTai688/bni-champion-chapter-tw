import 'server-only';

import type { AgentPost } from '@prisma/client';
import { stripMarkdown } from '@/lib/plain-text';
import { formatDateTime, taipeiDateKey } from '@/lib/tbx/labels';
import { prisma } from '@/server/db/prisma';
import { memoryPromptText } from '@/server/a-qi/memory';
import { VERIFY_PAST_WORK, withActionRecords, withoutActionRecords } from '@/server/a-qi/past-actions';
import { PROFILE_TOOL_NAMES } from '@/server/a-qi/partner-tools';
import { STUDIO_TOOLS } from '@/server/a-qi/studio-tools';
import { AI_NOT_CONFIGURED_TEXT } from '@/server/agent/config';
import { dynamicContext, studioSystemPrompt } from '@/server/agent/prompts';
import type { AgentTurn } from '@/server/agent/provider';
import { runAgent } from '@/server/agent/run-agent';
import type { AgentToolContext } from '@/server/agent/tools';

/** 交流區 (PRD-005 R4, ARC-009 §5.3). One shared thread per key; every leader sees the same posts. */

export const MAIN_THREAD = 'main';
export const A_QI_AUTHOR = '阿麒';
export const MAX_POST_LENGTH = 4000;
const HISTORY_POSTS = 30;
const PAGE_POSTS = 50;

/** Leaves room under the 300 s function limit for saving the reply. */
export const STUDIO_TIMEOUT_MS = 250_000;

export function isThreadKey(value: string) {
  return value === MAIN_THREAD || /^event:\d{4}-\d{2}-\d{2}$/.test(value);
}

export function eventThreadKey(eventKey: string) {
  return `event:${eventKey}`;
}

export function eventKeyOfThread(threadKey: string) {
  return threadKey.startsWith('event:') ? threadKey.slice('event:'.length) : null;
}

/** Shown instead of an answer that read partner knowledge, to viewers without getProfileAccess(). */
export const PROFILE_HIDDEN_TEXT = '（這則回覆用到夥伴知識檔，只有在任的領導團隊看得到。）';

/**
 * 阿麒 answers whose run read partner knowledge (ARC-010 §4). The thread is shared by everyone who passes
 * getLeaderAccess(), which is looser than the profile gate, so these answers are masked for the others
 * and left out of the history 阿麒 reads when one of them posts.
 */
async function profileAnswerIds(posts: AgentPost[]) {
  const runIds = [...new Set(posts.filter((post) => post.authorRole === 'a_qi' && post.runId).map((post) => post.runId as string))];
  if (runIds.length === 0) return new Set<string>();
  const runs = await prisma.agentRun.findMany({
    where: { id: { in: runIds }, toolNames: { hasSome: [...PROFILE_TOOL_NAMES] } },
    select: { id: true },
  });
  const restricted = new Set(runs.map((run) => run.id));
  return new Set(posts.filter((post) => post.runId && restricted.has(post.runId)).map((post) => post.id));
}

export async function listThreadPosts(threadKey: string, options: { profileAccess: boolean }, take = PAGE_POSTS) {
  const posts = (await prisma.agentPost.findMany({ where: { threadKey }, orderBy: { createdAt: 'desc' }, take })).reverse();
  if (options.profileAccess) return posts;
  const hidden = await profileAnswerIds(posts);
  return posts.map((post) => (hidden.has(post.id) ? { ...post, body: PROFILE_HIDDEN_TEXT } : post));
}

const RECORD_START = '〔系統紀錄：';

/**
 * Leader posts become user turns, 阿麒's replies assistant turns. The history must start with a leader post.
 * Every turn carries when it was written (Taiwan time, 2026-12-16): without it a reply from a week ago read
 * like the last message, and 阿麒 apologised for it and repeated its week-old status as today's.
 */
export function toTurns(posts: AgentPost[]): AgentTurn[] {
  const turns: AgentTurn[] = [];
  for (const post of posts) {
    const body = post.body.slice(0, MAX_POST_LENGTH);
    const when = formatDateTime(post.createdAt);
    if (post.authorRole === 'leader' || post.authorRole === 'member') {
      turns.push({ role: 'user', text: `【${post.authorRole === 'leader' ? '幹部' : '群組成員'} ${post.author}・${when}】${body}` });
    }
    else if (post.kind !== 'error' && turns.length > 0) {
      // In the 〔系統紀錄〕 marker, which withoutActionRecords strips if the model copies it into an answer.
      const text = body.startsWith(RECORD_START)
        ? `${RECORD_START}${when} 的回覆，${body.slice(RECORD_START.length)}`
        : `${RECORD_START}${when} 的回覆〕\n${body}`;
      turns.push({ role: 'assistant', text, toolCalls: [], raw: [{ type: 'text', text }] });
    }
  }
  return turns;
}

/**
 * Runs 阿麒 on a leader's post and saves the answer as a post in the same thread.
 * Runs inside the leader's request (not after the response) so the Vercel OIDC token used for
 * Claude sign-in comes from a live request.
 */
export async function replyToLeaderPost(postId: string, leaderName: string, options: { profileAccess: boolean; siteOrigin?: string | null }) {
  const post = await prisma.agentPost.findUnique({ where: { id: postId } });
  if (!post || post.authorRole !== 'leader') return null;

  const history = await prisma.agentPost.findMany({
    where: { threadKey: post.threadKey, createdAt: { lte: post.createdAt } },
    orderBy: { createdAt: 'desc' },
    take: HISTORY_POSTS,
  });
  const ordered = history.reverse();
  const hidden = options.profileAccess ? new Set<string>() : await profileAnswerIds(ordered);
  const turns = toTurns(await withActionRecords(ordered.filter((item) => !hidden.has(item.id))));
  const eventKey = eventKeyOfThread(post.threadKey);
  const context: AgentToolContext = { leaderName, sourcePostId: post.id, eventKey, savedDraftIds: [], profileAccess: options.profileAccess, siteOrigin: options.siteOrigin ?? null };

  const result = await runAgent({
    job: 'studio_reply',
    trigger: 'leader',
    stableSystem: studioSystemPrompt(),
    dynamicSystem: dynamicContext([
      `今天是 ${taipeiDateKey()}（台灣時間）。`,
      eventKey ? `這是 ${eventKey} 例會的對話串，eventKey 是 ${eventKey}。` : '這是交流區的主對話串。',
      options.profileAccess
        ? `發問的 ${leaderName} 是在任的領導團隊，可以讀夥伴知識檔。`
        : `發問的 ${leaderName} 沒有夥伴知識檔的權限：被問到夥伴知識檔或一對一配對時，說明只開放給在任的領導團隊（含品牌成長），不要用名冊或印象猜。`,
      VERIFY_PAST_WORK,
      await memoryPromptText(),
    ]),
    prompt: turns,
    tools: STUDIO_TOOLS,
    context,
    // Drafting a seat map takes several tool calls and a long tool input.
    maxRounds: 10,
    maxTokens: 16_000,
    effort: 'medium',
    timeoutMs: STUDIO_TIMEOUT_MS,
  });

  const reply =
    result.status === 'ok'
      ? { kind: 'reply', body: withoutActionRecords(stripMarkdown(result.text)) || '（阿麒沒有回覆內容）', runId: result.runId }
      : result.status === 'not_configured'
        ? { kind: 'error', body: AI_NOT_CONFIGURED_TEXT, runId: null }
        : result.status === 'skipped_budget'
          ? { kind: 'error', body: result.message, runId: result.runId }
          : { kind: 'error', body: result.error, runId: result.runId };

  return prisma.agentPost.create({
    data: {
      threadKey: post.threadKey,
      author: A_QI_AUTHOR,
      authorRole: 'a_qi',
      kind: reply.kind,
      body: reply.body.slice(0, 8000),
      replyToId: post.id,
      draftId: context.savedDraftIds?.at(-1) ?? null,
      noteIds: [],
      runId: reply.runId,
    },
  });
}

/** A post 阿麒 writes on its own (reports, notices). */
export function postAsAQi(threadKey: string, kind: string, body: string, links: { draftId?: string | null; runId?: string | null } = {}) {
  return prisma.agentPost.create({
    data: {
      threadKey,
      author: A_QI_AUTHOR,
      authorRole: 'a_qi',
      kind,
      body,
      replyToId: null,
      draftId: links.draftId ?? null,
      noteIds: [],
      runId: links.runId ?? null,
    },
  });
}
