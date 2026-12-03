import 'server-only';

import type { Reminder } from '@prisma/client';
import { A_QI_ADD_FRIEND_URL, LIFF_ID } from '@/lib/line-client';
import type { LineFlexMessage } from '@/server/line/messaging';
import { assigneeText, readAssignees, whenText } from '@/server/reminders/service';

/**
 * LINE cards for reminders (PRD-008 R2, ARC-011 §5). The server builds the JSON; the model never writes it.
 * Postback data: `rem:del:<id>`, `rem:undo:<id>`, `rem:done:<id>` (handled in src/server/line/events.ts).
 */

const MAX_ROWS = 10;
const MUTED = '#666666';
const WARN = '#C25E00';
const DANGER = '#B3261E';
const GOLD = '#B8860B';

export const REMINDER_POSTBACK = /^rem:(del|undo|done):([a-f0-9]{24})$/i;

/** Opens inside LINE through LIFF, so the viewer is signed in automatically. */
export function liffLink(origin: string, path: string) {
  return LIFF_ID ? `https://liff.line.me/${LIFF_ID}${path}` : `${origin}${path}`;
}

export function reminderPagePath(chat: { id: string; kind: string }) {
  return chat.kind === 'user' ? '/me/reminders' : `/reminders/${chat.id}`;
}

function textBlock(text: string, options: Record<string, unknown> = {}) {
  return { type: 'text', text: text || '—', wrap: true, size: 'xs', color: MUTED, ...options };
}

function clip(value: string, max: number) {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

type RowAction = 'delete' | 'done' | null;

function row(reminder: Reminder, action: RowAction, extra?: string) {
  const assignees = readAssignees(reminder.assignees);
  const left = [
    textBlock(clip(reminder.task, 80), { size: 'sm', weight: 'bold', color: '#111111' }),
    textBlock(`👤 ${clip(assigneeText(assignees, reminder.createdByName), 80)}`),
    textBlock(`⏰ ${whenText(reminder)}`),
    ...(reminder.note ? [textBlock(clip(reminder.note, 80))] : []),
    ...(extra ? [textBlock(extra)] : []),
    ...(reminder.needsReview.length > 0 ? [textBlock(`請確認：${clip(reminder.needsReview.join('、'), 80)}`, { color: WARN })] : []),
  ];
  const contents: Record<string, unknown>[] = [{ type: 'box', layout: 'vertical', flex: 5, spacing: 'xs', contents: left }];
  if (action) {
    const isDone = action === 'done';
    contents.push({
      type: 'text',
      text: isDone ? '完成' : '刪除',
      size: 'sm',
      weight: 'bold',
      color: isDone ? GOLD : DANGER,
      flex: 1,
      align: 'end',
      gravity: 'center',
      action: {
        type: 'postback',
        label: isDone ? '完成' : '刪除',
        data: `rem:${isDone ? 'done' : 'del'}:${reminder.id}`,
        displayText: `${isDone ? '完成' : '刪除提醒'}：${clip(reminder.task, 30)}`,
      },
    });
  }
  return { type: 'box', layout: 'horizontal', spacing: 'sm', contents };
}

function card(input: {
  title: string;
  subtitle: string;
  reminders: Reminder[];
  action: RowAction;
  buttons: Array<{ label: string; uri: string; primary?: boolean }>;
  altText: string;
  extra?: (reminder: Reminder) => string | undefined;
}): LineFlexMessage {
  const shown = input.reminders.slice(0, MAX_ROWS);
  const body: Record<string, unknown>[] = [];
  shown.forEach((reminder, index) => {
    if (index > 0) body.push({ type: 'separator' });
    body.push(row(reminder, input.action, input.extra?.(reminder)));
  });
  if (shown.length === 0) body.push(textBlock('目前沒有提醒。', { size: 'sm' }));
  if (input.reminders.length > shown.length) body.push(textBlock(`還有 ${input.reminders.length - shown.length} 件，到網站看全部。`));

  return {
    type: 'flex',
    altText: clip(input.altText, 300),
    contents: {
      type: 'bubble',
      size: 'mega',
      header: {
        type: 'box',
        layout: 'vertical',
        spacing: 'xs',
        contents: [
          { type: 'text', text: input.title, weight: 'bold', size: 'md', color: '#111111', wrap: true },
          textBlock(input.subtitle),
        ],
      },
      body: { type: 'box', layout: 'vertical', spacing: 'md', contents: body },
      footer: {
        type: 'box',
        layout: 'vertical',
        spacing: 'sm',
        contents: input.buttons.map((button) => ({
          type: 'button',
          style: button.primary ? 'primary' : 'secondary',
          color: button.primary ? '#06C755' : undefined,
          height: 'sm',
          action: { type: 'uri', label: clip(button.label, 20), uri: button.uri },
        })),
      },
    },
  };
}

function summary(reminders: Reminder[]) {
  return reminders
    .slice(0, 5)
    .map((reminder) => clip(reminder.task, 20))
    .join('、');
}

function unreachableNames(reminders: Reminder[]) {
  const names = new Set<string>();
  for (const reminder of reminders) {
    for (const person of readAssignees(reminder.assignees)) {
      if (person.matched && person.reachable !== true) names.add(person.name);
    }
  }
  return [...names];
}

/** Reply after reminders were added (PRD-008 R2.1). */
export function addedCard(reminders: Reminder[], chat: { id: string; kind: string }, origin: string) {
  const missing = unreachableNames(reminders);
  return card({
    title: `已加入 ${reminders.length} 個提醒`,
    subtitle: missing.length > 0 ? `時間到阿麒會私訊負責人。${clip(missing.join('、'), 40)} 要先加阿麒好友才收得到。` : '時間到阿麒會私訊負責人。',
    reminders,
    action: 'delete',
    altText: `已加入 ${reminders.length} 個提醒：${summary(reminders)}`,
    buttons: [
      { label: '查看全部提醒', uri: liffLink(origin, reminderPagePath(chat)), primary: true },
      ...(missing.length > 0 ? [{ label: '加阿麒好友', uri: A_QI_ADD_FRIEND_URL }] : []),
    ],
  });
}

/** 「提醒列表」: open reminders of this chat (PRD-008 R2.4). */
export function listCard(reminders: Reminder[], chat: { id: string; kind: string }, origin: string) {
  return card({
    title: chat.kind === 'user' ? '你的提醒' : '這個群組的提醒',
    subtitle: reminders.length > 0 ? `${reminders.length} 件還沒完成` : '沒有待提醒的事',
    reminders,
    action: 'delete',
    altText: reminders.length > 0 ? `提醒列表：${summary(reminders)}` : '目前沒有提醒',
    buttons: [{ label: '查看全部提醒', uri: liffLink(origin, reminderPagePath(chat)), primary: true }],
  });
}

/** The private message at reminder time (PRD-008 R3), with a 完成 button on each row. */
export function dueCard(reminders: Reminder[], chatNames: Map<string, string>, origin: string) {
  return card({
    title: `⏰ 提醒你：${reminders.length} 件事`,
    subtitle: '做完了按「完成」，就不會再提醒。',
    reminders,
    action: 'done',
    altText: `阿麒提醒你：${summary(reminders)}`,
    extra: (reminder) => `來自 ${chatNames.get(reminder.chatId) ?? '阿麒'}・${reminder.createdByName} 交代`,
    buttons: [{ label: '我的提醒', uri: liffLink(origin, '/me/reminders'), primary: true }],
  });
}
