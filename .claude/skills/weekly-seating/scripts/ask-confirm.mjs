// Ask the partner who confirms the seat map (戴宇星, owner's choice 2026-12-09) by private LINE message.
// This machine has no LINE token: the script writes an AgentNote (kind seating_question, status pending) and
// the production reminders cron (every 10 minutes) sends it, counted in the reminders' monthly push cap.
// The same questions for the same week are never sent twice, and at most 3 messages go out per week.
//
//   node .claude/skills/weekly-seating/scripts/ask-confirm.mjs --week=2026-12-10 --text="1. …\n2. …"
//   node .claude/skills/weekly-seating/scripts/ask-confirm.mjs --week=2026-12-10 --file=<scratchpad>/q.txt --write
//
// Dry run by default. --to=<member display name> changes the recipient.

import crypto from 'node:crypto';
import fs from 'node:fs';
import { ACTOR, parseArgs, requireWeek, withPrisma } from './lib.mjs';

const SITE = 'https://bni-champion-chapter-tw.yzedtech.com';
const WEEKLY_CAP = 3;

const args = parseArgs();
const week = requireWeek(args.week);
const to = typeof args.to === 'string' ? args.to : '戴宇星';
const body = (typeof args.file === 'string' ? fs.readFileSync(args.file, 'utf8') : typeof args.text === 'string' ? args.text.replace(/\\n/g, '\n') : '').trim();
if (!body) {
  console.error('Pass --text="…" or --file=<path> with the questions.');
  process.exit(1);
}

const [, month, day] = week.split('-').map(Number);
const message = [
  `阿麒自動排座位｜${month}/${day} 例會有幾件事想請你確認：`,
  '',
  body,
  '',
  `回覆方式：在群組 @阿麒 說（例如「@阿麒 ${month}/${day} 攝影改成道元」），或直接在網站修改：${SITE}/console/events/${week}`,
].join('\n');
const hash = crypto.createHash('sha256').update(body).digest('hex').slice(0, 12);

await withPrisma(async (prisma) => {
  const member = await prisma.member.findFirst({ where: { displayName: to, isActive: true }, select: { id: true, displayName: true } });
  if (!member) throw new Error(`No active member named ${to}.`);
  const identity = await prisma.memberIdentity.findFirst({ where: { provider: 'line', memberId: member.id }, select: { id: true } });
  if (!identity) throw new Error(`${to} has no LINE binding: a private message cannot reach them.`);

  const subjectKey = `seating-question:${week}:${hash}`;
  const [same, thisWeek] = await Promise.all([
    prisma.agentNote.findFirst({ where: { kind: 'seating_question', subjectKey }, select: { status: true, createdAt: true } }),
    prisma.agentNote.count({ where: { kind: 'seating_question', eventKey: week } }),
  ]);
  if (same) {
    console.log(JSON.stringify({ week, skipped: 'already asked', status: same.status, at: same.createdAt }));
    return;
  }
  if (thisWeek >= WEEKLY_CAP) {
    console.log(JSON.stringify({ week, skipped: `already ${thisWeek} messages this week (cap ${WEEKLY_CAP})` }));
    return;
  }
  if (!args.write) {
    console.log(`DRY RUN: to ${to}\n---\n${message}\n---\nPass --write to queue it.`);
    return;
  }
  const note = await prisma.agentNote.create({
    data: {
      kind: 'seating_question',
      eventKey: week,
      memberId: member.id,
      subjectKey,
      summary: message,
      data: { toMemberId: member.id, toName: member.displayName },
      confidence: 'high',
      status: 'pending',
      authorName: 'weekly-seating 自動排座位',
      sourceMessageIds: [],
      history: [{ at: new Date().toISOString(), by: ACTOR, action: 'added' }],
    },
  });
  console.log(JSON.stringify({ week, queued: note.id, to: member.displayName, note: 'The reminders cron sends it within 10 minutes.' }));
});
