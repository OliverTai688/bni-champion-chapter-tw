// Read-only: the week's guests from 阿麒's talent chain book (PRD-009, AgentNote kind=guest), so the
// 人才接龍 does not have to be pasted again. Prints them and, with --out, writes the add-guests.mjs file.
// Referrer and host are member display names when 阿麒 matched them; otherwise the text people wrote
// goes into note, so add-guests.mjs does not fail on an unknown member.
//
//   node .claude/skills/weekly-seating/scripts/chain-guests.mjs --week=2026-12-10
//   node .claude/skills/weekly-seating/scripts/chain-guests.mjs --week=2026-12-10 --out=<scratchpad>/guests.json

import fs from 'node:fs';
import { parseArgs, requireWeek, withPrisma } from './lib.mjs';

const args = parseArgs();
const weekId = requireWeek(args.week);

await withPrisma(async (prisma) => {
  const notes = await prisma.agentNote.findMany({
    where: { kind: 'guest', eventKey: weekId, status: { in: ['pending', 'confirmed', 'applied'] } },
    orderBy: { createdAt: 'asc' },
  });
  const seating = await prisma.agentNote.findMany({
    where: { kind: 'seating_note', eventKey: weekId, status: { in: ['pending', 'confirmed', 'applied'] } },
    orderBy: { createdAt: 'asc' },
    select: { summary: true, authorName: true },
  });

  const guests = notes.map((note, index) => {
    const data = note.data ?? {};
    const entry = data.entry ?? {};
    const extra = [
      `賓${index + 1}`,
      entry.englishName,
      !data.referrerMemberName && entry.referrer ? `引薦 ${entry.referrer}` : null,
      !data.hostMemberName && entry.host ? `執事 ${entry.host}` : null,
      entry.relationIndex || entry.joinIntent ? `關係 ${entry.relationIndex ?? '-'}・意願 ${entry.joinIntent ?? '-'}` : null,
      entry.purpose ? `目的 ${entry.purpose}` : null,
      ...(entry.notes ?? []),
    ].filter(Boolean);
    return {
      name: entry.guestName,
      industry: entry.industry ?? null,
      host: data.hostMemberName ?? null,
      referrer: data.referrerMemberName ?? undefined,
      note: extra.join('・'),
      status: note.status,
      conflicts: (data.conflicts ?? []).map((conflict) => `另一則寫引薦人是「${conflict.value}」（${conflict.by}）`),
    };
  });

  console.log(`${weekId} 人才接龍：${guests.length} 位`);
  for (const guest of guests) {
    const flags = [guest.status === 'pending' ? '待確認' : null, guest.status === 'applied' ? '已匯入' : null, ...guest.conflicts].filter(Boolean);
    console.log(`- ${guest.name}｜${guest.industry ?? '專業別未填'}｜引薦 ${guest.referrer ?? '（未對到會員）'}｜執事 ${guest.host ?? '（未定）'}｜${guest.note}${flags.length ? `｜${flags.join('；')}` : ''}`);
  }
  if (seating.length > 0) {
    console.log('座位交代：');
    for (const item of seating) console.log(`- ${item.summary}（${item.authorName ?? '群組成員'}）`);
  }
  if (typeof args.out === 'string') {
    const file = guests.map(({ name, industry, host, referrer, note }) => ({ name, industry, host, ...(referrer ? { referrer } : {}), note }));
    fs.writeFileSync(args.out, `${JSON.stringify(file, null, 2)}\n`);
    console.log(`Wrote ${args.out}（add-guests.mjs 的格式）`);
  }
});
