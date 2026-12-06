import 'server-only';

import type { LineChat } from '@prisma/client';
import { looksLikeTalentChain } from '@/lib/a-qi/talent-chain';
import { stripMarkdown } from '@/lib/plain-text';
import { taipeiDateKey } from '@/lib/tbx/labels';
import { prisma } from '@/server/db/prisma';
import { findMemberByLine, hasActiveLeadershipTerm } from '@/server/auth/access';
import { memoryPromptText } from '@/server/a-qi/memory';
import { VERIFY_PAST_WORK, withActionRecords, withoutActionRecords } from '@/server/a-qi/past-actions';
import { CHAIN_GUIDE, REMINDER_GUIDE } from '@/server/a-qi/skill-guides';
import { isSkillOn, skillsOffIn, toolsOffIn } from '@/server/a-qi/skills';
import { lineDirectTools, lineGroupTools } from '@/server/a-qi/studio-tools';
import { A_QI_AUTHOR, MAX_POST_LENGTH, STUDIO_TIMEOUT_MS, toTurns } from '@/server/a-qi/studio';
import { AI_NOT_CONFIGURED_TEXT, getAgentConfig } from '@/server/agent/config';
import { dynamicContext, studioSystemPrompt } from '@/server/agent/prompts';
import { runAgent } from '@/server/agent/run-agent';
import type { AgentTool, AgentToolContext } from '@/server/agent/tools';
import { getChatMemberName, pushMessage, replyMessage, text, type ChatKind, type LineMessage } from '@/server/line/messaging';
import { addedCard, listCard, liffLink } from '@/server/reminders/flex';
import { chainCard, chainPagePath, upcomingChainCard } from '@/server/a-qi/chain-flex';
import { chainForDate, upcomingChains } from '@/server/a-qi/talent-chain';
import type { MentionRef } from '@/server/reminders/service';

/**
 * @阿麒 in a LINE group with AI on (aiChatEnabled: on when 阿麒 joins, leaders can turn it off), and
 * reminder requests in a private chat with 阿麒 (PRD-008). The conversation is kept as AgentPost rows in
 * thread `line:<chatId>`, so 阿麒 remembers what was said to it.
 * Who is talking comes from LINE's userId and MemberIdentity, never from the message text.
 */

const HISTORY_POSTS = 20;
/** The small model tended to repeat an older answer from the thread ("I can't set reminders") over its tools. */
export const TOOLS_OVER_HISTORY =
  '你能做什麼，以這次有的工具為準。對話紀錄裡你以前說過做不到、或說錯的事，如果現在有工具做得到，就照現在的工具做，並簡單更正之前的說法。';
const LEADER_LIMITS = { maxRounds: 10, maxTokens: 16_000, effort: 'medium' } as const;
/** Words that mark a chapter task (來賓、座位、提醒…) rather than small talk. */
const CHAPTER_TASK = /接龍|來賓|座位|排在|坐在|改坐|換座|換位|旁邊|每週|每周|執事|代理|請假|提醒|取消|改到|改期|\d{1,2}\s*[\/月]\s*\d{1,2}|下週|下周|這週|這周/;

/**
 * Members' chat runs on the small model with tight limits, so one message can't cost what dozens do.
 * Small talk at low effort; chapter tasks at medium, where low effort missed details (ARC-009 §8.2).
 */
/** Work the small model should not do: a seat draft, or a whole talent chain to read (ARC-009 §8.4). */
const HEAVY_TASK = /排座位|座位表|座位圖|座位草稿|排一下座位|排.{0,8}的座位|重排|草稿/;
const HEAVY_LENGTH = 400;

export function needsLargeModel(request: string) {
  return HEAVY_TASK.test(request) || looksLikeTalentChain(request) || request.length > HEAVY_LENGTH;
}

/**
 * Model and limits for one LINE message, chosen by what was asked, not by who asked (ARC-009 §8.4):
 * seat drafts, pasted chains, long instructions and follow-ups to a draft go to the large model with room
 * for many tool calls; everything else, leaders' small talk and lookups included, to the small model.
 * Who asked still decides the budget share (leaders spend the admin reserve).
 */
export function lineRoute(request: string, followsDraft = false) {
  return needsLargeModel(request) || followsDraft
    ? ({ modelTier: 'large', ...LEADER_LIMITS } as const)
    : ({ modelTier: 'small', ...chatLimits(request) } as const);
}

export function chatLimits(request: string) {
  return CHAPTER_TASK.test(request)
    ? ({ maxRounds: 4, maxTokens: 8_000, effort: 'medium' } as const)
    : ({ maxRounds: 4, maxTokens: 4_000, effort: 'low' } as const);
}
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
  while (rest.length > LINE_TEXT_LIMIT && parts.length < 3) {
    const cut = rest.lastIndexOf('\n', LINE_TEXT_LIMIT) > 1000 ? rest.lastIndexOf('\n', LINE_TEXT_LIMIT) : LINE_TEXT_LIMIT;
    parts.push(rest.slice(0, cut));
    rest = rest.slice(cut).trimStart();
  }
  parts.push(rest.slice(0, LINE_TEXT_LIMIT));
  return parts.filter(Boolean);
}

function mentionLines(mentions: MentionRef[]) {
  if (mentions.length === 0) return null;
  const rows = mentions.map((item) => `${item.text}${item.memberName ? `＝會員 ${item.memberName}` : '（沒有對到會員）'}`);
  return `這則訊息 @ 了：${rows.join('、')}。指派提醒時，負責人照抄這些 @ 文字。`;
}

/** How a member binds LINE to their name, so 阿麒 does not invent another way. */
function bindingGuide(origin: string) {
  return `綁定 LINE（收得到提醒、能簽到）的方法只有一個：先加阿麒好友，再點 ${liffLink(origin, '/login?next=/me')} 用 LINE 登入，選自己的名字。傳姓名給阿麒不會綁定，不要這樣教。`;
}

async function runLineChat(input: {
  chat: LineChat;
  author: string;
  request: string;
  memberId: string | null;
  memberName: string | null;
  lineUserId: string | null;
  mentions: MentionRef[];
  tools: AgentTool[];
  context: string[];
  replyToken?: string;
  origin: string;
  lineMessageId?: string | null;
}) {
  const started = Date.now();
  const { chat } = input;

  const send = async (messages: LineMessage[]) => {
    if (input.replyToken && Date.now() - started < REPLY_WINDOW_MS) {
      try {
        await replyMessage(input.replyToken, messages);
        return;
      } catch (error) {
        console.error('[a-qi] reply failed, pushing instead', error instanceof Error ? error.message : 'unknown');
      }
    }
    await pushMessage(chat.lineId, messages);
  };

  if (!getAgentConfig().configured) return send([text(AI_NOT_CONFIGURED_TEXT)]);

  const threadKey = lineThreadKey(chat.id);
  const post = await prisma.agentPost.create({
    data: {
      threadKey,
      author: input.author,
      authorRole: 'member',
      kind: 'instruction',
      body: input.request.slice(0, MAX_POST_LENGTH),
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
    leaderName: input.memberName,
    chatId: chat.id,
    sourcePostId: input.memberId ? post.id : null,
    origin: input.origin,
    savedDraftIds: [],
    memberId: input.memberId,
    memberName: input.memberName,
    lineUserId: input.lineUserId,
    memberIsLeader: input.memberId ? await hasActiveLeadershipTerm(input.memberId) : false,
    mentions: input.mentions,
    reminderCard: null,
    lineMessageId: input.lineMessageId ?? null,
    authorName: input.author,
    threadPostId: post.id,
    chainCard: null,
  };
  const pool = context.memberIsLeader ? 'admin' : 'chat';
  const result = await runAgent({
    job: 'line_reply',
    trigger: 'leader',
    // Leaders do the chapter's admin work from LINE too (提醒、人才接龍、來賓), so they spend the admin reserve.
    pool,
    stableSystem: studioSystemPrompt(),
    dynamicSystem: dynamicContext([`今天是 ${taipeiDateKey()}（台灣時間）。`, ...input.context, VERIFY_PAST_WORK, TOOLS_OVER_HISTORY, await memoryPromptText()]),
    prompt: toTurns(await withActionRecords(history)),
    tools: input.tools,
    context,
    // A reply right after a seat draft is usually a change to it, so it stays on the large model.
    ...lineRoute(input.request, history.slice(-4).some((item) => item.authorRole === 'a_qi' && Boolean(item.draftId))),
    timeoutMs: STUDIO_TIMEOUT_MS,
  });

  const draftId = context.savedDraftIds?.at(-1) ?? null;
  let body =
    result.status === 'ok'
      ? withoutActionRecords(stripMarkdown(result.text)) || '（阿麒沒有回覆內容）'
      : result.status === 'not_configured'
        ? AI_NOT_CONFIGURED_TEXT
        : result.status === 'skipped_budget'
          ? result.message
          : result.error;
  if (draftId) body = `${body}\n\n看草稿、採用（幹部）：${linkFor(input.origin, `/console/a-qi/drafts/${draftId}`)}`;
  // PRD-009 R4.3: an unbound person's instruction was recorded; the server adds how to bind, not the model.
  if (context.bindingHint && result.status === 'ok') {
    body = `${body}\n\n你還沒綁定姓名，只加好友我認不出你。點這裡用 LINE 登入、選你的名字：${liffLink(input.origin, '/login?next=/me')}`;
  }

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

  // With a reminder card the answer is only the card (RM-006: one phone screen); 阿麒's sentence goes in its header.
  let messages: LineMessage[] = splitForLine(body).map(text);
  let withCard = false;
  const card = context.reminderCard;
  if (card && (card.ids.length > 0 || card.kind === 'list') && result.status === 'ok' && !draftId) {
    const found = await prisma.reminder.findMany({ where: { id: { in: card.ids } } });
    // Keep the order the tool chose (open first, then recently sent).
    const rows = card.ids.map((id) => found.find((row) => row.id === id)).filter((row): row is NonNullable<typeof row> => Boolean(row));
    if (rows.length > 0 || card.kind === 'list') {
      const say = oneLine(body);
      messages = [card.kind === 'added' ? addedCard(rows, chat, input.origin, say) : listCard(rows, chat, input.origin, say)];
      withCard = true;
    }
  }
  // PRD-009 R2: a talent chain card instead of a long list (one card per answer; reminders win if both).
  const chain = context.chainCard;
  let chainPage: string | null = null;
  if (chain && !withCard && result.status === 'ok' && !draftId) {
    const say = context.bindingHint ? null : oneLine(body);
    if (chain.kind === 'upcoming') {
      messages = [upcomingChainCard(await upcomingChains(), input.origin, say)];
      chainPage = chainPagePath(null);
    } else {
      messages = [chainCard(await chainForDate(chain.eventKey), chain.kind, chain.ids, input.origin, say)];
      chainPage = chainPagePath(chain.eventKey);
    }
    if (context.bindingHint) messages.push(text(body));
    withCard = true;
  }
  try {
    await send(messages.slice(0, 5));
  } catch (error) {
    // A rejected card must not swallow the answer: send the text alone, with the page link.
    if (!withCard) throw error;
    console.error('[a-qi] card rejected, sending text only', error instanceof Error ? error.message : 'unknown');
    const page = chainPage ?? (chat.kind === 'user' ? '/me/reminders' : `/reminders/${chat.id}`);
    const label = chainPage ? '人才接龍' : '提醒列表';
    await pushMessage(chat.lineId, [...splitForLine(body).map(text), text(`${label}：${liffLink(input.origin, page)}`)].slice(0, 5));
  }
}

/** 阿麒's answer squeezed into the card header, at most two lines (the card itself lists the reminders). */
function oneLine(value: string) {
  const flat = value.replace(/\s*\n+\s*/g, ' ').replace(/^[-・\s]+/, '').trim();
  return flat.length > 68 ? `${flat.slice(0, 67)}…` : flat;
}

/** What 阿麒 is told about a group @mention. Exported so a model comparison can build the same prompt. */
export function groupMentionContext(input: {
  chat: LineChat;
  member: { displayName: string } | null;
  remindersOn: boolean;
  origin: string;
  mentions: MentionRef[];
}) {
  const { chat, member, remindersOn, origin, mentions } = input;
  const chainOn = isSkillOn(chat, 'chain');
  // Reminders have their own line below; the rest of the skills a leader turned off here are named once.
  const off = skillsOffIn(chat).filter((skill) => skill.id !== 'reminders');
  return [
    `這是 LINE 群組「${chat.name ?? '未命名群組'}」，有人 @阿麒。你的回覆會發到群組，群組裡所有人都看得到。`,
    '回覆要像 LINE 訊息：短、分段清楚、純文字。不要寫出請假原因、電話、email 或私人備註。',
    member
      ? `發問的是分會會員 ${member.displayName}（已綁定）。他直接要你記住的座位以外的長期慣例或群組用途，可以用 propose_memory 記下；長期座位規則用 record_seating_note。`
      : '發問的人沒有綁定會員身分，不能用 propose_memory，也不能建立提醒。他請你提醒時，請他先綁定姓名，或請已綁定的夥伴交代。但他交代的來賓和座位安排照樣用 record_guest、record_seating_note 記下（擁有者決定）。',
    chainOn ? CHAIN_GUIDE : null,
    member && remindersOn ? REMINDER_GUIDE : null,
    off.length > 0
      ? `幹部在這個群組關掉了這些功能：${off.map((skill) => skill.name).join('、')}。有人要你做這些事時，說這個群組沒有開這項功能，可以請幹部在阿麒工作室的技能頁開啟。`
      : null,
    bindingGuide(origin),
    member && !remindersOn ? '這個群組的幹部關掉了提醒功能。有人請你提醒時，說這個群組沒有開提醒，可以私訊阿麒建立。' : null,
    mentionLines(mentions),
    '存了座位表草稿時，系統會自動在你的回覆後面附上草稿連結，你不用自己寫網址。',
  ].filter((line): line is string => Boolean(line));
}

/** What 阿麒 is told in a private chat. */
export function directMessageContext(memberName: string, origin: string) {
  return [
    `這是 ${memberName} 和阿麒的一對一聊天。`,
    '在這裡你只處理提醒：幫他建立、列出、修改、刪除提醒，負責人可以是他自己或分會其他夥伴（用名字）。分會的其他事請他打「說明」看阿麒能做什麼；服務範圍以外的問題照「服務範圍」的方式回。',
    REMINDER_GUIDE,
    bindingGuide(origin),
    '回覆要像 LINE 訊息：短、純文字。',
  ];
}

export async function answerGroupMention(input: {
  chat: LineChat;
  kind: ChatKind;
  lineUserId: string | null;
  text: string;
  mentions: MentionRef[];
  replyToken?: string;
  origin: string;
  /** The recorded LineMessage of this @阿麒, so guests and seating notes point at their source. */
  lineMessageId?: string | null;
}) {
  const { chat } = input;
  const member = input.lineUserId ? await findMemberByLine(input.lineUserId) : null;
  const author =
    member?.displayName ??
    (input.lineUserId ? await getChatMemberName(input.kind, chat.lineId, input.lineUserId).catch(() => null) : null) ??
    '群組成員';
  const remindersOn = chat.remindersEnabled !== false;

  return runLineChat({
    chat,
    author,
    request: withoutMention(input.text) || '（只有 @阿麒，沒有內容）',
    memberId: member?.id ?? null,
    memberName: member?.displayName ?? null,
    lineUserId: input.lineUserId,
    mentions: input.mentions,
    tools: lineGroupTools({ bound: Boolean(member), reminders: remindersOn, toolsOff: toolsOffIn(chat) }),
    context: groupMentionContext({ chat, member, remindersOn, origin: input.origin, mentions: input.mentions }),
    replyToken: input.replyToken,
    origin: input.origin,
    lineMessageId: input.lineMessageId ?? null,
  });
}

/** A private chat with 阿麒 about reminders (PRD-008 Q2): create, list, change. Bound members only. */
export async function answerDirectMessage(input: {
  chat: LineChat;
  member: { id: string; displayName: string };
  lineUserId: string;
  text: string;
  replyToken?: string;
  origin: string;
}) {
  return runLineChat({
    chat: input.chat,
    author: input.member.displayName,
    request: input.text.trim().slice(0, MAX_POST_LENGTH),
    memberId: input.member.id,
    memberName: input.member.displayName,
    lineUserId: input.lineUserId,
    mentions: [],
    tools: lineDirectTools(),
    context: directMessageContext(input.member.displayName, input.origin),
    replyToken: input.replyToken,
    origin: input.origin,
  });
}
