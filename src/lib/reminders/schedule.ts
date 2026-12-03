/**
 * When a reminder goes out (ARC-011 §4.3). Pure functions in Taiwan time (UTC+8, no daylight saving),
 * with no imports, so `node --test` can run them directly (scripts/test-reminder-schedule.mjs).
 */

export type ReminderRuleKind = 'once' | 'before_due' | 'daily' | 'weekly';

export interface ReminderRule {
  kind: ReminderRuleKind;
  /** HH:MM, Taiwan time, between 08:00 and 21:50. */
  at: string;
  /** once: the day. */
  on?: string | null;
  /** daily / weekly: first and last day (inclusive). */
  startsOn?: string | null;
  endsOn?: string | null;
  /** weekly: 0 = Sunday … 6 = Saturday. */
  weekday?: number | null;
}

export interface RuleInput {
  kind: string;
  at?: string | null;
  on?: string | null;
  startsOn?: string | null;
  endsOn?: string | null;
  weekday?: number | null;
  dueOn?: string | null;
}

export const DEFAULT_TIME = '09:00';
export const DAILY_DEFAULT_DAYS = 14;
const OFFSET_MS = 8 * 60 * 60 * 1000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

export function isDateKey(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE_RE.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** YYYY-MM-DD and minutes since midnight, Taiwan time. */
export function taipeiParts(value: Date) {
  const shifted = new Date(value.getTime() + OFFSET_MS);
  return {
    dateKey: shifted.toISOString().slice(0, 10),
    minutes: shifted.getUTCHours() * 60 + shifted.getUTCMinutes(),
  };
}

export function atTaipei(dateKey: string, time: string) {
  return new Date(`${dateKey}T${time}:00+08:00`);
}

export function addDays(dateKey: string, days: number) {
  const date = new Date(`${dateKey}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function weekdayOf(dateKey: string) {
  return new Date(`${dateKey}T00:00:00Z`).getUTCDay();
}

/** Accepts "9:00", "09:00", "15:30". Times outside 08:00–21:50 move to 09:00 (no reminders at night). */
export function normalizeTime(value: string | null | undefined): { at: string; moved: boolean } {
  const match = value?.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return { at: DEFAULT_TIME, moved: false };
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return { at: DEFAULT_TIME, moved: true };
  // The cron runs every 10 minutes: round down so the slot matches a run.
  const rounded = minutes - (minutes % 10);
  const total = hours * 60 + rounded;
  if (total < 8 * 60 || total > 21 * 60 + 50) return { at: DEFAULT_TIME, moved: true };
  return { at: `${String(hours).padStart(2, '0')}:${String(rounded).padStart(2, '0')}`, moved: false };
}

/** The first time strictly after `after`, or null when the rule has no more times. */
export function nextOccurrence(rule: ReminderRule, dueOn: string | null, after: Date): Date | null {
  const later = (dateKey: string) => {
    const time = atTaipei(dateKey, rule.at);
    return time.getTime() > after.getTime() ? time : null;
  };
  const today = taipeiParts(after).dateKey;

  if (rule.kind === 'once') return rule.on ? later(rule.on) : null;

  if (rule.kind === 'before_due') {
    if (!dueOn) return null;
    return later(addDays(dueOn, -1)) ?? later(dueOn);
  }

  const start = rule.startsOn && rule.startsOn > today ? rule.startsOn : today;
  const end = rule.endsOn ?? null;
  for (let offset = 0; offset < 400; offset += 1) {
    const day = addDays(start, offset);
    if (end && day > end) return null;
    if (rule.kind === 'weekly' && weekdayOf(day) !== rule.weekday) continue;
    const time = later(day);
    if (time) return time;
  }
  return null;
}

export type NormalizedRule = { ok: true; rule: ReminderRule; dueOn: string | null; review: string[] } | { ok: false; error: string };

/**
 * Turns what 阿麒 understood into a rule, filling the defaults and noting what needs a look.
 * `now` decides what "already passed" means.
 */
export function normalizeRule(input: RuleInput, now: Date): NormalizedRule {
  const today = taipeiParts(now).dateKey;
  const review: string[] = [];
  const time = normalizeTime(input.at);
  if (time.moved) review.push('晚上和清晨不發，改成早上 9:00');
  const dueOn = isDateKey(input.dueOn) ? input.dueOn : null;
  if (input.dueOn && !dueOn) review.push('期限的日期看不懂');
  if (dueOn && dueOn < today) return { ok: false, error: '期限已經過了' };

  let rule: ReminderRule;
  switch (input.kind) {
    case 'once': {
      const on = isDateKey(input.on) ? input.on : dueOn;
      if (!on) return { ok: false, error: '沒有提醒日期' };
      rule = { kind: 'once', at: time.at, on };
      break;
    }
    case 'daily': {
      const startsOn = isDateKey(input.startsOn) && input.startsOn >= today ? input.startsOn : today;
      let endsOn = isDateKey(input.endsOn) ? input.endsOn : dueOn;
      if (!endsOn) {
        endsOn = addDays(startsOn, DAILY_DEFAULT_DAYS - 1);
        review.push('沒有說到哪天為止，先提醒 14 天');
      }
      if (endsOn < startsOn) return { ok: false, error: '結束日在開始日之前' };
      rule = { kind: 'daily', at: time.at, startsOn, endsOn };
      break;
    }
    case 'weekly': {
      const weekday = typeof input.weekday === 'number' && input.weekday >= 0 && input.weekday <= 6 ? Math.floor(input.weekday) : null;
      if (weekday === null) return { ok: false, error: '沒有說每週哪一天' };
      const startsOn = isDateKey(input.startsOn) && input.startsOn >= today ? input.startsOn : today;
      const endsOn = isDateKey(input.endsOn) ? input.endsOn : null;
      rule = { kind: 'weekly', at: time.at, weekday, startsOn, endsOn };
      break;
    }
    case 'before_due':
    default: {
      if (!dueOn) return { ok: false, error: '沒有期限，也沒有說什麼時候提醒' };
      rule = { kind: 'before_due', at: time.at };
    }
  }

  if (!nextOccurrence(rule, dueOn, now)) return { ok: false, error: '提醒時間都已經過了' };
  return { ok: true, rule, dueOn, review };
}

export function shortDate(dateKey: string) {
  const [, month, day] = dateKey.split('-');
  return `${Number(month)}/${Number(day)}（${WEEKDAYS[weekdayOf(dateKey)]}）`;
}

function shortTime(at: string) {
  const [hours, minutes] = at.split(':');
  return `${Number(hours)}:${minutes}`;
}

/** e.g. "12/8（二）9:00". */
export function formatSlot(value: Date) {
  const { dateKey, minutes } = taipeiParts(value);
  const hh = Math.floor(minutes / 60);
  const mm = String(minutes % 60).padStart(2, '0');
  return `${shortDate(dateKey)} ${hh}:${mm}`;
}

/** e.g. "每天 9:00，到 12/10（四）". */
export function describeRule(rule: ReminderRule, dueOn: string | null) {
  const at = shortTime(rule.at);
  switch (rule.kind) {
    case 'once':
      return rule.on ? `${shortDate(rule.on)} ${at}` : at;
    case 'before_due':
      return dueOn ? `${shortDate(addDays(dueOn, -1))}、${shortDate(dueOn)} ${at}` : at;
    case 'daily':
      return `每天 ${at}${rule.endsOn ? `，到 ${shortDate(rule.endsOn)}` : ''}`;
    case 'weekly':
      return `每週${WEEKDAYS[rule.weekday ?? 0]} ${at}${rule.endsOn ? `，到 ${shortDate(rule.endsOn)}` : ''}`;
    default:
      return at;
  }
}

/** The 10-minute slot a time falls in, Taiwan time, e.g. "2026-12-09T09:00". */
export function slotKey(value: Date) {
  const { dateKey, minutes } = taipeiParts(value);
  const slot = minutes - (minutes % 10);
  return `${dateKey}T${String(Math.floor(slot / 60)).padStart(2, '0')}:${String(slot % 60).padStart(2, '0')}`;
}

/** No private messages between 22:00 and 08:00 Taiwan time. */
export function isQuietHour(value: Date) {
  const { minutes } = taipeiParts(value);
  return minutes < 8 * 60 || minutes >= 22 * 60;
}
