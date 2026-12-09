// Parses the chapter's 人才接龍 (guest talent chain) as posted in LINE groups (PRD-009, ARC-012 §3).
// Pure module with no imports, so scripts/test-talent-chain.mjs runs it with plain node.
//
// What the chains look like (2026-12 observation):
//   2026.12.10 人才接龍🔥
//   姓名/專業別/引薦人/關係指數/加入意願/尋求合作
//   1. 王小美Amy/室內設計/Mecco/1/3/認識BNI與人脈交流
//   2，李大同／汽車美容／子宜／3／3／認識長冠軍
//   林小華/律師/又帆/2/1/聽簡報（已告知）：廷軒      ← purpose：host (note in brackets)
// followed by notices, a form link, and in the leaders' version a duty table and 英雄榜.

export type ChainField = 'guestName' | 'industry' | 'referrer' | 'relationIndex' | 'joinIntent' | 'purpose' | 'host';

export interface ChainEntry {
  /** 1-based line number in the message. */
  line: number;
  /** The line as written, with phone numbers and e-mail addresses removed. */
  raw: string;
  /** The number written in front of the line, if any. */
  number: number | null;
  guestName: string;
  englishName: string | null;
  industry: string | null;
  /** As written (a nickname such as 子宜 or Mecco); matching to a member happens on the server. */
  referrer: string | null;
  /** 關係指數 1–5. */
  relationIndex: number | null;
  /** 加入意願 1–5. */
  joinIntent: number | null;
  purpose: string | null;
  /** 執事, as written. */
  host: string | null;
  /** Text in brackets, and values that did not fit their column. */
  notes: string[];
  /** The line starts with ❌ (or ✖, 🚫…): the guest no longer comes. Never recorded as a guest. */
  cancelled?: boolean;
}

export interface ParsedChain {
  /** Meeting date, YYYY-MM-DD. */
  eventKey: string;
  /** header: the date was written in the title; default: the next Thursday meeting was assumed. */
  dateSource: 'header' | 'default';
  title: string | null;
  columns: ChainField[];
  columnsSource: 'header' | 'default';
  entries: ChainEntry[];
  /** Lines after the guests that are not guests (notices, duty table, 英雄榜). Shown on the chain page only. */
  footer: string[];
  links: string[];
}

export const DEFAULT_COLUMNS: ChainField[] = ['guestName', 'industry', 'referrer', 'relationIndex', 'joinIntent', 'purpose'];

const COLUMN_LABELS: Array<[RegExp, ChainField]> = [
  [/姓名|來賓|名字/, 'guestName'],
  [/專業|產業|行業/, 'industry'],
  [/引薦|邀約|邀請/, 'referrer'],
  [/關係/, 'relationIndex'],
  [/意願/, 'joinIntent'],
  [/合作|目的|來訪|需求/, 'purpose'],
  [/執事/, 'host'],
];

const COLUMN_TITLES: Record<ChainField, string> = {
  guestName: '姓名',
  industry: '專業別',
  referrer: '引薦人',
  relationIndex: '關係指數',
  joinIntent: '加入意願',
  purpose: '尋求合作',
  host: '執事',
};

const SEPARATOR = /[/／]/;
const TITLE = /(人才|來賓)\s*接龍/;
const FULL_DATE = /(\d{4})\s*[./\-年]\s*(\d{1,2})\s*[./\-月]\s*(\d{1,2})/;
const SHORT_DATE = /(?<!\d)(\d{1,2})\s*[./月]\s*(\d{1,2})(?!\d)/;
/**
 * A line holding only a date ("12/17", "2026.12.17（四）", "12月17日：") after a chain: the next date's
 * guests follow, without a title of their own (2026-12-04, 12/10 and 12/17 in one post).
 */
const DATE_ONLY =
  /^(?:\d{4}\s*[./\-年]\s*)?\d{1,2}\s*[./\-月]\s*\d{1,2}\s*日?\s*(?:[（(][^（）()]{0,4}[)）])?\s*(?:例會|來賓|人才接龍|來賓接龍|接龍)?\s*[:：]?$/;
const LEADING_NUMBER = /^\s*(\d{1,2})\s*(?:[.。、，,．)）]|\s)\s*/;
/** A cross before or after the number marks a guest who is not coming: "❌1. 艾小蓉/…" (2026-12-09). */
const CANCEL_MARK = /^\s*(?:❌|❎|✖|✗|✘|🚫)\uFE0F?\s*/u;
const URL = /https?:\/\/\S+/g;
const PHONE = /(?:\+?886[\s-]?|0)9\d{2}[\s-]?\d{3}[\s-]?\d{3}|\(?0\d{1,2}\)?[\s-]?\d{3,4}[\s-]?\d{4}/g;
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const BRACKETS = /[（(]([^（）()]*)[）)]/g;
const CJK_THEN_LATIN = /^([㐀-鿿·．]{2,6})\s*([A-Za-z][A-Za-z .'-]*)$/;
const LATIN_THEN_CJK = /^([A-Za-z][A-Za-z .'-]*?)\s*([㐀-鿿·．]{2,6})$/;
/** Lines that are only quotes or punctuation, e.g. the """ around a pasted block. */
const DECORATION = /^[\s"'“”「」『』`~\-–—_=*#.。…]*$/;

function clean(value: string) {
  return value.replace(EMAIL, '').replace(PHONE, '').replace(/\s+/g, ' ').trim();
}

/** Removes phone numbers and e-mail addresses (PRD-009 R1.7); also used for guests given to 阿麒 in words. */
export function stripContacts(value: string) {
  return clean(value);
}

function orNull(value: string | null | undefined) {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

/** Pulls bracketed text out of a value: "聽簡報（已告知）" → ["聽簡報", ["已告知"]]. */
function takeNotes(value: string | null): [string | null, string[]] {
  if (!value) return [null, []];
  const notes: string[] = [];
  const rest = value.replace(BRACKETS, (_, inner: string) => {
    if (inner.trim()) notes.push(inner.trim());
    return '';
  });
  return [orNull(rest), notes];
}

function columnsOf(line: string): ChainField[] | null {
  const parts = line.split(SEPARATOR).map((part) => part.trim()).filter(Boolean);
  if (parts.length < 3) return null;
  const columns: ChainField[] = [];
  for (const part of parts) {
    const found = COLUMN_LABELS.find(([pattern]) => pattern.test(part));
    if (!found) return null;
    columns.push(found[1]);
  }
  return columns.includes('guestName') ? columns : null;
}

/** Words of a visit purpose ("聽簡報", "認識BNI"), never part of a host's name. */
const PURPOSE_WORDS = /聽|認識|了解|瞭解|交流|簡報|合作|人脈|參觀|參加|分享|BNI|分會|拓展|尋找|資源/i;

/** A host written alone in the 執事 column: 2–4 Chinese characters (廷軒, 叢導, 小樹) or a short Latin name. */
function looksLikeName(value: string) {
  if (!value || PURPOSE_WORDS.test(value)) return false;
  return /^[\u3400-\u9fff]{2,4}$/.test(value) || /^[A-Za-z][A-Za-z .'-]{1,15}$/.test(value);
}

/** Splits "目的：執事" at the last colon. A short value with no colon in a 執事 column is the host alone. */
function purposeAndHost(value: string | null, isHostColumn: boolean): { purpose: string | null; host: string | null } {
  if (!value) return { purpose: null, host: null };
  const colon = Math.max(value.lastIndexOf('：'), value.lastIndexOf(':'));
  if (colon >= 0) {
    const host = value.slice(colon + 1).trim();
    // Only a short tail is a name; a long one is part of the sentence.
    if (host && host.replace(BRACKETS, '').trim().length <= 12) {
      return { purpose: orNull(value.slice(0, colon)), host };
    }
  }
  if (isHostColumn && looksLikeName(value.replace(BRACKETS, '').trim())) return { purpose: null, host: value };
  return { purpose: value, host: null };
}

function score(value: string | null, label: string, notes: string[]) {
  if (!value) return null;
  const match = value.match(/^\s*([1-5])\s*(?:分)?\s*$/);
  if (match) return Number(match[1]);
  notes.push(`${label}：${value}`);
  return null;
}

function splitName(value: string): { guestName: string; englishName: string | null } {
  const name = value.replace(/\s+/g, ' ').trim();
  const cjkFirst = name.match(CJK_THEN_LATIN);
  if (cjkFirst) return { guestName: cjkFirst[1], englishName: cjkFirst[2].trim() };
  const latinFirst = name.match(LATIN_THEN_CJK);
  if (latinFirst) return { guestName: latinFirst[2], englishName: latinFirst[1].trim() };
  return { guestName: name, englishName: null };
}

const isScore = (value: string | null | undefined) => /^\s*[1-5]\s*(?:分)?\s*$/.test(value ?? '');

/**
 * Cells to columns, left to right; extra cells go to the last column ("聽簡報/認識工程組"). When that
 * leaves the scores holding words but counting from the right would put numbers there, the extra
 * cells belong to 專業別 ("江小嬅/海南雞飯/健康平台/柏詠/3/3/認識BNI") or the missing one is 引薦人
 * ("劉小綾/親子藝術老師/5/1/認識BNI").
 */
function assignCells(parts: string[], columns: ChainField[]): Partial<Record<ChainField, string | null>> {
  const byLeft: Partial<Record<ChainField, string | null>> = {};
  columns.forEach((column, index) => {
    byLeft[column] = orNull(index === columns.length - 1 ? parts.slice(index).join('/') : parts[index]);
  });
  const extra = parts.length - columns.length;
  const at = columns.indexOf('industry');
  const scores = columns.filter((column) => column === 'relationIndex' || column === 'joinIntent');
  if (extra === 0 || at < 0 || scores.length === 0 || scores.every((column) => isScore(byLeft[column]))) return byLeft;
  if (scores.some((column) => columns.indexOf(column) < at)) return byLeft;

  // Up to 專業別 from the left, the rest from the right: extra cells join 專業別, missing ones are the
  // columns right after it (usually 引薦人), left blank.
  const byIndustry: Partial<Record<ChainField, string | null>> = {};
  columns.forEach((column, index) => {
    if (index < at) byIndustry[column] = orNull(parts[index]);
    else if (index === at) byIndustry[column] = orNull(parts.slice(at, at + Math.max(extra, 0) + 1).filter(Boolean).join('，'));
    else byIndustry[column] = index + extra > at ? orNull(parts[index + extra]) : null;
  });
  return scores.every((column) => isScore(byIndustry[column])) ? byIndustry : byLeft;
}

function parseEntry(rawLine: string, lineNumber: number, columns: ChainField[]): ChainEntry | null {
  if (/https?:\/\//.test(rawLine)) return null;
  const raw = clean(rawLine);
  let cancelled = false;
  const uncross = (text: string) => {
    const mark = text.match(CANCEL_MARK);
    if (!mark) return text;
    cancelled = true;
    return text.slice(mark[0].length);
  };
  const start = uncross(raw);
  const numbered = start.match(LEADING_NUMBER);
  const body = uncross(numbered ? start.slice(numbered[0].length) : start);
  const parts = body.split(SEPARATOR).map((part) => part.trim());
  if (parts.length < 3) return null;

  const values = assignCells(parts, columns);

  const [nameText, nameNotes] = takeNotes(values.guestName ?? null);
  if (!nameText || nameText.length > 30 || /^\d+$/.test(nameText)) return null;
  const notes = [...nameNotes];

  // Whatever sits in the last column may end in "：執事".
  const last = columns[columns.length - 1];
  if (last === 'purpose' || last === 'host') {
    const split = purposeAndHost(values[last] ?? null, last === 'host');
    values.purpose = split.purpose ?? (last === 'host' ? values.purpose ?? null : null);
    values.host = split.host ?? (last === 'purpose' ? values.host ?? null : null);
  }

  const [industry, industryNotes] = takeNotes(values.industry ?? null);
  const [referrer, referrerNotes] = takeNotes(values.referrer ?? null);
  const [purpose, purposeNotes] = takeNotes(values.purpose ?? null);
  const [host, hostNotes] = takeNotes(values.host ?? null);
  notes.push(...industryNotes, ...referrerNotes, ...purposeNotes, ...hostNotes);

  return {
    line: lineNumber,
    raw,
    number: numbered ? Number(numbered[1]) : null,
    ...splitName(nameText),
    industry,
    referrer,
    relationIndex: score(values.relationIndex ?? null, '關係指數', notes),
    joinIntent: score(values.joinIntent ?? null, '加入意願', notes),
    purpose,
    host,
    notes,
    ...(cancelled ? { cancelled: true } : {}),
  };
}

// ---------------------------------------------------------------------------
// Dates (Taiwan calendar days as YYYY-MM-DD; no time zone maths needed).
// ---------------------------------------------------------------------------

function toKey(year: number, month: number, day: number) {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function utcDay(key: string) {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function isRealDate(year: number, month: number, day: number) {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** A date written without a year: the first year in which it is not more than 60 days before today. */
function inferYear(month: number, day: number, today: string) {
  const base = utcDay(today);
  const earliest = base.getTime() - 60 * 86_400_000;
  for (const year of [base.getUTCFullYear(), base.getUTCFullYear() + 1]) {
    if (isRealDate(year, month, day) && Date.UTC(year, month - 1, day) >= earliest) return toKey(year, month, day);
  }
  return null;
}

/** The date written in a title line, or null. */
export function dateInTitle(line: string, today: string): string | null {
  const full = line.match(FULL_DATE);
  if (full) {
    const [year, month, day] = [Number(full[1]), Number(full[2]), Number(full[3])];
    return isRealDate(year, month, day) ? toKey(year, month, day) : null;
  }
  const short = line.match(SHORT_DATE);
  if (short) {
    const [month, day] = [Number(short[1]), Number(short[2])];
    return month >= 1 && month <= 12 ? inferYear(month, day, today) : null;
  }
  return null;
}

/** The first Thursday after today. On a Thursday that is next week's: the meeting is in the morning. */
export function nextMeetingDate(today: string, weekday = 4): string {
  const date = utcDay(today);
  do {
    date.setUTCDate(date.getUTCDate() + 1);
  } while (date.getUTCDay() !== weekday);
  return toKey(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

// ---------------------------------------------------------------------------
// Parsing a message
// ---------------------------------------------------------------------------

interface Block {
  title: string | null;
  columns: ChainField[] | null;
  entries: Array<{ text: string; line: number }>;
  after: Array<{ text: string; line: number }>;
}

/** Splits a message into chains: each title line starts a new one. No dates yet, so it is cheap to call. */
function scan(text: string): Block[] {
  const blocks: Block[] = [];
  let current: Block | null = null;
  const lines = text.split(/\r?\n/);

  lines.forEach((rawLine, index) => {
    const line = rawLine.trim();
    const lineNumber = index + 1;
    if (!line || DECORATION.test(line)) return;

    if (TITLE.test(line) && !SEPARATOR.test(line.replace(FULL_DATE, '').replace(SHORT_DATE, ''))) {
      current = { title: line, columns: null, entries: [], after: [] };
      blocks.push(current);
      return;
    }
    if (DATE_ONLY.test(line)) {
      const previous: Block | null = current;
      current = { title: line, columns: previous?.columns ?? null, entries: [], after: [] };
      blocks.push(current);
      return;
    }
    const columns = columnsOf(line);
    if (columns) {
      if (!current || current.columns || current.entries.length > 0) {
        current = { title: null, columns, entries: [], after: [] };
        blocks.push(current);
      } else {
        current.columns = columns;
      }
      return;
    }
    if (!current) return; // chatter before the first chain
    const block: Block = current;
    // Guests can also follow the notices: people copy the whole post and add their line at the very end.
    if (parseEntry(line, lineNumber, block.columns ?? DEFAULT_COLUMNS)) {
      block.entries.push({ text: line, line: lineNumber });
    } else if (block.entries.length > 0) {
      block.after.push({ text: line, line: lineNumber });
    }
  });

  return blocks.filter((block) => block.entries.length > 0);
}

/** Cheap check for the webhook: does this message contain a talent chain with at least one guest? */
export function looksLikeTalentChain(text: string): boolean {
  if (!text || (!TITLE.test(text) && !/姓名|來賓/.test(text))) return false;
  return scan(text).length > 0;
}

/**
 * Every talent chain in one message. `today` is the Taiwan date (YYYY-MM-DD) the message was sent,
 * used for titles without a year or without a date.
 */
export function parseTalentChains(text: string, options: { today: string }): ParsedChain[] {
  return scan(text).map((block) => {
    const written = block.title ? dateInTitle(block.title, options.today) : null;
    const columns = block.columns ?? DEFAULT_COLUMNS;
    const footer: string[] = [];
    const links: string[] = [];
    for (const { text: line } of block.after) {
      const found = line.match(URL);
      if (found) links.push(...found);
      const rest = clean(line.replace(URL, ''));
      if (rest && !DECORATION.test(rest) && !isRequestToAQi(rest)) footer.push(rest);
    }
    return {
      eventKey: written ?? nextMeetingDate(options.today),
      dateSource: written ? 'header' : 'default',
      title: block.title ? clean(block.title.replace(/@\S*阿麒\S*/g, '')) : null,
      columns,
      columnsSource: block.columns ? 'header' : 'default',
      entries: block.entries
        .map(({ text: line, line: lineNumber }) => parseEntry(line, lineNumber, columns))
        .filter((entry): entry is ChainEntry => entry !== null),
      footer,
      links,
    };
  });
}

// ---------------------------------------------------------------------------
// Merging a new post into what is already recorded for that date
// ---------------------------------------------------------------------------

/** One key per guest per date: Chinese name without spaces, else the English name in lower case. */
export function guestKey(entry: Pick<ChainEntry, 'guestName' | 'englishName'>): string {
  const name = entry.guestName.normalize('NFKC').replace(/\s+/g, '');
  if (/[㐀-鿿]/.test(name)) return name.replace(/[A-Za-z .'-]+/g, '');
  return (entry.englishName ?? name).normalize('NFKC').replace(/\s+/g, '').toLowerCase();
}

const MERGE_FIELDS = ['englishName', 'industry', 'referrer', 'relationIndex', 'joinIntent', 'purpose', 'host'] as const;
type MergeField = (typeof MERGE_FIELDS)[number];

export interface ChainUpdate {
  key: string;
  before: ChainEntry;
  after: ChainEntry;
  changes: Array<MergeField | 'notes'>;
}

export interface ChainConflict {
  key: string;
  /** referrer: a different referrer than recorded; duplicate: the same guest twice in one post. */
  reason: 'referrer' | 'duplicate';
  existing: string | null;
  incoming: string | null;
}

export interface ChainMerge {
  added: ChainEntry[];
  updated: ChainUpdate[];
  unchanged: ChainEntry[];
  conflicts: ChainConflict[];
  /** Recorded guests the post marks ❌. A ❌ line for an unknown guest is ignored. */
  cancelled: ChainEntry[];
}

function same(a: string | number | null, b: string | number | null) {
  if (typeof a === 'string' && typeof b === 'string') return a.normalize('NFKC').trim() === b.normalize('NFKC').trim();
  return a === b;
}

/**
 * Merges a new post into the guests already recorded for one date. Blank fields never erase a value, and a
 * guest missing from the new post stays (people often post only their own line). A different referrer is a
 * conflict for a leader to decide, not an overwrite.
 */
export function mergeChainEntries(existing: ChainEntry[], incoming: ChainEntry[]): ChainMerge {
  const known = new Map(existing.map((entry) => [guestKey(entry), entry]));
  const seen = new Set<string>();
  const result: ChainMerge = { added: [], updated: [], unchanged: [], conflicts: [], cancelled: [] };

  for (const entry of incoming) {
    const key = guestKey(entry);
    if (seen.has(key)) {
      result.conflicts.push({ key, reason: 'duplicate', existing: entry.guestName, incoming: entry.raw });
      continue;
    }
    seen.add(key);
    const before = known.get(key);
    if (entry.cancelled) {
      if (before) result.cancelled.push(before);
      continue;
    }
    if (!before) {
      result.added.push(entry);
      continue;
    }
    const after: ChainEntry = { ...before, notes: [...before.notes] };
    const changes: Array<MergeField | 'notes'> = [];
    for (const field of MERGE_FIELDS) {
      const next = entry[field];
      const previous = before[field];
      if (next === null || same(previous, next)) continue;
      if (field === 'referrer' && previous !== null) {
        result.conflicts.push({ key, reason: 'referrer', existing: previous as string, incoming: next as string });
        continue;
      }
      (after as unknown as Record<MergeField, string | number | null>)[field] = next;
      changes.push(field);
    }
    for (const note of entry.notes) {
      if (!after.notes.includes(note)) {
        after.notes.push(note);
        if (!changes.includes('notes')) changes.push('notes');
      }
    }
    if (changes.length > 0) result.updated.push({ key, before, after, changes });
    else result.unchanged.push(before);
  }
  return result;
}

// ---------------------------------------------------------------------------
// Back to the chat format ("複製成接龍文字")
// ---------------------------------------------------------------------------

/** The chain as the group writes it, numbered from 1, ready to paste back into LINE. */
/**
 * A line someone wrote to 阿麒 after the chain ("在這邊，幫我整理成簡易了解的版本"), not a notice for the
 * group. Left out of the notices so 複製接龍文字 only has what the group's chain has.
 */
const REQUEST_TO_A_QI = /阿麒|幫我|麻煩你|請你|你可以|可否|可以幫|整理成|統整/;

export function isRequestToAQi(line: string) {
  return REQUEST_TO_A_QI.test(line);
}

/** The notices that follow a chain (問卷, 行前通知), without lines addressed to 阿麒. */
export function chainNotices(lines: string[]) {
  return lines.filter((line) => line.trim() && !isRequestToAQi(line));
}

/**
 * The notices and form every chain in the group ends with (owner, 2026-12-04). Used when the chain
 * 阿麒 holds has none of its own, such as a guest added through 阿麒 before anyone posted the chain.
 */
export const CHAIN_NOTICES = [
  '太重要‼️請注意⚠️',
  '1。請給來賓填寫以下問卷填寫，填完之後請回覆副主席，感謝',
  '2。前一天請給來賓行前通知（在記事本裡面）',
];
export const CHAIN_FORM_LINK = 'https://forms.gle/4Q72NPfVdeVX7QQC8';

/** The lines after the guests: the group's own notices and links, else the usual ones. */
export function chainFooter(notices?: string[], links?: string[]): string[] {
  const ownNotices = chainNotices(notices ?? []);
  const ownLinks = (links ?? []).filter((link) => link.trim());
  const lines = ownNotices.length > 0 ? ownNotices : CHAIN_NOTICES;
  const urls = ownLinks.length > 0 ? ownLinks : [CHAIN_FORM_LINK];
  return [...lines, '', ...urls];
}

/**
 * The chain in the group's own template, ready to paste into LINE: title, column list, the guests
 * numbered from 1, then the notices and, after a blank line, the form link (owner, 2026-12-03).
 * `footer: false` leaves the notices out, for a copy of several dates that ends with them once.
 */
export function formatChain(chain: {
  eventKey: string;
  entries: ChainEntry[];
  notices?: string[];
  links?: string[];
  footer?: boolean;
}): string {
  const [year, month, day] = chain.eventKey.split('-').map(Number);
  const header = DEFAULT_COLUMNS.map((column) => COLUMN_TITLES[column]).join('/');
  const rows = chain.entries.map((entry, index) => {
    const name = `${entry.guestName}${entry.englishName ?? ''}`;
    const purpose = `${entry.purpose ?? ''}${entry.host ? `：${entry.host}` : ''}`;
    const notes = entry.notes.filter((note) => !/^(關係指數|加入意願)：/.test(note)).map((note) => `（${note}）`).join('');
    const cells = [name, entry.industry, entry.referrer, entry.relationIndex, entry.joinIntent, `${purpose}${notes}`];
    return `${index + 1}. ${cells.map((cell) => (cell === null || cell === undefined ? '' : String(cell))).join('/')}`;
  });
  return [
    `${year}.${month}.${day} 人才接龍🔥`,
    header,
    '',
    ...rows,
    ...(chain.footer === false ? [] : ['', ...chainFooter(chain.notices, chain.links)]),
  ].join('\n');
}

/**
 * Several dates in one post, the group's pattern (owner, 2026-12-04): the first date's title and
 * column list with its guests, each later date under a bare "12/17" line with its guests numbered from
 * 1, then the notices and the form link once at the end. Only the guest lines are tidied. The notices
 * are the first date's own, else a later date's, else the usual ones. parseTalentChains reads it back.
 */
export function formatChains(chains: Array<{ eventKey: string; entries: ChainEntry[]; notices?: string[]; links?: string[] }>): string {
  const dates = chains.filter((chain) => chain.entries.length > 0);
  if (dates.length === 0) return '';
  const [first, ...later] = dates;
  const hasOwn = (chain: (typeof dates)[number]) => chainNotices(chain.notices ?? []).length > 0 || (chain.links ?? []).length > 0;
  const notices = dates.find(hasOwn);
  const blocks = [formatChain({ ...first, footer: false })];
  for (const chain of later) {
    const [, month, day] = chain.eventKey.split('-').map(Number);
    const rows = formatChain({ ...chain, footer: false }).split('\n').slice(3);
    blocks.push([`${month}/${day}`, ...rows].join('\n'));
  }
  blocks.push(chainFooter(notices?.notices, notices?.links).join('\n'));
  return blocks.join('\n\n');
}

// ---------------------------------------------------------------------------
// "@阿麒 人才接龍": a request to see the chain, answered without AI (PRD-009 R2.3)
// ---------------------------------------------------------------------------

const CHAIN_REQUEST =
  /^(?:請|幫我|麻煩)?(?:看|看一下|查|查看|列出|顯示|給我看|有哪些)?(?:目前|現在|最新|之後|未來|接下來|所有|全部)?的?(?:(\d{1,2})[/.月](\d{1,2})日?)?的?(?:人才|來賓)?接龍(?:名單|列表|清單)?(?:有哪些|有什麼|有誰)?(?:嗎|呢)?$/u;

/**
 * Whether a message only asks to see the talent chain: "人才接龍", "接龍名單", "12/10 接龍".
 * Returns the date asked for, or null for "every date from today on"; undefined when it is not such a request
 * (for example "幫我接龍 12/17 來賓 …", which is a guest for 阿麒 to record).
 */
export function chainRequest(text: string, today: string): { eventKey: string | null } | undefined {
  const plain = text
    .replace(/@\S*阿麒\S*/g, '')
    .replace(/\p{Extended_Pictographic}|️/gu, '')
    .replace(/\s+/g, '')
    .replace(/[?？!！。~～]+$/u, '');
  if (!plain || plain.length > 24) return undefined;
  const match = plain.match(CHAIN_REQUEST);
  if (!match) return undefined;
  if (!match[1]) return { eventKey: null };
  const month = Number(match[1]);
  const day = Number(match[2]);
  if (month < 1 || month > 12) return undefined;
  const eventKey = inferYear(month, day, today);
  return eventKey ? { eventKey } : undefined;
}

// ---------------------------------------------------------------------------
// "@阿麒 明天來賓": a meeting's guests and their hosts, answered without AI (TC-006)
// ---------------------------------------------------------------------------

const GUEST_LIST_REQUEST =
  /^(?:請|幫我|麻煩)?(?:看|看一下|查|查看|列出|顯示|給我看)?(明天|今天|這週|本週|下週)?的?(?:(\d{1,2})[/.月](\d{1,2})日?)?的?(?:例會)?的?(?:來賓(?:和執事|跟執事|與執事|執事)?|執事(?:和來賓|跟來賓|與來賓)?)(?:名單|列表|清單|安排)?(?:有誰|有哪些|是誰)?(?:嗎|呢)?$/u;

function addDaysKey(dateKey: string, days: number) {
  const date = utcDay(dateKey);
  date.setUTCDate(date.getUTCDate() + days);
  return toKey(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

/** The meeting on or after `today` (meetings are on Thursdays). */
export function meetingOnOrAfter(today: string, weekday = 4): string {
  return utcDay(today).getUTCDay() === weekday ? today : nextMeetingDate(today, weekday);
}

/**
 * Whether a message only asks for a meeting's guests and hosts: "明天來賓", "這週的來賓和執事",
 * "12/10 來賓". Returns the meeting date; undefined when it is not such a request. "來賓接龍" is the
 * chain (chainRequest), and a guest being added ("幫我接龍 12/17 來賓 …") is neither.
 */
export function guestListRequest(text: string, today: string): { eventKey: string } | undefined {
  const plain = text
    .replace(/@\S*阿麒\S*/g, '')
    .replace(/\p{Extended_Pictographic}|️/gu, '')
    .replace(/\s+/g, '')
    .replace(/[?？!！。~～]+$/u, '');
  if (!plain || plain.length > 24) return undefined;
  const match = plain.match(GUEST_LIST_REQUEST);
  if (!match) return undefined;
  const [, word, month, day] = match;
  if (month) {
    if (Number(month) < 1 || Number(month) > 12) return undefined;
    const eventKey = inferYear(Number(month), Number(day), today);
    return eventKey ? { eventKey } : undefined;
  }
  if (word === '今天') return { eventKey: today };
  if (word === '明天') return { eventKey: addDaysKey(today, 1) };
  if (word === '下週') return { eventKey: addDaysKey(meetingOnOrAfter(today), 7) };
  return { eventKey: meetingOnOrAfter(today) };
}
