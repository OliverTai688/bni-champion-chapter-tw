import 'server-only';

import type { MemberProfile, Prisma } from '@prisma/client';
import { DEFAULT_INDUSTRY_CHAINS } from '@/lib/industry-chains';
import type { Partner, PartnerProfile, PartnerSignals, ProfileBusiness, ProfileGains, ProfileRapport } from '@/lib/one-to-one/score';
import { taipeiDateKey } from '@/lib/tbx/labels';
import { prisma } from '@/server/db/prisma';
import { chainMembership } from '@/server/chains/store';

// Read model for the one-to-one workbench (ARC-010 §5). Leaders only: callers check getProfileAccess() first.

const RECENT_MEETINGS = 8;

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string' && v.trim() !== '') : [];
}

function str(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function obj(value: Prisma.JsonValue | null | undefined): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

/**
 * `forAQi`: the version 阿麒 may read (ARC-010 §4, PRD-006 Q5). Confirmed rows only, and rapport,
 * review notes and source file names are never filled in, so they cannot reach a prompt.
 */
export interface LoadPartnersOptions {
  forAQi?: boolean;
}

function toProfile(row: MemberProfile, options: LoadPartnersOptions = {}): PartnerProfile {
  const b = obj(row.business);
  const referral = obj(b.referral as Prisma.JsonValue);
  const g = obj(row.gains);
  const r = !options.forAQi && row.rapport ? obj(row.rapport) : null;
  const business: ProfileBusiness = {
    company: str(b.company),
    title: str(b.title),
    years: str(b.years),
    services: strings(b.services),
    usp: strings(b.usp),
    idealCustomers: strings(b.idealCustomers),
    topClientTypes: strings(b.topClientTypes),
    contactSphere: strings(b.contactSphere),
    contactSphereTop3: strings(b.contactSphereTop3),
    referral: { general: str(referral.general), ideal: str(referral.ideal), dream: str(referral.dream), bad: str(referral.bad) },
    referralPhrase: str(b.referralPhrase),
    keywords: strings(b.keywords),
  };
  const gains: ProfileGains = {
    goals: strings(g.goals),
    accomplishments: strings(g.accomplishments),
    interests: strings(g.interests),
    networks: strings(g.networks),
    skills: strings(g.skills),
  };
  const rapport: ProfileRapport | null = r ? { hobbies: strings(r.hobbies), activities: strings(r.activities) } : null;
  const sources = Array.isArray(row.sources)
    ? row.sources.map((s) => {
        const o = obj(s as Prisma.JsonValue);
        return { file: str(o.file) ?? '', kind: str(o.kind) ?? 'other', formDate: str(o.formDate) };
      })
    : [];
  return {
    id: row.id,
    version: row.version,
    status: row.status,
    business,
    gains,
    rapport,
    industryTags: row.industryTags,
    sphereTags: row.sphereTags,
    top3Tags: row.top3Tags,
    customerTags: row.customerTags,
    formDate: row.formDate ? taipeiDateKey(row.formDate) : null,
    sources: options.forAQi ? [] : sources,
    reviewNotes: options.forAQi ? [] : row.reviewNotes,
  };
}

function periodLabel(from: Date, to: Date) {
  const f = taipeiDateKey(from).slice(5).replace('-', '/');
  const t = taipeiDateKey(to).slice(5).replace('-', '/');
  return `${f}–${t}`;
}

export async function loadPartners(options: LoadPartnersOptions = {}): Promise<Partner[]> {
  const members = await prisma.member.findMany({
    where: { category: 'member', isActive: true },
    orderBy: { displayName: 'asc' },
    select: { id: true, displayName: true, industry: true, joinedAt: true, mentorId: true },
  });
  const ids = members.map((m) => m.id);
  const nameById = new Map(members.map((m) => [m.id, m.displayName]));
  const now = new Date();

  const [profiles, sessions, periods] = await Promise.all([
    prisma.memberProfile.findMany({
      where: { memberId: { in: ids }, status: { in: options.forAQi ? ['confirmed'] : ['draft', 'confirmed'] } },
      orderBy: { version: 'desc' },
    }),
    prisma.meetingSession.findMany({
      where: {
        date: { lte: now },
        OR: [{ eventType: null }, { eventType: { isSet: false } }, { eventType: 'weekly_meeting' }],
      },
      orderBy: { date: 'desc' },
      take: RECENT_MEETINGS,
      select: { id: true, date: true },
    }),
    prisma.palmsPeriod.findMany({ where: { isCurrent: true }, orderBy: { to: 'desc' }, take: 6, select: { id: true, from: true, to: true } }),
  ]);

  // A confirmed version wins over a newer draft.
  const profileByMember = new Map<string, MemberProfile>();
  for (const row of profiles) {
    const current = profileByMember.get(row.memberId);
    if (!current || (current.status !== 'confirmed' && row.status === 'confirmed')) profileByMember.set(row.memberId, row);
  }

  const participations = sessions.length
    ? await prisma.participation.findMany({
        where: { sessionId: { in: sessions.map((s) => s.id) }, memberId: { in: ids } },
        select: { memberId: true, sessionId: true, status: true },
      })
    : [];
  const statusOf = new Map(participations.map((p) => [`${p.memberId}:${p.sessionId}`, p.status]));

  // Two newest distinct periods, oldest first.
  const distinct: typeof periods = [];
  for (const p of periods) {
    if (!distinct.some((d) => d.from.getTime() === p.from.getTime() && d.to.getTime() === p.to.getTime())) distinct.push(p);
    if (distinct.length === 2) break;
  }
  distinct.reverse();
  const palmsRows = distinct.length
    ? await prisma.palmsMemberRow.findMany({
        where: { periodId: { in: distinct.map((p) => p.id) }, memberId: { in: ids } },
        select: { periodId: true, memberId: true, oneToOnes: true, referralsGivenInside: true, referralsGivenOutside: true },
      })
    : [];

  // The imported 長冠軍產業鏈 (ARC-013) when there is one, else the version shipped with the site.
  let chainsByName = await chainMembership();
  if (!chainsByName) {
    chainsByName = new Map<string, string[]>();
    for (const chain of DEFAULT_INDUSTRY_CHAINS) {
      for (const name of chain.members) chainsByName.set(name, [...(chainsByName.get(name) ?? []), `${chain.id} ${chain.name}`]);
    }
  }

  return members.map((m) => {
    let consecutiveAbsent = 0;
    let streak = true;
    let absentRecent = 0;
    let substituteRecent = 0;
    for (const s of sessions) {
      const status = statusOf.get(`${m.id}:${s.id}`);
      const absent = status === 'absent' || status === 'medical';
      if (absent) absentRecent += 1;
      if (status === 'substitute') substituteRecent += 1;
      if (streak && absent) consecutiveAbsent += 1;
      else streak = false;
    }
    const palms = distinct.flatMap((p) => {
      const row = palmsRows.find((r) => r.periodId === p.id && r.memberId === m.id);
      return row
        ? [{ label: periodLabel(p.from, p.to), to: taipeiDateKey(p.to), oneToOnes: row.oneToOnes, referralsGiven: row.referralsGivenInside + row.referralsGivenOutside }]
        : [];
    });
    const signals: PartnerSignals = {
      meetingsCounted: sessions.length,
      lastMeetingDate: sessions[0] ? taipeiDateKey(sessions[0].date) : null,
      absentRecent,
      substituteRecent,
      consecutiveAbsent,
      palms,
    };
    const profileRow = profileByMember.get(m.id);
    return {
      id: m.id,
      name: m.displayName,
      industry: m.industry,
      joinedAt: m.joinedAt ? taipeiDateKey(m.joinedAt) : null,
      mentorName: m.mentorId ? (nameById.get(m.mentorId) ?? null) : null,
      chains: chainsByName.get(m.displayName) ?? [],
      profile: profileRow ? toProfile(profileRow, options) : null,
      signals,
    };
  });
}
