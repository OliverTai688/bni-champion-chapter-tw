#!/usr/bin/env node
// Imports partner knowledge profiles (PRD-006 Part A) from a folder of JSON files, one per partner.
// The JSON files are private member data: keep them outside the repository.
//
//   DATABASE_URL=... node scripts/import-member-profiles.mjs --dir=/path/to/profiles --dry-run
//   DATABASE_URL=... node scripts/import-member-profiles.mjs --dir=/path/to/profiles --write
//
// Both modes read the roster from DATABASE_URL to match names. Nothing is written in --dry-run.
// --write creates the MemberProfile indexes only (never a full `prisma db push`), then inserts one
// new draft version per matched partner (origin "import") and one operation log with counts only.
// The script refuses any file that still contains a phone number, e-mail, URL or LINE ID.

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { PrismaClient } from '@prisma/client';

const arg = (name) => process.argv.find((item) => item.startsWith(`--${name}=`))?.slice(name.length + 3);
const dir = arg('dir');
const write = process.argv.includes('--write');
const dryRun = process.argv.includes('--dry-run');
if (!dir || write === dryRun) {
  console.error('Usage: --dir=<folder of profile JSON> (--dry-run | --write)');
  process.exit(1);
}

// Tag lists live in TypeScript; read the quoted strings of each array.
const tagSource = fs.readFileSync(path.join(process.cwd(), 'src/lib/one-to-one/industry-tags.ts'), 'utf8');
const tagList = (name) =>
  new Set([...tagSource.split(`export const ${name} = [`)[1].split('] as const')[0].matchAll(/'([^']+)'/g)].map((m) => m[1]));
const INDUSTRY = tagList('INDUSTRY_TAGS');
const CUSTOMER = tagList('CUSTOMER_TAGS');

const LEAKS = [
  [/09\d{2}[-\s]?\d{3}[-\s]?\d{3}/, 'mobile number'],
  [/\(?0\d{1,2}\)?[-\s]?\d{3,4}[-\s]?\d{4}/, 'phone number'],
  [/[\w.+-]+@[\w-]+\.[\w.]+/, 'e-mail'],
  [/https?:\/\/|www\.|line\.me|lin\.ee/i, 'URL'],
  [/LINE\s*ID/i, 'LINE ID'],
];

const strings = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim()) : []);
const str = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);
const toDate = (v) => {
  const s = str(v);
  if (!s) return null;
  const full = /^\d{4}-\d{2}$/.test(s) ? `${s}-01` : s;
  const d = new Date(`${full}T00:00:00+08:00`);
  return Number.isNaN(d.getTime()) ? null : d;
};

function normalise(raw) {
  const b = raw.business ?? {};
  const g = raw.gains ?? {};
  const r = raw.rapport ?? {};
  const keep = (tags, set, label, notes) => {
    const ok = strings(tags).filter((t) => set.has(t));
    for (const t of strings(tags)) if (!set.has(t)) notes.push(`標籤「${t}」不在${label}清單，已略過`);
    return [...new Set(ok)];
  };
  const notes = strings(raw.reviewNotes);
  return {
    business: {
      company: str(b.company),
      title: str(b.title),
      years: str(b.years),
      services: strings(b.services),
      usp: strings(b.usp),
      idealCustomers: strings(b.idealCustomers),
      topClientTypes: strings(b.topClientTypes),
      contactSphere: strings(b.contactSphere),
      contactSphereTop3: strings(b.contactSphereTop3),
      referral: { general: str(b.referral?.general), ideal: str(b.referral?.ideal), dream: str(b.referral?.dream), bad: str(b.referral?.bad) },
      referralPhrase: str(b.referralPhrase),
      keywords: strings(b.keywords),
    },
    gains: {
      goals: strings(g.goals),
      accomplishments: strings(g.accomplishments),
      interests: strings(g.interests),
      networks: strings(g.networks),
      skills: strings(g.skills),
    },
    rapport: { hobbies: strings(r.hobbies), activities: strings(r.activities) },
    industryTags: keep(raw.industryTags, INDUSTRY, '行業', notes),
    sphereTags: keep(raw.sphereTags, INDUSTRY, '行業', notes),
    top3Tags: keep(raw.top3Tags, INDUSTRY, '行業', notes),
    customerTags: keep(raw.customerTags, CUSTOMER, '客戶', notes),
    sources: Array.isArray(raw.sources)
      ? raw.sources.filter((s) => s?.used !== false).map((s) => ({ file: str(s.file) ?? '', kind: str(s.kind) ?? 'other', formDate: str(s.formDate) }))
      : [],
    formDate: toDate(raw.formDate),
    reviewNotes: notes,
  };
}

const prisma = new PrismaClient();

async function main() {
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort();
  const members = await prisma.member.findMany({
    where: { category: 'member', isActive: true },
    select: { id: true, displayName: true, aliases: true },
  });
  const findMember = (names) => {
    for (const name of names) {
      const hit = members.find((m) => m.displayName === name || m.aliases.includes(name));
      if (hit) return hit;
    }
    // Folder names end with the person's name ("行業-姓名", sometimes with an English name or nickname).
    for (const name of names) {
      const hit = members.find((m) => name.length >= 2 && (name.includes(m.displayName) || m.aliases.some((a) => a.length >= 2 && name.endsWith(a))));
      if (hit) return hit;
    }
    return null;
  };

  const ready = [];
  const problems = [];
  for (const file of files) {
    const text = fs.readFileSync(path.join(dir, file), 'utf8');
    const raw = JSON.parse(text);
    const leak = LEAKS.find(([re]) => re.test(JSON.stringify({ ...raw, sources: [] })));
    if (leak) {
      problems.push(`${file}: contains a ${leak[1]}, not imported`);
      continue;
    }
    const folderName = String(raw.folder ?? file.replace(/\.json$/, '')).split('-').slice(1).join('-').replace(/_$/, '').trim();
    const member = findMember([str(raw.name), ...strings(raw.nameVariants), folderName].filter(Boolean));
    if (!member) {
      problems.push(`${file}: no active member matches "${raw.name}"`);
      continue;
    }
    if (ready.some((x) => x.member.id === member.id)) {
      problems.push(`${file}: ${member.displayName} matched twice, skipped`);
      continue;
    }
    ready.push({ file, member, data: normalise(raw) });
  }

  const withoutProfile = members.filter((m) => !ready.some((x) => x.member.id === m.id)).map((m) => m.displayName);
  console.log(`Active members: ${members.length}`);
  console.log(`Profiles ready: ${ready.length} of ${files.length} files`);
  for (const p of problems) console.log(`  problem  ${p}`);
  console.log(`Active members without a profile (${withoutProfile.length}): ${withoutProfile.join('、')}`);
  for (const x of ready) {
    console.log(
      `  ok  ${x.member.displayName.padEnd(4, '　')}  tags ${x.data.industryTags.join('/') || '-'}  sphere ${x.data.sphereTags.length}  customers ${x.data.customerTags.length}  notes ${x.data.reviewNotes.length}`,
    );
  }
  if (!write) return;

  await prisma.$runCommandRaw({
    createIndexes: 'MemberProfile',
    indexes: [
      { key: { memberId: 1, version: 1 }, name: 'MemberProfile_memberId_version_key', unique: true },
      { key: { status: 1 }, name: 'MemberProfile_status_idx' },
    ],
  });

  let created = 0;
  for (const x of ready) {
    const last = await prisma.memberProfile.findFirst({ where: { memberId: x.member.id }, orderBy: { version: 'desc' }, select: { version: true } });
    await prisma.memberProfile.create({
      data: {
        memberId: x.member.id,
        version: (last?.version ?? 0) + 1,
        status: 'draft',
        origin: 'import',
        ...x.data,
        confirmedBy: null,
        confirmedAt: null,
        createdBy: 'import:one-to-one-forms',
      },
    });
    created += 1;
  }
  await prisma.operationLog.create({
    data: {
      sessionId: null,
      actorRole: 'system',
      targetId: null,
      actorName: 'import-member-profiles',
      action: 'member_profiles_imported',
      targetType: 'MemberProfile',
      reason: '一對一表格整理成知識檔草稿（PRD-006）',
      metadata: { created, files: files.length, problems: problems.length },
    },
  });
  console.log(`Created ${created} draft profiles.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
