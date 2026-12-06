import 'server-only';

import { prisma } from '@/server/db/prisma';
import { liffLink, reminderPagePath } from '@/server/reminders/flex';
import { objectSchema, type AgentTool, type AgentToolContext } from '@/server/agent/tools';
import {
  OPEN_STATUSES,
  REMINDER_STATUS_LABEL,
  assigneeText,
  canManage,
  changeReminderStatus,
  createReminders,
  readAssignees,
  remindersForCard,
  updateReminder,
  whenText,
  type ReminderActor,
  type ReminderItemInput,
} from '@/server/reminders/service';
import type { RuleInput } from '@/lib/reminders/schedule';

/**
 * Reminder tools for an @阿麒 in a LINE group or a private chat with 阿麒 (PRD-008, ARC-011 §4).
 * The chat and the person come from the server context; the model only says what and when.
 * Schemas are not strict: the tools validate input themselves, and strict grammars have a size limit.
 */

function asObject(input: unknown): Record<string, unknown> {
  return input && typeof input === 'object' && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
}

function str(value: unknown, max = 200) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function strings(value: unknown, max = 12) {
  return Array.isArray(value) ? value.map((item) => str(item, 40)).filter(Boolean).slice(0, max) : [];
}

function actorOf(context: AgentToolContext): ReminderActor {
  if (!context.memberId || !context.memberName) throw new Error('要先綁定會員身分，才能使用提醒。');
  return { name: context.memberName, memberId: context.memberId, lineUserId: context.lineUserId ?? null, leader: Boolean(context.memberIsLeader) };
}

function chatOf(context: AgentToolContext) {
  if (!context.chatId) throw new Error('找不到這個聊天室。');
  return context.chatId;
}

const ruleProperties = {
  kind: {
    type: 'string',
    enum: ['before_due', 'once', 'daily', 'weekly'],
    description:
      'before_due：只說了期限（「12/9 前要…」），期限前一天和當天各提醒一次。once：指定某一天（和時間）提醒一次。daily：「每天提醒」。weekly：「每週三提醒」。',
  },
  dueOn: { type: 'string', description: '期限 YYYY-MM-DD；沒有就空字串。沒寫年份時用今天之後最近的那一天。' },
  on: { type: 'string', description: 'once 的日期 YYYY-MM-DD；其他給空字串' },
  at: { type: 'string', description: '提醒時間 HH:MM；沒說時間就空字串（預設 09:00）' },
  startsOn: { type: 'string', description: 'daily／weekly 從哪天開始 YYYY-MM-DD；空字串代表從今天' },
  endsOn: { type: 'string', description: 'daily／weekly 到哪天為止（含）；沒說就空字串' },
  weekday: { type: 'integer', description: 'weekly 是星期幾，0=週日…6=週六；其他給 -1' },
};

function ruleOf(row: Record<string, unknown>): RuleInput {
  const weekday = typeof row.weekday === 'number' && row.weekday >= 0 ? row.weekday : null;
  return {
    kind: str(row.kind, 20) || 'before_due',
    dueOn: str(row.dueOn, 10) || null,
    on: str(row.on, 10) || null,
    at: str(row.at, 5) || null,
    startsOn: str(row.startsOn, 10) || null,
    endsOn: str(row.endsOn, 10) || null,
    weekday,
  };
}

const addRemindersTool: AgentTool = {
  name: 'add_reminders',
  description:
    '有人請你提醒事情時用（例如「12/9 前要追成長組長」「每天提醒 Ray」「提醒我 12/6 前放上流程」）。一則訊息裡有幾件事就拆成幾個 items，每件一個負責人清單。時間到阿麒會私訊每位負責人。建立後系統只送出一張表格卡片，你的回覆會放在卡片標題下，只寫一句。',
  strict: false,
  inputSchema: objectSchema({
    items: {
      type: 'array',
      description: '要提醒的事，一件一個',
      items: objectSchema({
        task: { type: 'string', description: '事項，短句（例如「提供 BOD 影片和易拉展素材給黃子宜」），最多 60 字' },
        assignees: {
          type: 'array',
          items: { type: 'string' },
          description: '負責人：訊息裡 @ 的文字原樣照抄（例如「@Wade 園藝」），或名字；說「我」就寫「我」。沒有指定就寫「我」。',
        },
        note: { type: 'string', description: '補充說明；沒有就空字串' },
        unsure: { type: 'array', items: { type: 'string' }, description: '你不確定的地方，例如「期限是 12/9 還是 12/10」；沒有就空陣列' },
        ...ruleProperties,
      }),
    },
    allowDuplicate: { type: 'boolean', description: '對方確認另一個群組已有的事也要在這裡提醒時才給 true，平常給 false' },
  }),
  async run(input, context) {
    const actor = actorOf(context);
    const chatId = chatOf(context);
    const raw = asObject(input);
    const items: ReminderItemInput[] = (Array.isArray(raw.items) ? raw.items : []).map((item) => {
      const row = asObject(item);
      return { task: str(row.task, 120), assignees: strings(row.assignees), note: str(row.note) || null, unsure: strings(row.unsure, 4), rule: ruleOf(row) };
    });
    if (items.length === 0) throw new Error('沒有要提醒的事。');
    const result = await createReminders({
      chatId,
      items,
      actor,
      mentions: context.mentions ?? [],
      origin: 'line_mention',
      sourcePostId: context.sourcePostId ?? null,
      allowDuplicate: raw.allowDuplicate === true,
    });
    if (result.created.length > 0) context.reminderCard = { kind: 'added', ids: result.created.map((reminder) => reminder.id) };
    return JSON.stringify({
      created: result.created.map((reminder) => ({
        id: reminder.id,
        task: reminder.task,
        who: assigneeText(readAssignees(reminder.assignees), reminder.createdByName),
        when: whenText(reminder),
        needsReview: reminder.needsReview,
      })),
      notCreated: result.skipped,
      alreadyInAnotherGroup: result.duplicates,
      note:
        '系統只會送出一張卡片，列出事項、負責人、時間；你的回覆會放在卡片標題下，只寫一句（30 字內），不要再列一次。notCreated 要說原因；alreadyInAnotherGroup 要問對方是不是也要在這裡提醒（是的話用 allowDuplicate: true 再加一次）。負責人標「未加阿麒好友」的，提醒他加阿麒好友才收得到。',
    });
  },
};

/** Reminders this chat may see: the group's, or in a private chat the member's own. */
async function chatReminders(context: AgentToolContext, open: boolean) {
  const chatId = chatOf(context);
  const chat = await prisma.lineChat.findUnique({ where: { id: chatId }, select: { kind: true } });
  const statusFilter = open ? { status: { in: [...OPEN_STATUSES] } } : {};
  if (chat?.kind === 'user') {
    const actor = actorOf(context);
    return prisma.reminder.findMany({
      where: { OR: [{ createdByMemberId: actor.memberId }, { assigneeMemberIds: { has: actor.memberId as string } }], ...statusFilter },
      orderBy: { createdAt: 'desc' },
      take: 40,
    });
  }
  return prisma.reminder.findMany({ where: { chatId, ...statusFilter }, orderBy: { createdAt: 'desc' }, take: 40 });
}

export const listRemindersTool: AgentTool = {
  name: 'list_reminders',
  description:
    '列出這個群組（私訊時是對方自己的）提醒，含 id 和提醒頁連結。要刪除、完成、修改提醒前先用它找到是哪一件；有人問某個提醒有沒有建好，也先用它查，照查到的回答。show: true 會在回覆後面附上提醒列表卡片。',
  strict: false,
  inputSchema: objectSchema({
    open: { type: 'boolean', description: 'true 只列還沒完成的' },
    show: { type: 'boolean', description: '對方想看提醒列表時給 true' },
  }),
  async run(input, context) {
    const raw = asObject(input);
    const rows = await chatReminders(context, raw.open !== false);
    if (raw.show === true) {
      const chat = await prisma.lineChat.findUnique({ where: { id: chatOf(context) }, select: { kind: true } });
      const card = chat?.kind === 'user' ? await remindersForCard({ memberId: actorOf(context).memberId as string }) : await remindersForCard({ chatId: chatOf(context) });
      context.reminderCard = { kind: 'list', ids: card.rows.map((row) => row.id) };
    }
    const chat = await prisma.lineChat.findUnique({ where: { id: chatOf(context) }, select: { id: true, kind: true } });
    return JSON.stringify({
      // The same list people see on the reminders page; give the link when someone wants to check for themselves.
      page: chat && context.origin ? liffLink(context.origin, reminderPagePath(chat)) : null,
      reminders: rows.map((row) => ({
        id: row.id,
        task: row.task,
        who: assigneeText(readAssignees(row.assignees), row.createdByName),
        when: whenText(row),
        status: REMINDER_STATUS_LABEL[row.status] ?? row.status,
        createdBy: row.createdByName,
      })),
    });
  },
};

async function ownReminder(context: AgentToolContext, id: string) {
  if (!/^[a-f0-9]{24}$/i.test(id)) throw new Error('id 不正確，先用 list_reminders 查。');
  const rows = await chatReminders(context, false);
  const reminder = rows.find((row) => row.id === id);
  if (!reminder) throw new Error('這裡找不到這個提醒，先用 list_reminders 查。');
  return reminder;
}

const closeRemindersTool: AgentTool = {
  name: 'close_reminders',
  description: '把提醒標成完成（done）、刪除（cancel）或復原（restore）。只有建立的人、負責人、幹部可以改。兩件很像、不確定是哪一件時先問。',
  strict: false,
  inputSchema: objectSchema({
    ids: { type: 'array', items: { type: 'string' }, description: '提醒 id' },
    action: { type: 'string', enum: ['done', 'cancel', 'restore'] },
  }),
  async run(input, context) {
    const actor = actorOf(context);
    const raw = asObject(input);
    const action = raw.action === 'done' || raw.action === 'restore' ? raw.action : 'cancel';
    const results = [];
    for (const id of strings(raw.ids, 20)) {
      const reminder = await ownReminder(context, id).catch((error: Error) => ({ error: error.message }));
      if ('error' in reminder) {
        results.push({ id, ok: false, reason: reminder.error });
        continue;
      }
      if (!canManage(reminder, actor)) {
        results.push({ id, task: reminder.task, ok: false, reason: '只有建立的人、負責人或幹部可以改' });
        continue;
      }
      const result = await changeReminderStatus(id, action, actor);
      results.push(result.error !== undefined ? { id, ok: false, reason: result.error } : { id, task: reminder.task, ok: true, status: REMINDER_STATUS_LABEL[result.reminder.status] });
    }
    return JSON.stringify(results);
  },
};

const updateReminderTool: AgentTool = {
  name: 'update_reminder',
  description: '修改一個提醒的事項、時間或負責人。不改的欄位給空字串（assignees 給空陣列）。時間要改時，kind 和相關日期一起給。',
  strict: false,
  inputSchema: objectSchema({
    id: { type: 'string' },
    task: { type: 'string', description: '新的事項；不改給空字串' },
    assignees: { type: 'array', items: { type: 'string' }, description: '新的負責人；不改給空陣列' },
    ...ruleProperties,
    kind: { type: 'string', enum: ['', 'before_due', 'once', 'daily', 'weekly'], description: '不改時間就給空字串' },
  }),
  async run(input, context) {
    const actor = actorOf(context);
    const raw = asObject(input);
    const reminder = await ownReminder(context, str(raw.id, 30));
    const kind = str(raw.kind, 20);
    const assignees = strings(raw.assignees);
    const result = await updateReminder(
      reminder.id,
      { task: str(raw.task, 120) || undefined, assignees: assignees.length > 0 ? assignees : undefined, rule: kind ? ruleOf(raw) : undefined },
      actor,
      context.mentions ?? [],
    );
    if (result.error !== undefined) throw new Error(result.error);
    context.reminderCard = { kind: 'list', ids: [result.reminder.id] };
    return JSON.stringify({ ok: true, task: result.reminder.task, who: assigneeText(readAssignees(result.reminder.assignees), result.reminder.createdByName), when: whenText(result.reminder) });
  },
};

export const REMINDER_TOOLS: AgentTool[] = [addRemindersTool, listRemindersTool, closeRemindersTool, updateReminderTool];
