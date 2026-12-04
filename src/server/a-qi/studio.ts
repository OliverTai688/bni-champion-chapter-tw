import 'server-only';

import type { AgentPost } from '@prisma/client';
import { stripMarkdown } from '@/lib/plain-text';
import { taipeiDateKey } from '@/lib/tbx/labels';
import { prisma } from '@/server/db/prisma';
import { memoryPromptText } from '@/server/a-qi/memory';
import { VERIFY_PAST_WORK, withActionRecords, withoutActionRecords } from '@/server/a-qi/past-actions';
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

export async function listThreadPosts(threadKey: string, take = PAGE_POSTS) {
  const posts = await prisma.agentPost.findMany({ where: { threadKey }, orderBy: { createdAt: 'desc' }, take });
  return posts.reverse();
}

/** Leader posts become user turns, 阿麒's replies assistant turns. The history must start with a leader post. */
export function toTurns(posts: AgentPost[]): AgentTurn[] {
  const turns: AgentTurn[] = [];
  for (const post of posts) {
    const body = post.body.slice(0, MAX_POST_LENGTH);
    if (post.authorRole === 'leader' || post.authorRole === 'member') {
      turns.push({ role: 'user', text: `【${post.authorRole === 'leader' ? '幹部' : '群組成員'} ${post.author}】${body}` });
    }
    else if (post.kind !== 'error' && turns.length > 0) turns.push({ role: 'assistant', text: body, toolCalls: [], raw: [{ type: 'text', text: body }] });
  }
  return turns;
}

/**
 * Runs 阿麒 on a leader's post and saves the answer as a post in the same thread.
 * Runs inside the leader's request (not after the response) so the Vercel OIDC token used for
 * Claude sign-in comes from a live request.
 */
export async function replyToLeaderPost(postId: string, leaderName: string) {
  const post = await prisma.agentPost.findUnique({ where: { id: postId } });
  if (!post || post.authorRole !== 'leader') return null;

  const history = await prisma.agentPost.findMany({
    where: { threadKey: post.threadKey, createdAt: { lte: post.createdAt } },
    orderBy: { createdAt: 'desc' },
    take: HISTORY_POSTS,
  });
  const turns = toTurns(await withActionRecords(history.reverse()));
  const eventKey = eventKeyOfThread(post.threadKey);
  const context: AgentToolContext = { leaderName, sourcePostId: post.id, eventKey, savedDraftIds: [] };

  const result = await runAgent({
    job: 'studio_reply',
    trigger: 'leader',
    stableSystem: studioSystemPrompt(),
    dynamicSystem: dynamicContext([
      `今天是 ${taipeiDateKey()}（台灣時間）。`,
      eventKey ? `這是 ${eventKey} 例會的對話串，eventKey 是 ${eventKey}。` : '這是交流區的主對話串。',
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
