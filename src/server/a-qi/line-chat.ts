import 'server-only';

import type { LineChat } from '@prisma/client';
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
import { getChatMemberName, mentionText, pushMessage, replyMessage, text, type ChatKind, type LineMessage } from '@/server/line/messaging';
import { isDeckGroup } from '@/server/deck/builds';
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
/**
 * Only the last few days of a LINE chat are read back (2026-12-16). A group may not call 阿麒 for a week, and
 * its last exchange then read like the previous message: 阿麒 apologised for last week's link and repeated
 * last week's status. Older facts are looked up with the tools instead.
 */
const HISTORY_DAYS = 3;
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
    await prisma.agentPost.findMany({
      where: { threadKey, createdAt: { gte: new Date(Date.now() - HISTORY_DAYS * 86_400_000) } },
      orderBy: { createdAt: 'desc' },
      take: HISTORY_POSTS,
    })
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
  const result = await runAgent({
    job: 'line_reply',
    trigger: 'leader',
    // Leaders do the chapter's admin work from LINE too (提醒、人才接龍、來賓), so they spend the admin reserve.
    pool: context.memberIsLeader ? 'admin' : 'chat',
    stableSystem: studioSystemPrompt(),
    dynamicSystem: dynamicContext([`今天是 ${taipeiDateKey()}（台灣時間）。`, ...input.context, VERIFY_PAST_WORK, await memoryPromptText()]),
    prompt: toTurns(await withActionRecords(history)),
    tools: input.tools,
    context,
    maxRounds: 10,
    maxTokens: 16_000,
    effort: 'medium',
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
  // PRD-007 R9: the progress link and the @ of the reviewer come from the server, never from the model.
  const deck = context.deckReply;
  if (deck && result.status === 'ok' && !withCard) {
    const day = deck.eventKey.slice(5).replace('-', '/').replace(/^0/, '').replace('/0', '/');
    messages = [
      ...messages.slice(0, 4),
      deck.reviewerLineId
        ? mentionText(`{who} ${day} 的簡報組好後請幫忙檢查。進度和預覽：${deck.link}`, deck.reviewerLineId)
        : text(`${day} 的簡報進度和預覽：${deck.link}${deck.reviewerName ? `\n檢查人：${deck.reviewerName}` : '\n還沒有檢查人，請 @阿麒 說要請誰檢查。'}`),
    ];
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

/** 燈號 are personal (PRD-001 privacy rule): a group never hears anyone's, not even the asker's own. */
export const GROUP_SCORECARD_RULE =
  '有人問燈號（PALMS 分數、綠黃紅燈、誰掉燈）：群組裡不談任何人的燈號，包括發問者自己的。請他私訊阿麒問「我的燈號」，或打開「我的燈號」頁看自己的（用 get_site_links 查連結附上）；幹部可以在阿麒工作室或燈號頁看全分會。有人只是要燈號頁的連結，就直接給「我的燈號」頁連結。';

/**
 * People (owner, 2026-12-05). In a group 阿麒 knows who asked, as background, and at most says someone's
 * industry. Mentors, one-to-ones and how partners relate stay out of groups. In a private chat the member
 * may talk about their own card.
 */
export const GROUP_PEOPLE_RULE =
  '談到任何夥伴（包括發問者）：群組裡最多說名字、行業，和產業鏈名片上的事業資訊（公司、服務介紹、理想客戶、想認識的行業、所在子鏈，用 get_business_card、get_industry_chains 查）。不要說誰的導師是誰、誰帶哪位新夥伴、誰跟誰約過一對一、夥伴之間的關係或互動、職位任期、入會日期、燈號。有人問自己的導師、職位、入會日期，請他私訊阿麒問；問別人的，說群組裡不談這些。阿麒沒有一對一紀錄可以查，不要說可以私訊查一對一紀錄。發問者的背景資料是讓你知道在跟誰說話，不要主動講出來。';

export const DIRECT_PEOPLE_RULE =
  '他自己的資料可以跟他聊。別的夥伴，最多說名字、行業和產業鏈名片上的事業資訊（get_business_card）；別人的導師、一對一、誰跟誰引薦或合作、燈號、出席都不說。';

export const DIRECT_SCORECARD_RULE =
  '他問自己的燈號、分數、怎麼升燈時，用 get_my_scorecard 查，照查到的回答並附上燈號頁連結。燈號只能查自己的：他問別人或全分會的燈號時，說私訊只能看自己的，幹部可以在網站燈號頁看全分會。';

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
  const chainOn = isSkillOn(chat, 'chain');
  const deckOn = isDeckGroup(chat) && isSkillOn(chat, 'weekly_deck');
  // Reminders have their own line below; the rest of the skills a leader turned off here are named once.
  const off = skillsOffIn(chat).filter((skill) => skill.id !== 'reminders');
  // Background only (owner, 2026-12-05): who is asking and their industry, nothing about their relationships.
  const asker = member ? await prisma.member.findUnique({ where: { id: member.id }, select: { industry: true } }) : null;

  return runLineChat({
    chat,
    author,
    request: withoutMention(input.text) || '（只有 @阿麒，沒有內容）',
    memberId: member?.id ?? null,
    memberName: member?.displayName ?? null,
    lineUserId: input.lineUserId,
    mentions: input.mentions,
    tools: lineGroupTools({ bound: Boolean(member), reminders: remindersOn, toolsOff: toolsOffIn(chat), deckGroup: deckOn }),
    context: [
      `這是 LINE 群組「${chat.name ?? '未命名群組'}」，有人 @阿麒。你的回覆會發到群組，群組裡所有人都看得到。`,
      '回覆要像 LINE 訊息：短、分段清楚、純文字。不要寫出請假原因、電話、email 或私人備註。',
      member
        ? `發問的是分會會員 ${member.displayName}（已綁定${asker?.industry ? `，行業：${asker.industry}` : ''}）。他直接要你記住的長期慣例或群組用途，可以用 propose_memory 記下。`
        : '發問的人沒有綁定會員身分，不能用 propose_memory，也不能建立提醒。他請你提醒時，請他先綁定姓名，或請已綁定的夥伴交代。但他交代的來賓和座位安排照樣用 record_guest、record_seating_note 記下（擁有者決定）。',
      chainOn ? CHAIN_GUIDE : null,
      deckOn
        ? '這是資訊組群組。有人說可以開始產生簡報了（或同樣意思），用 start_weekly_deck 開始組裝；有 @ 誰檢查就把 @ 文字填進 reviewer。這週流程和平常不同（例如換封面、插入簡報、改放影片）時，把群組交代的整理進 instructions；組裝能換頁、插頁、調順序，也能把群組裡的影片放成一頁、改指定頁面上的字（例如秒數），不能改圖片裡的字或做新頁。已經組過、有人要補影片或改流程時，再用 start_weekly_deck 產生新的一版：先用 list_group_messages 讀上一版開始組之後群組裡的修改意見（檢查人常常沒有 @你，直接在群組說「第幾頁刪除」），instructions 要包含上一版的流程和這些意見，頁碼照原話寫成「第一版第幾頁」。問誰交了什麼、缺什麼、能不能開始組時，每次都先用 list_weekly_deck_files 查（和組裝用同一套規則，從上一場例會日中午起算），不要只讀今天的訊息，也不要沿用前面的回答；這種問題不要開始組裝。'
        : null,
      member && remindersOn ? REMINDER_GUIDE : null,
      off.length > 0
        ? `幹部在這個群組關掉了這些功能：${off.map((skill) => skill.name).join('、')}。有人要你做這些事時，說這個群組沒有開這項功能，可以請幹部在阿麒工作室的技能頁開啟。`
        : null,
      GROUP_SCORECARD_RULE,
      GROUP_PEOPLE_RULE,
      bindingGuide(input.origin),
      member && !remindersOn ? '這個群組的幹部關掉了提醒功能。有人請你提醒時，說這個群組沒有開提醒，可以私訊阿麒建立。' : null,
      mentionLines(input.mentions),
      '存了座位表草稿時，系統會自動在你的回覆後面附上草稿連結，你不用自己寫網址。',
    ].filter((line): line is string => Boolean(line)),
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
    context: [
      `這是 ${input.member.displayName} 和阿麒的一對一聊天。`,
      '這是私訊，只有他看得到。你可以陪他聊天、回答服務範圍內的問題，也可以處理：提醒（建立、列出、修改、刪除，負責人可以是他自己或分會其他夥伴，用名字）、他自己的燈號、他自己的會員資料（get_my_member_card，他問「你認識我嗎」「我是做什麼的」時用）、網站頁面連結、例會代理人（誰請代理、誰代理誰，過去、今天和接下來的場次都用 list_proxies 查）、座位交代（某一天的安排或「以後每週」的長期規則，用 record_seating_note 記；說不清楚是哪一排、哪個位置就先問清楚再記，「靠門口那排」是一排）。簽到打「簽到」、座位打「座位」。服務範圍以外的問題照「服務範圍」的方式回。',
      DIRECT_PEOPLE_RULE,
      DIRECT_SCORECARD_RULE,
      REMINDER_GUIDE,
      bindingGuide(input.origin),
      '回覆要像 LINE 訊息：短、純文字。',
    ],
    replyToken: input.replyToken,
    origin: input.origin,
  });
}
