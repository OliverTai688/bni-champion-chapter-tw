import 'server-only';

import type { Reminder } from '@prisma/client';
import { A_QI_ADD_FRIEND_URL, LIFF_ID } from '@/lib/line-client';
import type { LineFlexMessage, LineQuickReplyItem, LineTextMessage } from '@/server/line/messaging';
import { REMINDER_STATUS_LABEL, assigneeText, isOpen, readAssignees, readRule, whenText } from '@/server/reminders/service';
import { formatSlot, taipeiParts } from '@/lib/reminders/schedule';

/**
 * 阿麒's reminder cards (PRD-008 R2, RM-006, UIP-003). One card per answer, one line per reminder, so a
 * reply fits on one phone screen. Colours come from 阿麒's rich menu; icons are Lucide icons rendered to
 * PNG by scripts/build-line-icons.mjs (Flex cannot show SVG). The server builds the JSON, never the model.
 *
 * Tapping a row opens the reminder on the website (LIFF, `?focus=<id>`), so nothing is posted in a group
 * (owner, 2026-12-03: no chat clutter). Only the private reminder card keeps a postback: its 完成 tick
 * (`rem:done:<id>`), whose short reply stays in the person's own chat. Older cards may still send
 * `rem:menu` / `rem:del` / `rem:undo`; src/server/line/events.ts keeps handling them.
 */

const MAX_ROWS = 8;

export const C = {
  paper: '#F6EFDF',
  card: '#FBF7EE',
  ink: '#45352A',
  sub: '#88775B',
  line: '#E2D3AE',
  terra: '#C46A47',
  teal: '#6F9894',
  pillDate: '#F1E4C6',
  pillDateInk: '#7A5A1E',
  pillDaily: '#E4EEEC',
  pillDailyInk: '#4F7774',
  pillDone: '#ECE7DC',
  pillDoneInk: '#9A8E78',
  glyph: '#FEFAEF',
};

export const REMINDER_POSTBACK = /^rem:(menu|del|undo|done):([a-f0-9]{24})$/i;

/** Opens inside LINE through LIFF, so the viewer is signed in automatically. */
export function liffLink(origin: string, path: string) {
  return LIFF_ID ? `https://liff.line.me/${LIFF_ID}${path}` : `${origin}${path}`;
}

export function reminderPagePath(chat: { id: string; kind: string }) {
  return chat.kind === 'user' ? '/me/reminders' : `/reminders/${chat.id}`;
}

/** Images must be https; LINE fetches them from the site. */
function asset(origin: string, file: string) {
  return `${origin.replace(/^http:\/\//, 'https://')}/line/${file}`;
}

export function clip(value: string, max: number) {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

/** 「陳泓睿」→「泓睿」; other names stay, cut short. */
export function shortName(name: string) {
  return /^[一-鿿]{3}$/.test(name) ? name.slice(1) : clip(name, 6);
}

function whoShort(reminder: Reminder) {
  const people = readAssignees(reminder.assignees);
  if (people.length === 0) return shortName(reminder.createdByName);
  return people.length === 1 ? shortName(people[0].name) : `${shortName(people[0].name)}+${people.length - 1}`;
}

function needsLook(reminder: Reminder) {
  if (!isOpen(reminder.status)) return false;
  return reminder.needsReview.length > 0 || readAssignees(reminder.assignees).some((person) => !person.matched || !person.lineUserId || person.reachable === false);
}

/** The date pill: next reminder day, 「每天」 for daily ones. */
function pill(reminder: Reminder) {
  if (!isOpen(reminder.status)) return { label: REMINDER_STATUS_LABEL[reminder.status] ?? '—', bg: C.pillDone, ink: C.pillDoneInk };
  const rule = readRule(reminder.rule);
  if (rule.kind === 'daily') return { label: '每天', bg: C.pillDaily, ink: C.pillDailyInk };
  if (rule.kind === 'weekly') return { label: '每週', bg: C.pillDaily, ink: C.pillDailyInk };
  const when = reminder.nextRemindAt ?? null;
  const key = when ? taipeiParts(when).dateKey : (reminder.dueOn ?? null);
  const label = key ? `${Number(key.slice(5, 7))}/${Number(key.slice(8, 10))}` : '—';
  return { label, bg: C.pillDate, ink: C.pillDateInk };
}

export function text(value: string, options: Record<string, unknown> = {}) {
  return { type: 'text', text: value || '—', size: 'sm', color: C.ink, ...options };
}

export function icon(origin: string, file: string, size: string) {
  return { type: 'image', url: asset(origin, `icons/${file}.png`), size, aspectMode: 'fit', aspectRatio: '1:1', flex: 0 };
}

function row(reminder: Reminder, origin: string, pagePath: string) {
  const date = pill(reminder);
  const contents: Record<string, unknown>[] = [
    {
      type: 'box',
      layout: 'vertical',
      width: '42px',
      flex: 0,
      cornerRadius: '7px',
      backgroundColor: date.bg,
      paddingTop: '3px',
      paddingBottom: '3px',
      contents: [text(date.label, { size: 'xxs', weight: 'bold', color: date.ink, align: 'center' })],
    },
    text(reminder.task, { flex: 1, gravity: 'center', wrap: false, color: isOpen(reminder.status) ? C.ink : C.sub }),
    text(whoShort(reminder), { size: 'xxs', color: C.sub, flex: 0, gravity: 'center', align: 'end' }),
  ];
  if (needsLook(reminder)) contents.push({ ...icon(origin, 'circle-alert-terra', '14px'), gravity: 'center' });
  return {
    type: 'box',
    layout: 'horizontal',
    spacing: 'sm',
    alignItems: 'center',
    paddingTop: '5px',
    paddingBottom: '5px',
    contents,
    action: { type: 'uri', label: '看細節', uri: liffLink(origin, `${pagePath}?focus=${reminder.id}`) },
  };
}

export function header(origin: string, title: string, subtitle: string, badge: string | null) {
  const picture = badge
    ? { ...icon(origin, badge, '38px') }
    : {
        type: 'box',
        layout: 'vertical',
        width: '38px',
        height: '38px',
        flex: 0,
        cornerRadius: '19px',
        borderWidth: '2px',
        borderColor: C.teal,
        contents: [{ type: 'image', url: asset(origin, 'a-qi-avatar.png'), size: 'full', aspectMode: 'cover', aspectRatio: '1:1' }],
      };
  return {
    type: 'box',
    layout: 'horizontal',
    spacing: 'md',
    alignItems: 'center',
    backgroundColor: C.paper,
    paddingAll: '12px',
    contents: [
      picture,
      {
        type: 'box',
        layout: 'vertical',
        flex: 1,
        contents: [
          text(clip(title, 30), { size: 'md', weight: 'bold' }),
          text(clip(subtitle, 70), { size: 'xxs', color: C.sub, wrap: true, maxLines: 2 }),
        ],
      },
    ],
  };
}

function button(origin: string, label: string, uri: string, dark: boolean) {
  return {
    type: 'box',
    layout: 'horizontal',
    spacing: 'sm',
    justifyContent: 'center',
    alignItems: 'center',
    height: '38px',
    cornerRadius: '12px',
    backgroundColor: dark ? C.ink : C.card,
    borderWidth: dark ? undefined : '1px',
    borderColor: dark ? undefined : C.line,
    contents: [
      icon(origin, dark ? 'list-checks-glyph' : 'list-checks-ink', '16px'),
      text(label, { size: 'sm', weight: 'bold', color: dark ? C.glyph : C.ink, flex: 0 }),
    ],
    action: { type: 'uri', label: clip(label, 20), uri },
  };
}

function table(input: {
  origin: string;
  pagePath: string;
  title: string;
  subtitle: string;
  badge: string | null;
  reminders: Reminder[];
  note: string | null;
  button: { label: string; uri: string; dark: boolean };
  altText: string;
}): LineFlexMessage {
  const shown = input.reminders.slice(0, MAX_ROWS);
  const body: Record<string, unknown>[] = [];
  shown.forEach((reminder, index) => {
    if (index > 0) body.push({ type: 'separator', color: C.line });
    body.push(row(reminder, input.origin, input.pagePath));
  });
  if (shown.length === 0) body.push(text('目前沒有待提醒的事。', { size: 'xs', color: C.sub, margin: 'md' }));
  if (input.reminders.length > shown.length) {
    body.push(text(`還有 ${input.reminders.length - shown.length} 件，到網站看全部`, { size: 'xxs', color: C.sub, margin: 'sm' }));
  }
  const footer: Record<string, unknown>[] = [];
  if (input.note) {
    footer.push({
      type: 'box',
      layout: 'horizontal',
      spacing: 'xs',
      alignItems: 'center',
      contents: [icon(input.origin, 'circle-alert-terra', '13px'), text(input.note, { size: 'xxs', color: C.terra, flex: 1 })],
    });
  }
  footer.push(button(input.origin, input.button.label, input.button.uri, input.button.dark));

  return {
    type: 'flex',
    altText: clip(input.altText, 300),
    contents: {
      type: 'bubble',
      size: 'mega',
      styles: { header: { backgroundColor: C.paper }, body: { backgroundColor: C.card }, footer: { backgroundColor: C.card } },
      header: { ...header(input.origin, input.title, input.subtitle, input.badge), paddingAll: '12px' },
      body: { type: 'box', layout: 'vertical', paddingStart: '12px', paddingEnd: '12px', paddingTop: '6px', paddingBottom: '4px', contents: body },
      footer: { type: 'box', layout: 'vertical', spacing: 'sm', paddingStart: '12px', paddingEnd: '12px', paddingTop: '4px', paddingBottom: '12px', contents: footer },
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
      if (person.matched && (!person.lineUserId || person.reachable === false)) names.add(shortName(person.name));
    }
  }
  return [...names];
}

function lookNote(reminders: Reminder[]) {
  const count = reminders.filter(needsLook).length;
  return count > 0 ? `${count} 件要確認，點那一行到網站看` : null;
}

/** Reply after reminders were added (PRD-008 R2.1). `say` is 阿麒's one-line answer. */
export function addedCard(reminders: Reminder[], chat: { id: string; kind: string }, origin: string, say?: string | null) {
  const missing = unreachableNames(reminders);
  const fallback = missing.length > 0 ? `時間到我會私訊負責人。${missing.join('、')}還收不到，請先加我好友。` : '時間到我會私訊負責人。';
  return table({
    origin,
    pagePath: reminderPagePath(chat),
    title: `已加入 ${reminders.length} 個提醒`,
    subtitle: say?.trim() ? say : fallback,
    badge: null,
    reminders,
    note: lookNote(reminders),
    button: { label: '查看全部／管理', uri: liffLink(origin, reminderPagePath(chat)), dark: true },
    altText: `已加入 ${reminders.length} 個提醒：${summary(reminders)}`,
  });
}

/** 「提醒列表」: open reminders of this chat (PRD-008 R2.4). */
export function listCard(reminders: Reminder[], chat: { id: string; kind: string }, origin: string, say?: string | null) {
  const open = reminders.filter((reminder) => isOpen(reminder.status)).length;
  const done = reminders.length - open;
  const status = open > 0 ? `${open} 件待提醒${done > 0 ? `・${done} 件最近已提醒` : ''}・點一行到網站看` : done > 0 ? `沒有待提醒的事・最近已提醒 ${done} 件` : '沒有待提醒的事';
  return table({
    origin,
    pagePath: reminderPagePath(chat),
    title: chat.kind === 'user' ? '你的提醒' : '這個群組的提醒',
    subtitle: say?.trim() ? say : status,
    badge: null,
    reminders,
    note: lookNote(reminders),
    button: { label: '查看全部／管理', uri: liffLink(origin, reminderPagePath(chat)), dark: true },
    altText: reminders.length > 0 ? `提醒列表：${summary(reminders)}` : '目前沒有提醒',
  });
}

/** The private message at reminder time (PRD-008 R3): task and where it came from, with a 完成 tick per row. */
export function dueCard(reminders: Reminder[], chatNames: Map<string, string>, origin: string, now = new Date()): LineFlexMessage {
  const shown = reminders.slice(0, MAX_ROWS);
  const body: Record<string, unknown>[] = [];
  shown.forEach((reminder, index) => {
    if (index > 0) body.push({ type: 'separator', color: C.line });
    const due = reminder.dueOn ? `${Number(reminder.dueOn.slice(5, 7))}/${Number(reminder.dueOn.slice(8, 10))} 截止` : null;
    const meta = [chatNames.get(reminder.chatId) ?? '阿麒', `${shortName(reminder.createdByName)}交代`, due].filter(Boolean).join('・');
    body.push({
      type: 'box',
      layout: 'horizontal',
      spacing: 'sm',
      alignItems: 'center',
      paddingTop: '6px',
      paddingBottom: '6px',
      action: { type: 'uri', label: '看細節', uri: liffLink(origin, `/me/reminders?focus=${reminder.id}`) },
      contents: [
        { ...icon(origin, 'clock-terra', '14px'), gravity: 'center' },
        {
          type: 'box',
          layout: 'vertical',
          flex: 1,
          contents: [text(reminder.task, { wrap: false }), text(meta, { size: 'xxs', color: C.sub, wrap: false })],
        },
        {
          type: 'box',
          layout: 'vertical',
          flex: 0,
          width: '30px',
          alignItems: 'flex-end',
          action: { type: 'postback', label: '完成', data: `rem:done:${reminder.id}` },
          contents: [icon(origin, 'circle-check-teal', '22px')],
        },
      ],
    });
  });
  if (reminders.length > shown.length) body.push(text(`還有 ${reminders.length - shown.length} 件，到「我的提醒」看`, { size: 'xxs', color: C.sub, margin: 'sm' }));
  const today = formatSlot(now).split(' ')[0];

  return {
    type: 'flex',
    altText: clip(`阿麒提醒你：${summary(reminders)}`, 300),
    contents: {
      type: 'bubble',
      size: 'mega',
      styles: { header: { backgroundColor: C.paper }, body: { backgroundColor: C.card }, footer: { backgroundColor: C.card } },
      header: header(origin, `今天有 ${reminders.length} 件事`, `${today}・做完了按右邊的勾`, 'badge-bell-terra'),
      body: { type: 'box', layout: 'vertical', paddingStart: '12px', paddingEnd: '12px', paddingTop: '6px', paddingBottom: '4px', contents: body },
      footer: {
        type: 'box',
        layout: 'vertical',
        paddingStart: '12px',
        paddingEnd: '12px',
        paddingTop: '4px',
        paddingBottom: '12px',
        contents: [button(origin, '我的提醒', liffLink(origin, '/me/reminders'), false)],
      },
    },
  };
}

function quickItem(origin: string, iconFile: string, label: string, action: LineQuickReplyItem['action']): LineQuickReplyItem {
  return { type: 'action', imageUrl: asset(origin, `icons/${iconFile}.png`), action: { ...action, label } } as LineQuickReplyItem;
}

/** Tapping a row: the whole reminder in a short text, with 完成／刪除／改時間 as quick replies (they vanish after use). */
export function detailMessage(reminder: Reminder, origin: string, open: boolean): LineTextMessage {
  const people = readAssignees(reminder.assignees);
  const lines = [
    reminder.task,
    `負責：${assigneeText(people, reminder.createdByName)}`,
    `提醒：${whenText(reminder)}`,
    reminder.note ? `備註：${reminder.note}` : null,
    reminder.needsReview.length > 0 ? `要確認：${reminder.needsReview.join('、')}` : null,
    people.some((person) => person.matched && (!person.lineUserId || person.reachable === false))
      ? '還收不到的人，請先加阿麒好友，並用 LINE 登入網站選自己的名字。'
      : null,
  ].filter(Boolean);
  const items: LineQuickReplyItem[] = open
    ? [
        quickItem(origin, 'circle-check-teal', '完成', { type: 'postback', label: '完成', data: `rem:done:${reminder.id}` }),
        quickItem(origin, 'trash-terra', '刪除', { type: 'postback', label: '刪除', data: `rem:del:${reminder.id}` }),
        quickItem(origin, 'pencil-sub', '改時間', { type: 'uri', label: '改時間', uri: liffLink(origin, `/reminders/${reminder.chatId}`) }),
      ]
    : [quickItem(origin, 'rotate-teal', '復原', { type: 'postback', label: '復原', data: `rem:undo:${reminder.id}` })];
  if (people.some((person) => person.matched && person.reachable === false)) {
    items.push(quickItem(origin, 'user-plus-ochre', '加阿麒好友', { type: 'uri', label: '加阿麒好友', uri: A_QI_ADD_FRIEND_URL }));
  }
  return { type: 'text', text: lines.join('\n'), quickReply: { items } };
}

/** Short confirmation after a button, with 復原 as a quick reply when something was deleted. */
export function doneMessage(value: string, origin: string, undoId?: string): LineTextMessage {
  return undoId
    ? { type: 'text', text: value, quickReply: { items: [quickItem(origin, 'rotate-teal', '復原', { type: 'postback', label: '復原', data: `rem:undo:${undoId}` })] } }
    : { type: 'text', text: value };
}
