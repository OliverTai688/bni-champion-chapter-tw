// Tests for src/lib/reminders/schedule.ts (PRD-008). The repo has no test framework; these rules mix
// Taiwan time, deadlines and defaults, which is where mistakes hide, so they get a small node:test file.
// Run: pnpm run test:reminders (Node 24 strips the TypeScript types).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  describeRule,
  isQuietHour,
  nextOccurrence,
  normalizeRule,
  normalizeTime,
  slotKey,
} from '../src/lib/reminders/schedule.ts';

const at = (iso) => new Date(iso);
// 2026-12-03 13:00 Taiwan time (a Thursday).
const NOW = at('2026-12-03T13:00:00+08:00');

test('only a deadline: the day before and the day itself at 9:00', () => {
  const result = normalizeRule({ kind: 'before_due', dueOn: '2026-12-09' }, NOW);
  assert.equal(result.ok, true);
  const first = nextOccurrence(result.rule, result.dueOn, NOW);
  assert.equal(first.toISOString(), at('2026-12-08T09:00:00+08:00').toISOString());
  const second = nextOccurrence(result.rule, result.dueOn, first);
  assert.equal(second.toISOString(), at('2026-12-09T09:00:00+08:00').toISOString());
  assert.equal(nextOccurrence(result.rule, result.dueOn, second), null);
  assert.equal(describeRule(result.rule, result.dueOn), '12/8（二）、12/9（三） 9:00');
});

test('deadline tomorrow after 9:00 today: only tomorrow', () => {
  const result = normalizeRule({ kind: 'before_due', dueOn: '2026-12-04' }, NOW);
  assert.equal(nextOccurrence(result.rule, result.dueOn, NOW).toISOString(), at('2026-12-04T09:00:00+08:00').toISOString());
});

test('deadline today after 9:00: nothing left, so it is refused', () => {
  const result = normalizeRule({ kind: 'before_due', dueOn: '2026-12-03' }, NOW);
  assert.equal(result.ok, false);
});

test('a deadline in the past is refused', () => {
  assert.equal(normalizeRule({ kind: 'before_due', dueOn: '2026-12-01' }, NOW).ok, false);
});

test('daily until a date starts tomorrow when 9:00 has passed, and ends on that date', () => {
  const result = normalizeRule({ kind: 'daily', endsOn: '2026-12-10' }, NOW);
  assert.equal(result.ok, true);
  assert.deepEqual(result.review, []);
  let next = nextOccurrence(result.rule, result.dueOn, NOW);
  assert.equal(next.toISOString(), at('2026-12-04T09:00:00+08:00').toISOString());
  let count = 0;
  while (next) {
    count += 1;
    next = nextOccurrence(result.rule, result.dueOn, next);
  }
  assert.equal(count, 7); // 12/4 … 12/10
});

test('daily without an end: 14 days and a note to confirm', () => {
  const result = normalizeRule({ kind: 'daily' }, NOW);
  assert.equal(result.rule.endsOn, '2026-12-16');
  assert.equal(result.review.length, 1);
});

test('weekly on Wednesday', () => {
  const result = normalizeRule({ kind: 'weekly', weekday: 3 }, NOW);
  const next = nextOccurrence(result.rule, null, NOW);
  assert.equal(next.toISOString(), at('2026-12-09T09:00:00+08:00').toISOString());
  assert.equal(describeRule(result.rule, null), '每週三 9:00');
});

test('once at a stated time, later today', () => {
  const result = normalizeRule({ kind: 'once', on: '2026-12-03', at: '15:05' }, NOW);
  assert.equal(result.rule.at, '15:00');
  assert.equal(nextOccurrence(result.rule, null, NOW).toISOString(), at('2026-12-03T15:00:00+08:00').toISOString());
});

test('night times move to 9:00 with a note', () => {
  assert.deepEqual(normalizeTime('23:30'), { at: '09:00', moved: true });
  assert.deepEqual(normalizeTime('7:00'), { at: '09:00', moved: true });
  assert.deepEqual(normalizeTime('8:00'), { at: '08:00', moved: false });
});

test('month end and year end roll over', () => {
  const now = at('2026-12-30T10:00:00+08:00');
  const result = normalizeRule({ kind: 'daily', endsOn: '2027-01-02' }, now);
  let next = nextOccurrence(result.rule, null, now);
  assert.equal(next.toISOString(), at('2026-12-31T09:00:00+08:00').toISOString());
  next = nextOccurrence(result.rule, null, next);
  assert.equal(next.toISOString(), at('2027-01-01T09:00:00+08:00').toISOString());
});

test('Taiwan midnight: 23:59 UTC+8 and 00:01 UTC+8 are different days', () => {
  const late = at('2026-12-08T23:59:00+08:00');
  const result = normalizeRule({ kind: 'before_due', dueOn: '2026-12-09' }, late);
  assert.equal(nextOccurrence(result.rule, result.dueOn, late).toISOString(), at('2026-12-09T09:00:00+08:00').toISOString());
});

test('slot keys and quiet hours', () => {
  assert.equal(slotKey(at('2026-12-09T09:07:00+08:00')), '2026-12-09T09:00');
  assert.equal(isQuietHour(at('2026-12-09T22:00:00+08:00')), true);
  assert.equal(isQuietHour(at('2026-12-09T07:59:00+08:00')), true);
  assert.equal(isQuietHour(at('2026-12-09T08:00:00+08:00')), false);
});

test('bad dates are not accepted', () => {
  assert.equal(normalizeRule({ kind: 'once', on: '2026-02-30' }, NOW).ok, false);
});
