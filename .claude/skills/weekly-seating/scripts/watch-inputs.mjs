// Read-only: are this week's four inputs in, and has anything changed since the last build?
// Used by the Wednesday automatic run (SKILL.md "Automatic Wednesday run").
//
//   1. 人才接龍 guests and their 執事       (阿麒's chain book, AgentNote kind=guest)
//   2. 代理: website registrations + what 阿麒's digest found in the groups (kind=proxy/leave/…)
//   3. 值日生／音控／攝影 as posted in the groups (資訊組)
//   4. 英雄榜 as posted in the groups
// plus the standing seating rules leaders gave 阿麒 and the members in their first month (seat them by their mentor).
//
//   node .claude/skills/weekly-seating/scripts/watch-inputs.mjs                 # next Thursday
//   node .claude/skills/weekly-seating/scripts/watch-inputs.mjs --week=2026-12-10
//   node .claude/skills/weekly-seating/scripts/watch-inputs.mjs --week=2026-12-10 --mark-built
//
// Prints JSON. `action` is one of:
//   wait     not all four are in yet (see missing)
//   build    all four are in and this week was never built
//   rebuild  built before, the inputs changed, and nobody edited the seat map on the site since
//   ask      built before, the inputs changed, but someone edited the seat map since: do not overwrite
//   none     built and nothing changed
// --mark-built records the current inputs and seat map version as built (local state file, not committed).

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { listChapterMembers, loadTsModule, parseArgs, withPrisma } from './lib.mjs';

const STATE_FILE = path.join(process.cwd(), '.claude', 'weekly-seating-state.json');
const LOOK_BACK_DAYS = 28;
const OPEN = ['pending', 'confirmed', 'applied'];

const args = parseArgs();
const { parseDutyPost, parseHeroPost } = loadTsModule('src/lib/a-qi/meeting-roles.ts');
const { matchMemberName } = loadTsModule('src/lib/a-qi/member-names.ts');

function taipeiToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei' }).format(new Date());
}

function nextThursday(today) {
  const date = new Date(`${today}T00:00:00Z`);
  do date.setUTCDate(date.getUTCDate() + 1);
  while (date.getUTCDay() !== 4);
  return date.toISOString().slice(0, 10);
}

const week = typeof args.week === 'string' ? args.week : nextThursday(taipeiToday());
if (!/^\d{4}-\d{2}-\d{2}$/.test(week)) {
  console.error('Pass --week=YYYY-MM-DD');
  process.exit(1);
}

function readState() {
  try {
    return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
  } catch {
    return {};
  }
}

const bare = (value) => value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

await withPrisma(async (prisma) => {
  const roster = await listChapterMembers(prisma);
  const nameById = new Map(roster.map((member) => [member.id, member.displayName]));
  const [identities, senders] = await Promise.all([
    prisma.memberIdentity.findMany({ where: { provider: 'line' }, select: { displayName: true, memberId: true } }),
    prisma.lineMessage.groupBy({ by: ['senderName', 'memberId'], where: { memberId: { not: null }, senderName: { not: null } } }),
  ]);
  const byLineName = new Map();
  for (const row of [...identities.map((i) => [i.displayName, i.memberId]), ...senders.map((s) => [s.senderName, s.memberId])]) {
    if (row[0] && row[1]) byLineName.set(bare(row[0]), row[1]);
  }
  const resolve = (written) => {
    const member = matchMemberName(written, roster) ?? matchMemberName(written.replace(/[^\p{L}\p{N}\s]/gu, '').trim(), roster);
    const viaLine = member ? null : byLineName.get(bare(written));
    return { written, member: member?.displayName ?? (viaLine ? nameById.get(viaLine) ?? null : null) };
  };

  // 1. Guests and hosts.
  const [guestNotes, chainNote, seatingNotes] = await Promise.all([
    prisma.agentNote.findMany({ where: { kind: 'guest', eventKey: week, status: { in: OPEN } }, orderBy: { createdAt: 'asc' } }),
    prisma.agentNote.findFirst({ where: { kind: 'talent_chain', subjectKey: `chain:${week}` }, select: { updatedAt: true } }),
    prisma.agentNote.findMany({ where: { kind: 'seating_note', eventKey: week, status: { in: OPEN } }, orderBy: { createdAt: 'asc' }, select: { summary: true } }),
  ]);
  const guests = guestNotes.map((note, index) => {
    const data = note.data ?? {};
    const entry = data.entry ?? {};
    return {
      number: `賓${index + 1}`,
      name: entry.guestName,
      industry: entry.industry ?? null,
      referrer: data.referrerMemberName ?? entry.referrer ?? null,
      host: data.hostMemberName ?? null,
      hostWritten: entry.host ?? null,
      status: note.status,
      conflicts: (data.conflicts ?? []).map((conflict) => conflict.value),
    };
  });

  // 2. Proxies: website registrations, plus the digest's notes from the groups.
  const session = await prisma.meetingSession.findUnique({ where: { weekId: week }, select: { id: true } });
  const participation = session
    ? await prisma.participation.findMany({ where: { sessionId: session.id, kind: 'member' }, select: { displayName: true, status: true, substituteName: true } })
    : [];
  const substitutes = participation.filter((row) => row.status === 'substitute').map((row) => ({ member: row.displayName, proxy: row.substituteName ?? null }));
  const absent = participation.filter((row) => ['absent', 'medical', 'leave'].includes(row.status)).map((row) => row.displayName);
  const groupNotes = await prisma.agentNote.findMany({
    where: { eventKey: week, kind: { in: ['leave', 'proxy', 'duty', 'new_member', 'acting_role', 'need', 'other'] }, status: { in: ['pending', 'confirmed'] } },
    orderBy: { createdAt: 'asc' },
    select: { kind: true, summary: true, status: true },
  });

  // 3 and 4. Duties and 英雄榜 posted in the recorded groups; the latest post wins for each.
  const until = new Date(`${week}T12:00:00+08:00`);
  const chats = await prisma.lineChat.findMany({ where: { kind: { in: ['group', 'room'] }, archiveEnabled: true }, select: { id: true, name: true } });
  const chatName = new Map(chats.map((chat) => [chat.id, chat.name ?? '未命名群組']));
  const posts = await prisma.lineMessage.findMany({
    where: {
      chatId: { in: [...chatName.keys()] },
      sentAt: { gte: new Date(until.getTime() - LOOK_BACK_DAYS * 86_400_000), lte: until },
      OR: [{ deletedAt: null }, { deletedAt: { isSet: false } }],
      AND: [{ OR: ['英雄榜', '值日', '音控', '聲控', '攝影'].map((word) => ({ text: { contains: word } })) }],
    },
    orderBy: { sentAt: 'desc' },
    take: 200,
    select: { chatId: true, text: true, sentAt: true },
  });
  const duties = {};
  const dutySources = [];
  let heroes = null;
  for (const post of posts) {
    const where = { group: chatName.get(post.chatId), at: post.sentAt.toISOString() };
    const found = parseDutyPost(post.text ?? '', week);
    if (found) {
      let used = false;
      for (const role of ['duty', 'sound', 'photo']) {
        if (!duties[role] && found[role]) {
          duties[role] = found[role].map(resolve);
          used = true;
        }
      }
      if (used) dutySources.push(where);
    }
    if (!heroes) {
      const names = parseHeroPost(post.text ?? '', week);
      if (names) heroes = { names: names.map(resolve), ...where };
    }
  }

  // Standing seating rules leaders gave 阿麒 (every week), and members in their first month with their mentor.
  const standingRules = await prisma.agentMemory.findMany({ where: { scope: 'seating', isActive: true }, orderBy: { createdAt: 'asc' }, select: { text: true, createdBy: true } });
  const meeting = new Date(`${week}T12:00:00+08:00`).getTime();
  const newMembers = roster
    .filter((m) => m.joinedAt && meeting >= m.joinedAt.getTime() && meeting - m.joinedAt.getTime() <= 31 * 86_400_000)
    .map((m) => ({ name: m.displayName, joinedAt: m.joinedAt.toISOString(), mentor: m.mentorId ? nameById.get(m.mentorId) ?? null : null }));

  // The current seat map, to tell our build from an edit on the site.
  const seatMap = session
    ? await prisma.seatMap.findFirst({ where: { sessionId: session.id }, orderBy: { version: 'desc' }, select: { version: true, source: true, updatedAt: true } })
    : null;

  const missing = [];
  if (guests.length === 0 && !chainNote) missing.push('人才接龍');
  for (const [role, label] of [['duty', '值日生'], ['sound', '音控'], ['photo', '攝影']]) if (!duties[role]) missing.push(label);
  if (!heroes) missing.push('英雄榜');

  const questions = [];
  for (const guest of guests) {
    if (!guest.host) questions.push(`${guest.number} ${guest.name} 的執事是誰？${guest.hostWritten ? `（接龍寫「${guest.hostWritten}」，對不到夥伴）` : '（接龍沒寫）'}`);
    if (guest.status === 'pending') questions.push(`${guest.number} ${guest.name} 是這週的來賓嗎？（接龍沒寫日期）`);
    if (guest.conflicts.length > 0) questions.push(`${guest.number} ${guest.name} 的引薦人是 ${guest.referrer} 還是 ${guest.conflicts.join('、')}？`);
  }
  const roleLabel = { duty: '值日生', sound: '音控', photo: '攝影' };
  for (const [role, names] of Object.entries(duties)) {
    for (const name of names) if (!name.member) questions.push(`${roleLabel[role]}「${name.written}」是哪位夥伴？`);
  }
  for (const name of heroes?.names ?? []) if (!name.member) questions.push(`英雄榜的「${name.written}」是哪位夥伴？`);
  for (const m of newMembers) if (!m.mentor) questions.push(`新會員 ${m.name} 的導師是誰？（入會一個月內要跟導師坐在一起）`);

  const inputs = {
    guests: guests.map((g) => [g.name, g.industry, g.referrer, g.host, g.status, g.conflicts]),
    substitutes,
    absent,
    groupNotes: groupNotes.map((note) => [note.kind, note.summary, note.status]),
    seatingNotes: seatingNotes.map((note) => note.summary),
    standingRules: standingRules.map((rule) => rule.text),
    newMembers: newMembers.map((m) => [m.name, m.mentor]),
    duties: Object.fromEntries(Object.entries(duties).map(([role, names]) => [role, names.map((n) => [n.written, n.member])])),
    heroes: heroes?.names.map((n) => [n.written, n.member]) ?? null,
  };
  const fingerprint = crypto.createHash('sha256').update(JSON.stringify(inputs)).digest('hex').slice(0, 16);

  const state = readState();
  const built = state[week] ?? null;
  const editedSinceBuild = Boolean(built && seatMap && (seatMap.version > built.seatMapVersion || seatMap.source !== 'seed'));
  let action;
  if (missing.length > 0) action = built ? (built.fingerprint === fingerprint ? 'none' : editedSinceBuild ? 'ask' : 'rebuild') : 'wait';
  else if (!built) action = 'build';
  else if (built.fingerprint === fingerprint) action = 'none';
  else action = editedSinceBuild ? 'ask' : 'rebuild';

  if (args['mark-built']) {
    state[week] = { fingerprint, builtAt: new Date().toISOString(), seatMapVersion: seatMap?.version ?? 0 };
    fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
    fs.writeFileSync(STATE_FILE, `${JSON.stringify(state, null, 2)}\n`);
    console.log(JSON.stringify({ week, markedBuilt: state[week] }, null, 2));
    return;
  }

  console.log(
    JSON.stringify(
      {
        week,
        action,
        missing,
        fingerprint,
        built,
        seatMap,
        editedSinceBuild,
        guests,
        substitutes,
        absent,
        groupNotes: groupNotes.map((note) => ({ kind: note.kind, text: note.summary, confirmed: note.status === 'confirmed' })),
        seatingNotes: inputs.seatingNotes,
        standingRules: standingRules.map((rule) => ({ text: rule.text, by: rule.createdBy })),
        newMembers,
        duties: { roles: duties, sources: dutySources },
        heroes,
        questions,
      },
      null,
      2,
    ),
  );
});
