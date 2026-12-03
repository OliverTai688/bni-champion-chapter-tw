import 'server-only';

import type { LineFlexMessage } from '@/server/line/messaging';
import type { ChainDateView, ChainGuestView, MeetingGuestList } from '@/server/a-qi/talent-chain';
import { C, clip, header, icon, liffLink, shortName, text } from '@/server/reminders/flex';

/**
 * 阿麒's talent chain cards (PRD-009 R2.1, R2.3; UIP-004). Same look as the reminder cards: one card per
 * answer, one guest per row, at most 10 rows, so the answer stays on one phone screen. Notices and the form
 * link are not on the card, only on the chain page. Built by the server from the notes, never by the model.
 */

const MAX_ROWS = 10;

function dayLabel(eventKey: string) {
  return `${Number(eventKey.slice(5, 7))}/${Number(eventKey.slice(8, 10))}`;
}

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

function dayWithWeekday(eventKey: string) {
  const date = new Date(`${eventKey}T00:00:00Z`);
  return `${dayLabel(eventKey)}（${WEEKDAYS[date.getUTCDay()]}）`;
}

/** One date's chain page, or with no date the page of every date from today on. */
export function chainPagePath(eventKey: string | null) {
  return eventKey ? `/chain/${eventKey}` : '/chain';
}

function personLabel(memberName: string | null, written: string | null) {
  if (memberName) return shortName(memberName);
  return written ? clip(written, 6) : null;
}

function meta(guest: ChainGuestView) {
  const parts: string[] = [];
  if (guest.industry) parts.push(clip(guest.industry, 14));
  const referrer = personLabel(guest.referrerMemberName, guest.referrer);
  if (referrer) parts.push(`引薦 ${referrer}`);
  const host = personLabel(guest.hostMemberName, guest.host);
  if (host) parts.push(`執事 ${host}`);
  if (guest.relationIndex || guest.joinIntent) parts.push(`關係 ${guest.relationIndex ?? '-'}・意願 ${guest.joinIntent ?? '-'}`);
  return parts.join('｜');
}

function row(guest: ChainGuestView, origin: string, eventKey: string, isNew: boolean, spellMissing = false) {
  const name: Record<string, unknown>[] = [
    { type: 'span', text: guest.guestName, weight: 'bold', color: C.ink },
  ];
  if (guest.englishName) name.push({ type: 'span', text: ` ${guest.englishName}`, size: 'xxs', color: C.sub });
  if (isNew) name.push({ type: 'span', text: '  新', size: 'xxs', color: C.teal, weight: 'bold' });
  const contents: Record<string, unknown>[] = [
    {
      type: 'box',
      layout: 'vertical',
      width: '26px',
      flex: 0,
      cornerRadius: '7px',
      backgroundColor: C.pillDate,
      paddingTop: '3px',
      paddingBottom: '3px',
      contents: [text(String(guest.number), { size: 'xxs', weight: 'bold', color: C.pillDateInk, align: 'center' })],
    },
    {
      type: 'box',
      layout: 'vertical',
      flex: 1,
      contents: [
        { type: 'text', text: guest.guestName, size: 'sm', wrap: false, contents: name },
        text(meta(guest) || '—', { size: 'xxs', color: C.sub, wrap: false }),
        // Just added: say which fields are still blank (owner: record first, fill in later).
        ...(spellMissing && guest.missing.length > 0 ? [text(`待補：${guest.missing.join('、')}`, { size: 'xxs', color: C.terra, wrap: true })] : []),
      ],
    },
  ];
  if (guest.pending) contents.push({ ...icon(origin, 'circle-alert-terra', '14px'), gravity: 'center' });
  else if (!spellMissing && guest.missing.length > 0) contents.push({ ...icon(origin, 'pencil-sub', '13px'), gravity: 'center' });
  return {
    type: 'box',
    layout: 'horizontal',
    spacing: 'sm',
    alignItems: 'center',
    paddingTop: '5px',
    paddingBottom: '5px',
    contents,
    action: { type: 'uri', label: '看細節', uri: liffLink(origin, `${chainPagePath(eventKey)}?focus=${guest.id}`) },
  };
}

function footerButton(origin: string, label: string, uri: string, dark: boolean, iconFile: string) {
  return {
    type: 'box',
    layout: 'horizontal',
    spacing: 'sm',
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    height: '38px',
    cornerRadius: '12px',
    backgroundColor: dark ? C.ink : C.card,
    borderWidth: dark ? undefined : '1px',
    borderColor: dark ? undefined : C.line,
    contents: [icon(origin, iconFile, '16px'), text(label, { size: 'sm', weight: 'bold', color: dark ? C.glyph : C.ink, flex: 0 })],
    action: { type: 'uri', label: clip(label, 20), uri },
  };
}

function updatedText(value: Date | null) {
  if (!value) return null;
  const time = new Intl.DateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
  return `最後更新 ${time.format(value)}`;
}

/**
 * kind `list`: the whole chain of a date. kind `added`: only the guests just added or changed (`ids`),
 * with their numbers in the date's chain. `say` is 阿麒's one-line answer, shown under the title.
 */
export function chainCard(view: ChainDateView, kind: 'added' | 'list', ids: string[], origin: string, say?: string | null): LineFlexMessage {
  const day = dayLabel(view.eventKey);
  const picked = kind === 'added' ? view.guests.filter((guest) => ids.includes(guest.id)) : view.guests;
  const shown = picked.slice(0, MAX_ROWS);
  const fresh = new Set(kind === 'added' ? ids : []);

  const title =
    kind === 'added' && shown.length > 0
      ? `已加入 ${day} 接龍・第 ${shown.map((guest) => guest.number).join('、')} 位`
      : `${day} 人才接龍・${view.guests.length} 位`;
  const facts = [view.hasMeeting ? null : '例會尚未建立', kind === 'added' ? `共 ${view.guests.length} 位` : updatedText(view.updatedAt)].filter(Boolean).join('｜');
  const subtitle = say?.trim() ? say.trim() : facts;

  const body: Record<string, unknown>[] = [];
  shown.forEach((guest, index) => {
    if (index > 0) body.push({ type: 'separator', color: C.line });
    body.push(row(guest, origin, view.eventKey, fresh.has(guest.id), kind === 'added'));
  });
  if (shown.length === 0) body.push(text('這天還沒有人接龍。', { size: 'xs', color: C.sub, margin: 'md' }));
  if (picked.length > shown.length) body.push(text(`還有 ${picked.length - shown.length} 位，到接龍頁看全部`, { size: 'xxs', color: C.sub, margin: 'sm' }));

  const names = picked.slice(0, 5).map((guest) => guest.guestName).join('、');
  return bubble({
    origin,
    title,
    subtitle,
    badge: kind === 'added' ? 'badge-user-plus-ochre' : 'badge-users-teal',
    body,
    footer: footerOf(origin, picked, chainPagePath(view.eventKey), kind === 'list'),
    altText: `${title}${names ? `：${names}` : ''}`,
  });
}

function footerOf(origin: string, guests: ChainGuestView[], page: string, countBlanks: boolean) {
  const footer: Record<string, unknown>[] = [];
  const pending = guests.filter((guest) => guest.pending).length;
  const blanks = guests.filter((guest) => !guest.pending && guest.missing.length > 0).length;
  const note = [pending > 0 ? `${pending} 位要確認` : null, countBlanks && blanks > 0 ? `${blanks} 位有欄位待補` : null].filter(Boolean).join('、');
  if (note) {
    footer.push({
      type: 'box',
      layout: 'horizontal',
      spacing: 'xs',
      alignItems: 'center',
      contents: [icon(origin, 'circle-alert-terra', '13px'), text(`${note}，點那一行到網站看`, { size: 'xxs', color: C.terra, flex: 1 })],
    });
  }
  footer.push({
    type: 'box',
    layout: 'horizontal',
    spacing: 'sm',
    contents: [
      footerButton(origin, '完整接龍', liffLink(origin, page), true, 'list-checks-glyph'),
      footerButton(origin, '複製接龍文字', liffLink(origin, `${page}?copy=1`), false, 'copy-ink'),
    ],
  });
  return footer;
}

function bubble(input: {
  origin: string;
  title: string;
  subtitle: string;
  badge: string;
  body: Record<string, unknown>[];
  footer: Record<string, unknown>[];
  altText: string;
}): LineFlexMessage {
  return {
    type: 'flex',
    altText: clip(input.altText, 300),
    contents: {
      type: 'bubble',
      size: 'mega',
      styles: { header: { backgroundColor: C.paper }, body: { backgroundColor: C.card }, footer: { backgroundColor: C.card } },
      header: { ...header(input.origin, input.title, input.subtitle, input.badge), paddingAll: '12px' },
      body: { type: 'box', layout: 'vertical', paddingStart: '12px', paddingEnd: '12px', paddingTop: '6px', paddingBottom: '4px', contents: input.body },
      footer: { type: 'box', layout: 'vertical', spacing: 'sm', paddingStart: '12px', paddingEnd: '12px', paddingTop: '4px', paddingBottom: '12px', contents: input.footer },
    },
  };
}

/** Rows shown on the card for every upcoming date together; the rest is on the chain page. */
const MAX_UPCOMING_ROWS = 12;

/**
 * 「@阿麒 人才接龍」: every date from today on, grouped by date, on one card (owner, 2026-12-03:
 * the chain is where future guests come from, so past dates are left out).
 */
export function upcomingChainCard(views: ChainDateView[], origin: string, say?: string | null): LineFlexMessage {
  const dated = views.filter((view) => view.guests.length > 0);
  const total = dated.reduce((sum, view) => sum + view.guests.length, 0);
  const body: Record<string, unknown>[] = [];
  let shown = 0;
  for (const view of dated) {
    const room = MAX_UPCOMING_ROWS - shown;
    if (room <= 0) break;
    body.push({
      type: 'box',
      layout: 'horizontal',
      margin: body.length > 0 ? 'md' : 'none',
      paddingTop: '4px',
      paddingBottom: '2px',
      contents: [
        text(`${dayWithWeekday(view.eventKey)}・${view.guests.length} 位`, { size: 'sm', weight: 'bold', flex: 1 }),
        ...(view.hasMeeting ? [] : [text('例會尚未建立', { size: 'xxs', color: C.sub, flex: 0, align: 'end', gravity: 'center' })]),
      ],
      action: { type: 'uri', label: '看這天', uri: liffLink(origin, chainPagePath(view.eventKey)) },
    });
    view.guests.slice(0, room).forEach((guest, index) => {
      if (index > 0) body.push({ type: 'separator', color: C.line });
      body.push(row(guest, origin, view.eventKey, false));
    });
    shown += Math.min(room, view.guests.length);
  }
  if (dated.length === 0) body.push(text('今天以後還沒有人接龍。照原本的方式在群組接龍，我會記下來。', { size: 'xs', color: C.sub, margin: 'md', wrap: true }));
  if (total > shown) body.push(text(`還有 ${total - shown} 位，到接龍頁看全部`, { size: 'xxs', color: C.sub, margin: 'sm' }));

  const days = dated.map((view) => dayLabel(view.eventKey)).join('、');
  const title = `人才接龍・${dated.length} 場 ${total} 位`;
  const subtitle = say?.trim() ? say.trim() : dated.length > 0 ? `今天以後：${days}` : '今天以後';
  return bubble({
    origin,
    title,
    subtitle,
    badge: 'badge-users-teal',
    body,
    footer: footerOf(origin, dated.flatMap((view) => view.guests), chainPagePath(null), true),
    altText: `${title}${days ? `（${days}）` : ''}`,
  });
}

/**
 * 「@阿麒 明天來賓」: one meeting's guests and their hosts (TC-006). A reply, never a push: the owner chose
 * not to spend the monthly push quota on it (2026-12-03). Guests still only in the chain say so.
 */
export function guestListCard(list: MeetingGuestList, origin: string): LineFlexMessage {
  const day = dayWithWeekday(list.eventKey);
  const shown = list.guests.slice(0, MAX_UPCOMING_ROWS);
  const body: Record<string, unknown>[] = [];
  shown.forEach((guest, index) => {
    if (index > 0) body.push({ type: 'separator', color: C.line });
    const name: Record<string, unknown>[] = [{ type: 'span', text: guest.name, weight: 'bold', color: C.ink }];
    if (guest.source === 'chain') name.push({ type: 'span', text: '  接龍', size: 'xxs', color: C.sub });
    const facts = [guest.industry ? clip(guest.industry, 16) : null, guest.referrer ? `引薦 ${shortName(guest.referrer)}` : null].filter(Boolean).join('｜');
    body.push({
      type: 'box',
      layout: 'horizontal',
      spacing: 'sm',
      alignItems: 'center',
      paddingTop: '5px',
      paddingBottom: '5px',
      contents: [
        {
          type: 'box',
          layout: 'vertical',
          width: '26px',
          flex: 0,
          cornerRadius: '7px',
          backgroundColor: C.pillDate,
          paddingTop: '3px',
          paddingBottom: '3px',
          contents: [text(String(guest.number), { size: 'xxs', weight: 'bold', color: C.pillDateInk, align: 'center' })],
        },
        {
          type: 'box',
          layout: 'vertical',
          flex: 1,
          contents: [
            { type: 'text', text: guest.name, size: 'sm', wrap: false, contents: name },
            text(facts || '—', { size: 'xxs', color: C.sub, wrap: false }),
          ],
        },
        guest.host
          ? text(`執事 ${shortName(guest.host)}`, { size: 'xs', weight: 'bold', color: C.teal, flex: 0, gravity: 'center' })
          : text('執事未定', { size: 'xs', color: C.terra, flex: 0, gravity: 'center' }),
      ],
    });
  });
  if (shown.length === 0) {
    body.push(text('這場還沒有來賓。照原本的方式在群組接龍，我會記下來。', { size: 'xs', color: C.sub, margin: 'md', wrap: true }));
  }
  if (list.guests.length > shown.length) body.push(text(`還有 ${list.guests.length - shown.length} 位，到接龍頁看全部`, { size: 'xxs', color: C.sub, margin: 'sm' }));

  const withHost = list.guests.filter((guest) => guest.host).length;
  const fromChain = list.guests.filter((guest) => guest.source === 'chain').length;
  const facts = [
    list.hasMeeting ? null : '例會尚未建立',
    list.guests.length > 0 ? `執事已排 ${withHost} 位${list.guests.length > withHost ? `、未定 ${list.guests.length - withHost} 位` : ''}` : null,
    fromChain > 0 && list.hasMeeting ? `${fromChain} 位還在接龍` : null,
  ].filter(Boolean);
  const buttons: Record<string, unknown>[] = [];
  if (list.seatMapPath) buttons.push(footerButton(origin, '座位表', liffLink(origin, list.seatMapPath), true, 'list-checks-glyph'));
  buttons.push(footerButton(origin, '完整接龍', liffLink(origin, chainPagePath(list.eventKey)), !list.seatMapPath, list.seatMapPath ? 'list-checks-ink' : 'list-checks-glyph'));

  const title = `${day}例會・來賓 ${list.guests.length} 位`;
  return bubble({
    origin,
    title,
    subtitle: facts.join('｜') || '來賓和執事',
    badge: 'badge-users-teal',
    body,
    footer: [{ type: 'box', layout: 'horizontal', spacing: 'sm', contents: buttons }],
    altText: `${title}${list.guests.length > 0 ? `：${list.guests.slice(0, 5).map((guest) => `${guest.name}（執事 ${guest.host ?? '未定'}）`).join('、')}` : ''}`,
  });
}
