import 'server-only';

import { Prisma } from '@prisma/client';
import { chainRequest, guestListRequest } from '@/lib/a-qi/talent-chain';
import { formatEventDate, taipeiDateKey } from '@/lib/tbx/labels';
import { A_QI_ADD_FRIEND_URL, LIFF_ID } from '@/lib/line-client';
import { findMemberByLine, hasActiveLeadershipTerm } from '@/server/auth/access';
import { prisma } from '@/server/db/prisma';
import { checkInMemberForToday, describeCheckIn, getMemberSeat } from '@/server/tbx/check-in-service';
import { getFocusEvent, isEventToday } from '@/server/tbx/events';
import { logOperation } from '@/server/tbx/log';
import {
  RECORDING_NOTICE,
  deleteMessagesOfUser,
  recordGroupMessage,
  refreshChatSummaryLater,
} from '@/server/line/archive';
import { pushMessage, replyMessage, text, textWithButtons, type LineMessage } from '@/server/line/messaging';
import { answerDirectMessage, answerGroupMention } from '@/server/a-qi/line-chat';
import { chainCard, chainPagePath, guestListCard, upcomingChainCard } from '@/server/a-qi/chain-flex';
import { chainForDate, meetingGuestList, upcomingChains } from '@/server/a-qi/talent-chain';
import { REMINDER_POSTBACK, detailMessage, doneMessage, listCard } from '@/server/reminders/flex';
import { NOT_ALLOWED, canManage, changeReminderStatus, isOpen, remindersForCard, type MentionRef } from '@/server/reminders/service';

/**
 * What 阿麒 does with each webhook event (PRD-003 R3, R4; ARC-008 §5.2).
 * 1:1 chats get quick commands; groups stay quiet unless 阿麒 is mentioned. In groups with AI on
 * (aiChatEnabled: on by default when 阿麒 joins, leaders can turn it off), an @阿麒 gets an AI answer
 * (src/server/a-qi/line-chat.ts).
 * Recorded groups have every message saved for 阿麒工作室 (PRD-005 R2).
 * Who is talking comes only from LINE's userId and MemberIdentity, never from message text.
 */

type Source =
  | { type: 'user'; userId: string }
  | { type: 'group'; groupId: string; userId?: string }
  | { type: 'room'; roomId: string; userId?: string };

export interface LineEvent {
  type: string;
  webhookEventId?: string;
  replyToken?: string;
  timestamp?: number;
  source?: Source;
  message?: {
    id?: string;
    type: string;
    text?: string;
    fileName?: string;
    fileSize?: number;
    title?: string;
    address?: string;
    contentProvider?: { type?: string };
    mention?: { mentionees?: Array<{ index?: number; length?: number; type?: string; userId?: string; isSelf?: boolean }> };
  };
  postback?: { data?: string };
}

/** Links open inside LINE through LIFF, so the member is signed in automatically. */
export function lineLink(origin: string, path: string) {
  return LIFF_ID ? `https://liff.line.me/${LIFF_ID}${path}` : `${origin}${path}`;
}

function normalize(value: string) {
  return value.replace(/[\s！!。.？?]/g, '').toLowerCase();
}

const COMMANDS = {
  checkIn: ['簽到', '報到'],
  seat: ['座位', '座位表', '座位圖'],
  lottery: ['抽獎', '抽禮物'],
  vote: ['投票', '長冠軍之星'],
  help: ['說明', 'help', '幫助', '選單'],
  deleteMine: ['刪除我的群組訊息', '刪除我的訊息', '刪除群組訊息'],
  reminders: ['提醒列表', '提醒清單', '我的提醒', '看提醒', '所有提醒'],
};

const DELETE_MINE_POSTBACK = 'a-qi:delete-my-group-messages';

function matches(value: string, words: string[]) {
  return words.includes(normalize(value));
}

/** 「顯示這個群組的所有提醒」「看一下提醒」「提醒清單」: a request for the list, not a new reminder (no date in it). */
function asksForReminderList(value: string) {
  const plain = normalize(value.replace(/@\S*阿麒\S*/g, ''));
  if (matches(plain, COMMANDS.reminders)) return true;
  if (/\d{1,2}[/月.]\d{1,2}|每天|每週|明天|後天|下週/.test(plain)) return false;
  return /^(請|幫我|麻煩)?(顯示|列出|看|查|查看|看一下|給我看)?(這個群組|群組|我)?的?(所有|全部)?(的)?提醒(列表|清單|有哪些|有什麼)?(嗎|呢)?$/.test(plain);
}

function helpText(origin: string) {
  return [
    '我可以幫你：',
    '・打「簽到」：例會當天幫你簽到',
    '・打「座位」：看今天的座位表和你的位子',
    '・打「抽獎」、「投票」：打開今天的活動頁',
    '・跟我說「提醒我 12/9 前交簡報」「提醒小樹每天…」：時間到我會私訊負責人；打「我的提醒」看列表',
    '・私訊問我「我的燈號」：看你自己這期的燈號和怎麼升燈',
    '・綁定姓名後，私訊可以直接跟我聊：你自己的資料、燈號、提醒，或簡報、一對一、經營的想法',
    '・問我「下週誰請代理」「某某上次是誰代理」：過去、今天、接下來的代理人都查得到',
    '・打「刪除我的群組訊息」：刪掉我在群組記錄的你的訊息',
    '',
    `今天的活動頁：${lineLink(origin, '/today')}`,
  ].join('\n');
}

/** Date of the event the seat map link opens (today's, else the next published one), e.g. 12月3日 週四. */
async function seatMapDate() {
  const event = await getFocusEvent({ publicOnly: true });
  return event ? formatEventDate(event.date) : null;
}

function seatMapLine(origin: string, date: string | null) {
  return date ? `目前是 ${date} 的座位表：${lineLink(origin, '/today')}` : `座位表：${lineLink(origin, '/today')}`;
}

/** Groups: check-in and personal seats happen in the 1:1 chat, where the rich menu has 簽到. */
const CHECK_IN_VIA_FRIEND = `要簽到、查自己的座位，請加阿麒好友，在選單按「簽到」👉 ${A_QI_ADD_FRIEND_URL}`;

async function groupSeatMapText(origin: string) {
  return `${seatMapLine(origin, await seatMapDate())}\n\n${CHECK_IN_VIA_FRIEND}`;
}

function bindText(origin: string) {
  return `還沒綁定你的姓名。請點這裡選擇你的姓名，完成後打「簽到」就會直接幫你簽到：\n${lineLink(origin, '/login?next=/me')}`;
}

/** Records that this event was handled. False when LINE redelivered one we already handled. */
async function firstDelivery(webhookEventId: string | undefined) {
  if (!webhookEventId) return true;
  try {
    await prisma.lineWebhookReceipt.create({ data: { webhookEventId } });
    return true;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return false;
    throw error;
  }
}

type ChatUpdate = { leftAt?: Date | null; archiveEnabled?: boolean; recordingAnnouncedAt?: Date };

async function upsertChat(kind: 'user' | 'group' | 'room', lineId: string, data: ChatUpdate = {}) {
  return prisma.lineChat.upsert({
    where: { lineId },
    // Optional fields are written as null so `field: null` filters find them (MongoDB rule in AGENTS.md).
    create: {
      kind,
      lineId,
      name: null,
      archiveEnabled: data.archiveEnabled ?? false,
      recordingAnnouncedAt: data.recordingAnnouncedAt ?? null,
      checkInHintKey: null,
      purpose: null,
      category: null,
      purposeStatus: null,
      purposeUpdatedAt: null,
      memberCount: null,
      lastMessageAt: null,
      digestedUntil: null,
      leftAt: null,
    },
    update: data,
  });
}

/** Text the group sees in the message, for the record. Stickers have none. */
function messageText(message: NonNullable<LineEvent['message']>) {
  if (message.type === 'text') return message.text ?? null;
  if (message.type === 'location') return [message.title, message.address].filter(Boolean).join(' ') || null;
  return null;
}

async function reply(event: LineEvent, messages: LineMessage[]) {
  if (!event.replyToken || messages.length === 0) return;
  await replyMessage(event.replyToken, messages);
}

/** A reminder card, or a plain link if LINE rejects the card (the reply token is spent either way). */
async function replyCard(event: LineEvent, card: LineMessage, fallbackPath: string, origin: string, label = '提醒列表') {
  try {
    await reply(event, [card]);
  } catch (error) {
    console.error('[line] card rejected', error instanceof Error ? error.message : 'unknown');
    const to = event.source?.type === 'user' ? event.source.userId : event.source?.type === 'group' ? event.source.groupId : event.source?.roomId;
    if (to) await pushMessage(to, [text(`${label}：${lineLink(origin, fallbackPath)}`)]);
  }
}

async function handleUserText(event: LineEvent, userId: string, value: string, origin: string) {
  const member = await findMemberByLine(userId);

  if (matches(value, COMMANDS.checkIn)) {
    if (!member) return reply(event, [text(bindText(origin))]);
    const result = await checkInMemberForToday({ memberId: member.id, method: 'line_chat' });
    const message = describeCheckIn(result);
    const link = result.status === 'checked_in' || result.status === 'already' ? `\n\n今天的座位表：${lineLink(origin, '/today')}` : '';
    return reply(event, [text(`${message}${link}`)]);
  }

  if (matches(value, COMMANDS.seat)) {
    const seat = member ? await getMemberSeat(member.id) : null;
    const when = seat ? (seat.isToday ? '今天' : formatEventDate(seat.date)) : '今天';
    const mine = seat?.seatLabel ? `${member?.displayName}，你${when}的座位是 ${seat.seatLabel}。\n\n` : '';
    const checkIn = member ? '\n\n要簽到，按選單的「簽到」或打「簽到」。' : '';
    return reply(event, [text(`${mine}${seatMapLine(origin, await seatMapDate())}${checkIn}`)]);
  }

  if (matches(value, COMMANDS.deleteMine)) {
    const count = await prisma.lineMessage.count({
      where: { lineUserId: userId, OR: [{ deletedAt: null }, { deletedAt: { isSet: false } }] },
    });
    if (count === 0) return reply(event, [text('我在群組裡沒有記錄到你的訊息。')]);
    return reply(event, [
      textWithButtons(`我在群組裡記錄了你的 ${count} 則訊息（包含照片和檔案）。刪除後無法復原，要刪除嗎？`, [
        { label: '確認刪除', data: DELETE_MINE_POSTBACK },
      ]),
    ]);
  }

  if (asksForReminderList(value)) {
    if (!member) return reply(event, [text(bindText(origin))]);
    const chat = await upsertChat('user', userId);
    return replyCard(event, listCard((await remindersForCard({ memberId: member.id })).rows, chat, origin), '/me/reminders', origin);
  }

  // Reminder requests go to 阿麒 (PRD-008): the reminder is for this member or other partners.
  if (/提醒|remind/i.test(value)) {
    if (!member) return reply(event, [text(`要用提醒，${bindText(origin)}`)]);
    const chat = await upsertChat('user', userId);
    return answerDirectMessage({ chat, member, lineUserId: userId, text: value, replyToken: event.replyToken, origin });
  }

  // 燈號 questions go to 阿麒 too, which reads only this member's own scorecard (get_my_scorecard).
  if (/燈號|綠燈|黃燈|紅燈|灰燈|升燈|掉燈|palms/i.test(value)) {
    if (!member) return reply(event, [text(`要查自己的燈號，${bindText(origin)}`)]);
    const chat = await upsertChat('user', userId);
    return answerDirectMessage({ chat, member, lineUserId: userId, text: value, replyToken: event.replyToken, origin });
  }

  if (matches(value, COMMANDS.lottery)) return reply(event, [text(`抽獎頁：${lineLink(origin, '/today/lottery')}`)]);
  if (matches(value, COMMANDS.vote)) return reply(event, [text(`投票頁：${lineLink(origin, '/today/vote')}`)]);

  // 說明 / 選單 keep the fixed menu (free, instant) instead of a model answer.
  if (matches(value, COMMANDS.help)) return reply(event, [text(helpText(origin))]);

  // Anything else from a bound member is a conversation with 阿麒 (owner, 2026-12-05): chat, questions about
  // themselves, the chapter. Unbound people get the menu and how to bind.
  if (member) {
    const chat = await upsertChat('user', userId);
    return answerDirectMessage({ chat, member, lineUserId: userId, text: value, replyToken: event.replyToken, origin });
  }
  return reply(event, [text(helpText(origin))]);
}

async function handleDeleteMine(event: LineEvent, userId: string) {
  const count = await deleteMessagesOfUser(userId);
  // The log keeps only the count: no text, no LINE userId.
  await logOperation({
    actorRole: 'system',
    actorName: '阿麒',
    action: 'line_messages_deleted_by_sender',
    targetType: 'LineMessage',
    metadata: { count },
  });
  return reply(event, [text(count > 0 ? `已刪除你在群組的 ${count} 則訊息和檔案。` : '我在群組裡沒有記錄到你的訊息。')]);
}

/**
 * Taps on reminder cards (PRD-008 R4, RM-006). `menu` shows one reminder with quick replies; 刪除 / 復原 / 完成
 * change it. Who pressed comes from LINE's userId. Postbacks carry no displayText, so nothing is posted
 * in the group under the presser's name.
 */
async function handleReminderPostback(event: LineEvent, userId: string | null, data: string, origin: string) {
  const match = data.match(REMINDER_POSTBACK);
  if (!match) return;
  if (!userId) return reply(event, [text('看不到是誰按的，請到網站上操作。')]);
  const member = await findMemberByLine(userId);
  const actor = {
    name: member?.displayName ?? 'LINE 使用者',
    memberId: member?.id ?? null,
    lineUserId: userId,
    leader: member ? await hasActiveLeadershipTerm(member.id) : false,
  };
  const [, verb, id] = match;

  if (verb === 'menu') {
    const reminder = await prisma.reminder.findUnique({ where: { id } });
    if (!reminder) return reply(event, [text('找不到這個提醒，可能已經被刪除。')]);
    // In a group, only that group's reminders; in a private chat, only the person's own.
    const source = event.source;
    const chatLineId = source?.type === 'group' ? source.groupId : source?.type === 'room' ? source.roomId : null;
    // Older group cards: details now live on the website, so post nothing in the group.
    if (chatLineId) return;
    if (!canManage(reminder, actor)) {
      return;
    }
    return reply(event, [detailMessage(reminder, origin, isOpen(reminder.status) || reminder.status === 'sent' || reminder.status === 'missed')]);
  }

  const action = verb === 'del' ? 'cancel' : verb === 'undo' ? 'restore' : 'done';
  const result = await changeReminderStatus(id, action, actor);
  if (result.error !== undefined) return reply(event, [text(result.error === NOT_ALLOWED ? `${NOT_ALLOWED}要先綁定姓名的話，請私訊阿麒。` : result.error)]);
  const task = result.reminder.task;
  if (action === 'cancel') return reply(event, [doneMessage(`已刪除「${task}」。`, origin, id)]);
  if (action === 'restore') return reply(event, [doneMessage(`已復原「${task}」。`, origin)]);
  return reply(event, [doneMessage(`「${task}」完成了，不會再提醒。`, origin)]);
}

/** People @-mentioned in a group message (not 阿麒), matched to members when LINE gives their userId. */
async function mentionsOf(message: NonNullable<LineEvent['message']>, value: string): Promise<MentionRef[]> {
  const items = (message.mention?.mentionees ?? []).filter((item) => !item.isSelf && item.type !== 'all');
  return Promise.all(
    items.slice(0, 20).map(async (item) => {
      const mentionText =
        typeof item.index === 'number' && typeof item.length === 'number' ? value.slice(item.index, item.index + item.length) : '@';
      const member = item.userId ? await findMemberByLine(item.userId) : null;
      return { text: mentionText, lineUserId: item.userId ?? null, memberId: member?.id ?? null, memberName: member?.displayName ?? null };
    }),
  );
}

async function handleGroupText(
  event: LineEvent,
  chat: Awaited<ReturnType<typeof upsertChat>>,
  value: string,
  mentioned: boolean,
  origin: string,
  lineMessageId: string | null = null,
) {
  if (matches(value, COMMANDS.checkIn)) {
    const today = await getFocusEvent({ publicOnly: true });
    if (!today || !isEventToday(today)) return;
    if (chat.checkInHintKey === today.weekId) return;
    await prisma.lineChat.update({ where: { id: chat.id }, data: { checkInHintKey: today.weekId } });
    return reply(event, [text(`請點這裡簽到 👉 ${lineLink(origin, '/today/check-in')}\n也可以私訊阿麒打「簽到」。`)]);
  }

  // Asking for the seat map gets the same answer everywhere: which date, the link, and check-in via the 1:1 chat.
  if (mentioned && matches(value.replace(/@\S*阿麒\S*/g, ''), COMMANDS.seat)) {
    return reply(event, [text(await groupSeatMapText(origin))]);
  }
  if (mentioned && asksForReminderList(value)) {
    return replyCard(event, listCard((await remindersForCard({ chatId: chat.id })).rows, chat, origin), `/reminders/${chat.id}`, origin);
  }
  // 「@阿麒 人才接龍」: every date from today on, or the one date asked for, as one card without AI (PRD-009 R2.3).
  // Not in a group made for guests: the chain is for chapter partners.
  const chainAsk = mentioned && chat.category !== 'guest' ? chainRequest(value, taipeiDateKey()) : undefined;
  if (chainAsk) {
    const card = chainAsk.eventKey
      ? chainCard(await chainForDate(chainAsk.eventKey), 'list', [], origin)
      : upcomingChainCard(await upcomingChains(), origin);
    return replyCard(event, card, chainPagePath(chainAsk.eventKey), origin, '人才接龍');
  }
  // 「@阿麒 明天來賓」: the meeting's guests and hosts as a reply card, free of the push quota (TC-006).
  const guestAsk = mentioned && chat.category !== 'guest' ? guestListRequest(value, taipeiDateKey()) : undefined;
  if (guestAsk) {
    const list = await meetingGuestList(guestAsk.eventKey);
    return replyCard(event, guestListCard(list, origin), list.seatMapPath ?? chainPagePath(guestAsk.eventKey), origin, '來賓名單');
  }
  if (mentioned && chat.aiChatEnabled && !chat.leftAt) {
    const source = event.source;
    return answerGroupMention({
      chat,
      kind: chat.kind === 'room' ? 'room' : 'group',
      lineUserId: source && source.type !== 'user' ? source.userId ?? null : null,
      text: value,
      mentions: event.message ? await mentionsOf(event.message, value) : [],
      replyToken: event.replyToken,
      origin,
      lineMessageId,
    });
  }
  if (mentioned) {
    return reply(event, [text(`我在！${await groupSeatMapText(origin)}`)]);
  }
  // Everything else: stay quiet.
}

/** Handles one webhook event. Errors are logged by the caller and do not stop the other events. */
export async function handleLineEvent(event: LineEvent, origin: string) {
  if (!(await firstDelivery(event.webhookEventId))) return;
  const source = event.source;
  if (!source) return;

  if (source.type === 'user') {
    if (event.type === 'follow') {
      await upsertChat('user', source.userId, { leftAt: null });
      const member = await findMemberByLine(source.userId);
      const greeting = `你好，我是阿麒，長冠軍商會的 AI 同行夥伴。\n\n${helpText(origin)}`;
      return reply(event, [text(member ? greeting : `${greeting}\n\n${bindText(origin)}`)]);
    }
    if (event.type === 'unfollow') {
      await upsertChat('user', source.userId, { leftAt: new Date() });
      return;
    }
    if (event.type === 'postback') {
      if (event.postback?.data === DELETE_MINE_POSTBACK) return handleDeleteMine(event, source.userId);
      if (event.postback?.data?.startsWith('rem:')) return handleReminderPostback(event, source.userId, event.postback.data, origin);
      return;
    }
    if (event.type === 'message') {
      if (event.message?.type !== 'text' || !event.message.text) {
        return reply(event, [text('我目前只看得懂文字訊息。打「說明」可以看我能做什麼。')]);
      }
      return handleUserText(event, source.userId, event.message.text, origin);
    }
    return;
  }

  const kind = source.type;
  const chatLineId = source.type === 'group' ? source.groupId : source.roomId;

  if (event.type === 'join') {
    // The join message tells the group about recording, so recording starts now (PRD-005 R2.1).
    let chat = await upsertChat(kind, chatLineId, { leftAt: null, archiveEnabled: true, recordingAnnouncedAt: new Date() });
    // @阿麒 AI answers are on by default in groups 阿麒 joins. A group a leader turned off (false) stays off on a rejoin.
    if (chat.aiChatEnabled === null) chat = await prisma.lineChat.update({ where: { id: chat.id }, data: { aiChatEnabled: true } });
    refreshChatSummaryLater(chat);
    await logOperation({ actorRole: 'system', actorName: '阿麒', action: 'line_bot_joined', targetType: 'LineChat', targetId: chat.id, metadata: { kind } });
    return reply(event, [
      text(
        [
          '大家好，我是阿麒，長冠軍商會的 AI 同行夥伴。',
          '我會安靜待在群組裡，不會刷訊息；需要我的時候請 @阿麒，可以問例會資料、活動連結，或請我排座位表草稿。',
          '',
          RECORDING_NOTICE,
          '',
          `簽到、查自己的座位：請加阿麒好友，在一對一聊天的選單按「簽到」，或直接打「簽到」、「座位」👉 ${A_QI_ADD_FRIEND_URL}`,
        ].join('\n'),
      ),
    ]);
  }
  if (event.type === 'leave') {
    const chat = await upsertChat(kind, chatLineId, { leftAt: new Date() });
    await logOperation({ actorRole: 'system', actorName: '阿麒', action: 'line_bot_left', targetType: 'LineChat', targetId: chat.id, metadata: { kind } });
    return;
  }
  if (event.type === 'memberJoined' || event.type === 'memberLeft') {
    refreshChatSummaryLater(await upsertChat(kind, chatLineId));
    return;
  }
  if (event.type === 'postback') {
    const data = event.postback?.data ?? '';
    if (data.startsWith('rem:')) return handleReminderPostback(event, source.userId ?? null, data, origin);
    return;
  }
  if (event.type !== 'message' || !event.message) return;

  const message = event.message;
  const mentioned = Boolean(message.mention?.mentionees?.some((item) => item.isSelf));
  const chat = await upsertChat(kind, chatLineId);
  let lineMessageId: string | null = null;
  if (chat.archiveEnabled && !chat.leftAt && message.id) {
    lineMessageId = await recordGroupMessage(chat, {
      lineMessageId: message.id,
      type: message.type,
      text: messageText(message),
      fileName: message.fileName ?? null,
      fileSize: typeof message.fileSize === 'number' ? message.fileSize : null,
      externalContent: message.contentProvider?.type === 'external',
      lineUserId: source.userId ?? null,
      mentionsBot: mentioned,
      sentAt: event.timestamp ? new Date(event.timestamp) : new Date(),
    });
  }
  if (message.type === 'text' && message.text) {
    return handleGroupText(event, chat, message.text, mentioned, origin, lineMessageId);
  }
}
