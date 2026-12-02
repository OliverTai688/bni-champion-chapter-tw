import 'server-only';

import type { LineChat } from '@prisma/client';
import { stripMarkdown } from '@/lib/plain-text';
import { taipeiDateKey } from '@/lib/tbx/labels';
import { prisma } from '@/server/db/prisma';
import { findMemberByLine } from '@/server/auth/access';
import { memoryPromptText } from '@/server/a-qi/memory';
import { lineGroupTools } from '@/server/a-qi/studio-tools';
import { A_QI_AUTHOR, MAX_POST_LENGTH, STUDIO_TIMEOUT_MS, toTurns } from '@/server/a-qi/studio';
import { AI_NOT_CONFIGURED_TEXT, getAgentConfig } from '@/server/agent/config';
import { dynamicContext, studioSystemPrompt } from '@/server/agent/prompts';
import { runAgent } from '@/server/agent/run-agent';
import type { AgentToolContext } from '@/server/agent/tools';
import { getChatMemberName, pushMessage, replyMessage, text, type ChatKind } from '@/server/line/messaging';

/**
 * @阿麒 in a LINE group with AI on (aiChatEnabled: on when 阿麒 joins, leaders can turn it off). The conversation is kept as
 * AgentPost rows in thread `line:<chatId>`, so 阿麒 remembers what the group said to it.
 * Who is talking comes from LINE's userId and MemberIdentity, never from the message text.
 */

const HISTORY_POSTS = 20;
/** LINE reply tokens only work shortly after the event; after this, the answer is pushed instead. */
const REPLY_WINDOW_MS = 50_000;
const LINE_TEXT_LIMIT = 4900;

export function lineThreadKey(chatId: string) {
  return `line:${chatId}`;
}

function linkFor(origin: string, path: string) {
  return `${origin}${path}`;
}

/** Removes the @mention of 阿麒 so the model reads only the request. */
function withoutMention(value: string) {
  return value.replace(/@\S*阿麒\S*/g, '').trim();
}

function splitForLine(value: string) {
  const parts: string[] = [];
  let rest = value;
  while (rest.length > LINE_TEXT_LIMIT && parts.length < 4) {
    const cut = rest.lastIndexOf('\n', LINE_TEXT_LIMIT) > 1000 ? rest.lastIndexOf('\n', LINE_TEXT_LIMIT) : LINE_TEXT_LIMIT;
    parts.push(rest.slice(0, cut));
    rest = rest.slice(cut).trimStart();
  }
  parts.push(rest.slice(0, LINE_TEXT_LIMIT));
  return parts.filter(Boolean);
}

export async function answerGroupMention(input: {
  chat: LineChat;
  kind: ChatKind;
  lineUserId: string | null;
  text: string;
  replyToken?: string;
  origin: string;
}) {
  const started = Date.now();
  const { chat } = input;

  const send = async (body: string) => {
    const messages = splitForLine(body).map(text);
    if (input.replyToken && Date.now() - started < REPLY_WINDOW_MS) {
      try {
        await replyMessage(input.replyToken, messages);
        return;
      } catch (error) {
        console.error('[a-qi] group reply failed, pushing instead', error instanceof Error ? error.message : 'unknown');
      }
    }
    await pushMessage(chat.lineId, messages);
  };

  if (!getAgentConfig().configured) return send(AI_NOT_CONFIGURED_TEXT);

  const member = input.lineUserId ? await findMemberByLine(input.lineUserId) : null;
  const author =
    member?.displayName ??
    (input.lineUserId ? await getChatMemberName(input.kind, chat.lineId, input.lineUserId).catch(() => null) : null) ??
    '群組成員';
  const request = withoutMention(input.text) || '（只有 @阿麒，沒有內容）';

  const threadKey = lineThreadKey(chat.id);
  const post = await prisma.agentPost.create({
    data: {
      threadKey,
      author,
      authorRole: 'member',
      kind: 'instruction',
      body: request.slice(0, MAX_POST_LENGTH),
      replyToId: null,
      draftId: null,
      noteIds: [],
      runId: null,
    },
  });
  const history = (
    await prisma.agentPost.findMany({ where: { threadKey }, orderBy: { createdAt: 'desc' }, take: HISTORY_POSTS })
  ).reverse();

  const context: AgentToolContext = {
    leaderName: member?.displayName ?? null,
    chatId: chat.id,
    sourcePostId: member ? post.id : null,
    origin: input.origin,
    savedDraftIds: [],
  };
  const result = await runAgent({
    job: 'line_reply',
    trigger: 'leader',
    stableSystem: studioSystemPrompt(),
    dynamicSystem: dynamicContext([
      `今天是 ${taipeiDateKey()}（台灣時間）。`,
      `這是 LINE 群組「${chat.name ?? '未命名群組'}」，有人 @阿麒。你的回覆會發到群組，群組裡所有人都看得到。`,
      '回覆要像 LINE 訊息：短、分段清楚、純文字。不要寫出請假原因、電話、email 或私人備註。',
      member
        ? `發問的是分會會員 ${member.displayName}（已綁定）。他直接要你記住的長期慣例或群組用途，可以用 propose_memory 記下。`
        : '發問的人沒有綁定會員身分，不能幫他記住事情。',
      '存了座位表草稿時，系統會自動在你的回覆後面附上草稿連結，你不用自己寫網址。',
      await memoryPromptText(),
    ]),
    prompt: toTurns(history),
    tools: lineGroupTools(Boolean(member)),
    context,
    maxRounds: 10,
    maxTokens: 16_000,
    effort: 'medium',
    timeoutMs: STUDIO_TIMEOUT_MS,
  });

  const draftId = context.savedDraftIds?.at(-1) ?? null;
  let body =
    result.status === 'ok'
      ? stripMarkdown(result.text) || '（阿麒沒有回覆內容）'
      : result.status === 'not_configured'
        ? AI_NOT_CONFIGURED_TEXT
        : result.status === 'skipped_budget'
          ? '今天的 AI 用量已經到上限，明天再找我。'
          : result.error;
  if (draftId) body = `${body}\n\n看草稿、採用（幹部）：${linkFor(input.origin, `/console/a-qi/drafts/${draftId}`)}`;

  await prisma.agentPost.create({
    data: {
      threadKey,
      author: A_QI_AUTHOR,
      authorRole: 'a_qi',
      kind: result.status === 'ok' ? 'reply' : 'error',
      body: body.slice(0, 8000),
      replyToId: post.id,
      draftId,
      noteIds: [],
      runId: 'runId' in result ? result.runId : null,
    },
  });
  await send(body);
}
