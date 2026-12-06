// Tests for src/lib/a-qi/seating-rules.ts (ARC-009 §8.3): when a standing seating rule replaces another one,
// and when a leader has to confirm. Names are made up. Run: pnpm run test:seating-rules
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planStandingRule, sharesSubject } from '../src/lib/a-qi/seating-rules.ts';

const leaderRule = { id: 'r1', text: '新夥伴王一每週排在陳二旁邊', createdBy: '阿麒', authorMemberId: null, subjects: [], subjectMemberIds: [] };
const memberRule = { id: 'r2', text: '新夥伴林三每週排在張四旁邊', createdBy: '李五', authorMemberId: 'm5', subjects: ['林三', '張四'], subjectMemberIds: ['m3', 'm4'] };
const otherRule = { id: 'r3', text: '攝影排在中間走道偏後', createdBy: '阿麒', authorMemberId: null, subjects: [], subjectMemberIds: [] };
const ACTIVE = [leaderRule, memberRule, otherRule];

const member = { name: '李五', memberId: 'm5', isLeader: false };
const otherMember = { name: '趙六', memberId: 'm6', isLeader: false };
const leader = { name: '主席', memberId: 'm9', isLeader: true };
const rule = (over) => ({ text: '新規則', subjectNames: [], subjectMemberIds: [], replaces: [], keepBoth: false, ...over });

test('an unrelated new rule is saved without asking', () => {
  assert.deepEqual(planStandingRule(rule({ subjectNames: ['周七'] }), ACTIVE, member), { action: 'save', replaceIds: [] });
});

test('the same text is a duplicate', () => {
  assert.deepEqual(planStandingRule(rule({ text: otherRule.text }), ACTIVE, member), { action: 'duplicate', id: 'r3' });
});

test('a rule about the same person asks first, also for older rules found by name in the text', () => {
  const byId = planStandingRule(rule({ subjectMemberIds: ['m3'] }), ACTIVE, member);
  assert.equal(byId.action, 'ask');
  assert.deepEqual(byId.conflicts.map((r) => r.id), ['r2']);
  const byName = planStandingRule(rule({ subjectNames: ['王一'] }), ACTIVE, member);
  assert.deepEqual(byName.conflicts.map((r) => r.id), ['r1']);
});

test('one-character names do not match by text', () => {
  assert.equal(sharesSubject(leaderRule, { subjectNames: ['王'], subjectMemberIds: [] }), false);
});

test('keepBoth saves next to the old rule', () => {
  assert.deepEqual(planStandingRule(rule({ subjectMemberIds: ['m3'], keepBoth: true }), ACTIVE, member), { action: 'save', replaceIds: [] });
});

test('replacing your own rule takes effect now', () => {
  assert.deepEqual(planStandingRule(rule({ replaces: ['r2'] }), ACTIVE, member), { action: 'save', replaceIds: ['r2'] });
});

test("a member replacing someone else's rule waits for a leader", () => {
  assert.deepEqual(planStandingRule(rule({ replaces: ['r1'] }), ACTIVE, member), { action: 'pending', replaceIds: ['r1'] });
  assert.deepEqual(planStandingRule(rule({ replaces: ['r2'] }), ACTIVE, otherMember), { action: 'pending', replaceIds: ['r2'] });
  assert.deepEqual(planStandingRule(rule({ replaces: ['r1', 'r2'] }), ACTIVE, member), { action: 'pending', replaceIds: ['r1', 'r2'] });
});

test('a leader replaces any rule now', () => {
  assert.deepEqual(planStandingRule(rule({ replaces: ['r1', 'r2'] }), ACTIVE, leader), { action: 'save', replaceIds: ['r1', 'r2'] });
});

test('an older rule without an author id counts as yours only by the same name', () => {
  const legacy = { ...memberRule, id: 'r4', authorMemberId: null };
  assert.equal(planStandingRule(rule({ replaces: ['r4'] }), [legacy], member).action, 'save');
  assert.equal(planStandingRule(rule({ replaces: ['r4'] }), [legacy], otherMember).action, 'pending');
});

test('an unbound person never owns a rule, even with the same name', () => {
  assert.equal(planStandingRule(rule({ replaces: ['r2'] }), ACTIVE, { name: '李五', memberId: null, isLeader: false }).action, 'pending');
});

test('an id that is not an active rule asks again instead of guessing', () => {
  const plan = planStandingRule(rule({ subjectMemberIds: ['m3'], replaces: ['gone'] }), ACTIVE, member);
  assert.equal(plan.action, 'ask');
  assert.deepEqual(plan.unknownIds, ['gone']);
  assert.deepEqual(plan.conflicts.map((r) => r.id), ['r2']);
});
