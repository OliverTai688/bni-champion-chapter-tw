// Reads a meeting's 值日生／音控／攝影 and 英雄榜 from group posts, so 阿麒 can seat them without being told.
// Pure module with no imports, so scripts/test-talent-chain.mjs runs it with plain node.
//
// What the posts look like (2026-12 observation):
//   資訊組:  "12/10\n值日生 @Johnson🌾 \n音控 @Max \n攝影 @風來の… \n再麻煩各位唷"
//   接龍後面: "日期   值日生   音控   攝影\n12/3   子郁  振綱   政諺"
//   英雄榜:  "12/10英雄榜\n家均👉宇星👉孟婷👉又帆\n睿紳👉建豐👉泓睿\n提醒於30秒簡報前…"

export type DutyRole = 'duty' | 'sound' | 'photo';
export type DutyNames = Partial<Record<DutyRole, string[]>>;

const ROLE_WORDS: Array<[RegExp, DutyRole]> = [
  [/值日生|值日/, 'duty'],
  [/音控|聲控/, 'sound'],
  [/攝影師|攝影/, 'photo'],
];
const ANY_ROLE = /值日生|值日|音控|聲控|攝影師|攝影/g;
const ARROW = /👉|➡️|➡|→|>|＞/;
/** Words after the names: "再麻煩各位唷", "謝謝". */
const CLOSING = /\s*(?:再?麻煩|謝謝|感謝|辛苦|拜託|請準時|提醒).*$/;

function monthDay(eventKey: string): [number, number] {
  const [, month, day] = eventKey.split('-').map(Number);
  return [month, day];
}

/** The month/day pairs written in a line: 12/10, 12.10, 12月10日, 2026.12.10, 1210. */
export function datesInLine(line: string): Array<[number, number]> {
  const found: Array<[number, number]> = [];
  let rest = line.normalize('NFKC');
  rest = rest.replace(/(\d{4})\s*[./\-年]\s*(\d{1,2})\s*[./\-月]\s*(\d{1,2})/g, (_, _year, month: string, day: string) => {
    found.push([Number(month), Number(day)]);
    return ' ';
  });
  rest = rest.replace(/(?<!\d)(\d{1,2})\s*[./月]\s*(\d{1,2})(?!\d)/g, (_, month: string, day: string) => {
    found.push([Number(month), Number(day)]);
    return ' ';
  });
  for (const match of rest.matchAll(/(?<!\d)(\d{2})(\d{2})(?!\d)/g)) found.push([Number(match[1]), Number(match[2])]);
  return found.filter(([month, day]) => month >= 1 && month <= 12 && day >= 1 && day <= 31);
}

function isDate(line: string, eventKey: string) {
  const [month, day] = monthDay(eventKey);
  return datesInLine(line).some(([m, d]) => m === month && d === day);
}

function hasDate(line: string) {
  return datesInLine(line).length > 0;
}

/** "@! chris 吳振綱 @Max" → ["! chris 吳振綱", "Max"]; "子郁、振綱" → ["子郁", "振綱"]. */
function namesIn(value: string): string[] {
  const text = value.replace(/^[\s:：=-]+/, '').replace(CLOSING, '').trim();
  if (!text) return [];
  const parts = text.includes('@') ? text.split('@') : text.split(/[、,，/／\s]+/);
  return parts.map((part) => part.trim()).filter((part) => part && part.length <= 30);
}

function roleOf(word: string): DutyRole | null {
  return ROLE_WORDS.find(([pattern]) => pattern.test(word))?.[1] ?? null;
}

/** A table: "日期 值日生 音控 攝影" then one row per date. */
function fromTable(lines: string[], eventKey: string): DutyNames | null {
  for (let index = 0; index < lines.length; index += 1) {
    const header = lines[index].split(/[\s|｜]+/).filter(Boolean);
    const columns = header.map((cell) => (/日期|date/i.test(cell) ? 'date' : roleOf(cell)));
    if (columns.filter((column) => column && column !== 'date').length < 2) continue;
    for (const row of lines.slice(index + 1)) {
      const cells = row.split(/[\s|｜]+/).filter(Boolean);
      if (cells.length < 2 || !hasDate(cells[0])) continue;
      if (!isDate(cells[0], eventKey)) continue;
      const names: DutyNames = {};
      const offset = columns[0] === 'date' ? 0 : 1; // a header without 日期 still has the date first in each row
      columns.forEach((column, at) => {
        if (!column || column === 'date') return;
        const cell = cells[at + offset];
        if (cell) names[column] = [cell];
      });
      return Object.keys(names).length > 0 ? names : null;
    }
  }
  return null;
}

/**
 * 值日生／音控／攝影 for one meeting from one post, or null. The date must be written: on its own line
 * above the roles, or on the same line. A post for another date gives null.
 */
export function parseDutyPost(text: string, eventKey: string): DutyNames | null {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const table = fromTable(lines, eventKey);
  if (table) return table;

  const names: DutyNames = {};
  let forThisDate = false;
  for (const line of lines) {
    if (hasDate(line)) forThisDate = isDate(line, eventKey);
    if (!forThisDate) continue;
    // A 接龍 line ("王小明/婚禮攝影/又帆/…") is a guest, not a duty.
    if ((line.match(/[/／]/g)?.length ?? 0) >= 2) continue;
    // A role word starts the line or follows a space or the date: "攝影 @Max", "12/10 值日生 子郁".
    const words = [...line.matchAll(ANY_ROLE)].filter((word) => {
      const before = line[(word.index ?? 0) - 1];
      return before === undefined || /[\s\d/.:：、,，]/.test(before);
    });
    words.forEach((word, at) => {
      const role = roleOf(word[0]);
      if (!role || names[role]) return;
      const end = at + 1 < words.length ? words[at + 1].index : line.length;
      const value = namesIn(line.slice((word.index ?? 0) + word[0].length, end));
      if (value.length > 0) names[role] = value;
    });
  }
  return Object.keys(names).length > 0 ? names : null;
}

/**
 * The 英雄榜 for one meeting from one post, in order, or null. Needs a dated title ("12/10英雄榜");
 * a copy without the date is skipped, since it could be any week's.
 */
export function parseHeroPost(text: string, eventKey: string): string[] | null {
  const lines = text.split(/\r?\n/).map((line) => line.trim());
  const at = lines.findIndex((line) => line.includes('英雄榜') && isDate(line, eventKey));
  if (at < 0) return null;
  const names: string[] = [];
  const rest = [lines[at].slice(lines[at].indexOf('英雄榜') + 3), ...lines.slice(at + 1)];
  for (const line of rest) {
    if (!line) continue;
    if (!ARROW.test(line)) {
      // One hero alone: a short name on the line after the title.
      if (names.length === 0 && /^[㐀-鿿A-Za-z]{2,8}$/.test(line)) names.push(line);
      if (names.length > 0) break;
      continue;
    }
    for (const chunk of line.split(ARROW)) names.push(...chunk.split(/\s+/).map((name) => name.trim()).filter(Boolean));
  }
  return names.length > 0 ? names : null;
}
