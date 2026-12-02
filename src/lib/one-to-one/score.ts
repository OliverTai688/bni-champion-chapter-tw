// Pair signals, time signals and attention flags for the one-to-one workbench (ARC-010 §5).
// Pure functions: the server loads the data, these only compute. Safe on client and server.

export interface ProfileBusiness {
  company: string | null;
  title: string | null;
  years: string | null;
  services: string[];
  usp: string[];
  idealCustomers: string[];
  topClientTypes: string[];
  contactSphere: string[];
  contactSphereTop3: string[];
  referral: { general: string | null; ideal: string | null; dream: string | null; bad: string | null };
  referralPhrase: string | null;
  keywords: string[];
}

export interface ProfileGains {
  goals: string[];
  accomplishments: string[];
  interests: string[];
  networks: string[];
  skills: string[];
}

export interface ProfileRapport {
  hobbies: string[];
  activities: string[];
}

export interface PartnerProfile {
  id: string;
  version: number;
  status: string;
  business: ProfileBusiness;
  gains: ProfileGains;
  rapport: ProfileRapport | null;
  industryTags: string[];
  sphereTags: string[];
  top3Tags: string[];
  customerTags: string[];
  formDate: string | null;
  sources: Array<{ file: string; kind: string; formDate: string | null }>;
  reviewNotes: string[];
}

export interface PalmsPoint {
  label: string;
  to: string;
  oneToOnes: number;
  referralsGiven: number;
}

export interface PartnerSignals {
  meetingsCounted: number;
  lastMeetingDate: string | null;
  absentRecent: number;
  substituteRecent: number;
  consecutiveAbsent: number;
  /** Oldest first, at most two periods. */
  palms: PalmsPoint[];
}

export interface Partner {
  id: string;
  name: string;
  industry: string | null;
  joinedAt: string | null;
  mentorName: string | null;
  chains: string[];
  profile: PartnerProfile | null;
  signals: PartnerSignals;
}

export interface Reason {
  points: number;
  text: string;
  source: string;
}

export const WEIGHTS = {
  sphere: 3,
  top3: 2,
  mutual: 3,
  customer: 1,
  customerMax: 3,
  chain: 2,
  newbie: 1,
  sameIndustry: -3,
} as const;

export const STALE_DAYS = 365;
export const NEWBIE_DAYS = 90;

const DAY_MS = 86_400_000;

export function daysSince(date: string | null, today: Date) {
  if (!date) return null;
  return Math.floor((today.getTime() - new Date(`${date.slice(0, 10)}T00:00:00+08:00`).getTime()) / DAY_MS);
}

export function pairKey(a: string, b: string) {
  return [a, b].sort().join('_');
}

export function isStale(profile: PartnerProfile | null, today: Date) {
  const age = daysSince(profile?.formDate ?? null, today);
  return age !== null && age > STALE_DAYS;
}

export function isNewbie(partner: Partner, today: Date) {
  const age = daysSince(partner.joinedAt, today);
  return age !== null && age <= NEWBIE_DAYS;
}

function sphereReasons(from: Partner, to: Partner) {
  const fp = from.profile;
  const tp = to.profile;
  if (!fp || !tp) return null;
  const hit = tp.industryTags.find((tag) => fp.sphereTags.includes(tag) || fp.top3Tags.includes(tag));
  if (!hit) return null;
  const top3 = fp.top3Tags.includes(hit);
  return {
    points: WEIGHTS.sphere + (top3 ? WEIGHTS.top3 : 0),
    text: `${from.name} 的人脈圈有「${hit}」${top3 ? '（前三名）' : ''}`,
    source: `${from.name} 的一對一表格`,
  } satisfies Reason;
}

/** Score and reasons for one pair. Higher means "more likely worth a one-to-one", nothing more. */
export function scorePair(a: Partner, b: Partner, today: Date) {
  const reasons: Reason[] = [];
  const warnings: string[] = [];
  for (const p of [a, b]) {
    if (!p.profile) warnings.push(`${p.name} 還沒有知識檔`);
    else if (isStale(p.profile, today)) warnings.push(`${p.name} 的表格超過一年，可能過期`);
  }

  if (a.profile && b.profile) {
    const same = a.profile.industryTags.find((tag) => b.profile?.industryTags.includes(tag));
    if (same) reasons.push({ points: WEIGHTS.sameIndustry, text: `同一個行業「${same}」，可能競爭`, source: '知識檔的行業標籤' });

    const ab = sphereReasons(a, b);
    const ba = sphereReasons(b, a);
    if (ab) reasons.push(ab);
    if (ba) reasons.push(ba);
    if (ab && ba) reasons.push({ points: WEIGHTS.mutual, text: '雙向互補', source: '兩人的人脈圈' });

    const customers = a.profile.customerTags.filter((tag) => b.profile?.customerTags.includes(tag));
    if (customers.length) {
      reasons.push({
        points: Math.min(customers.length * WEIGHTS.customer, WEIGHTS.customerMax),
        text: `共同客戶：${customers.join('、')}`,
        source: '理想客戶、前 10 名客戶',
      });
    }
  }

  const chains = a.chains.filter((chain) => b.chains.includes(chain));
  if (chains.length) reasons.push({ points: WEIGHTS.chain, text: `同一條產業服務鍊：${chains.join('、')}`, source: '分會產業服務鍊（2026-02-28 第 1.1 版）' });

  if (isNewbie(a, today) || isNewbie(b, today)) {
    const who = [a, b].filter((p) => isNewbie(p, today)).map((p) => p.name).join('、');
    reasons.push({ points: WEIGHTS.newbie, text: `${who} 是 90 天內的新會員`, source: '入會日期' });
  }

  return { score: reasons.reduce((sum, r) => sum + r.points, 0), reasons, warnings };
}

export interface RankedPair {
  a: Partner;
  b: Partner;
  key: string;
  score: number;
  reasons: Reason[];
  warnings: string[];
}

export function rankPairs(partners: Partner[], today: Date): RankedPair[] {
  const out: RankedPair[] = [];
  for (let i = 0; i < partners.length; i += 1) {
    for (let j = i + 1; j < partners.length; j += 1) {
      const a = partners[i];
      const b = partners[j];
      out.push({ a, b, key: pairKey(a.id, b.id), ...scorePair(a, b, today) });
    }
  }
  return out.sort((x, y) => y.score - x.score);
}

export interface TimelineEvent {
  date: string;
  kind: string;
  tone: 'ok' | 'late' | 'bad' | 'gold' | 'plain';
  text: string;
  source: string;
}

export function palmsDrop(signals: PartnerSignals) {
  const [prev, last] = signals.palms;
  if (!prev || !last) return null;
  if (last.oneToOnes < prev.oneToOnes && (last.oneToOnes === 0 || prev.oneToOnes - last.oneToOnes >= 2)) {
    return { prev, last };
  }
  return null;
}

export function zeroReferrals(partner: Partner, today: Date) {
  const { palms } = partner.signals;
  return palms.length === 2 && palms.every((p) => p.referralsGiven === 0) && !isNewbie(partner, today);
}

/** Things that happened to one partner, newest first. */
export function buildTimeline(partner: Partner, today: Date): TimelineEvent[] {
  const events: TimelineEvent[] = [];
  const { profile, signals } = partner;
  if (partner.joinedAt) {
    const age = daysSince(partner.joinedAt, today);
    events.push({
      date: partner.joinedAt,
      kind: '入會',
      tone: 'ok',
      text: age !== null && age <= NEWBIE_DAYS ? `入會（第 ${age} 天）` : '入會',
      source: '名冊',
    });
  }
  if (partner.mentorName && isNewbie(partner, today)) {
    events.push({ date: partner.joinedAt ?? '', kind: '導師', tone: 'plain', text: `導師是 ${partner.mentorName}`, source: '名冊' });
  }
  if (profile?.formDate) {
    events.push({
      date: profile.formDate,
      kind: '表格',
      tone: isStale(profile, today) ? 'late' : 'plain',
      text: isStale(profile, today) ? '一對一表格超過一年，可能過期' : '一對一表格',
      source: profile.sources.map((s) => s.file).join('、') || '一對一表格',
    });
  }
  const drop = palmsDrop(signals);
  if (drop) {
    events.push({
      date: drop.last.to,
      kind: 'PALMS',
      tone: 'late',
      text: `一對一次數 ${drop.prev.oneToOnes} → ${drop.last.oneToOnes}（${drop.prev.label} → ${drop.last.label}）`,
      source: 'PALMS 匯入',
    });
  }
  if (zeroReferrals(partner, today)) {
    events.push({ date: signals.palms[1].to, kind: 'PALMS', tone: 'late', text: '連續兩期送出引薦是 0', source: 'PALMS 匯入' });
  }
  if (signals.consecutiveAbsent >= 2 && signals.lastMeetingDate) {
    events.push({ date: signals.lastMeetingDate, kind: '出席', tone: 'bad', text: `最近連續 ${signals.consecutiveAbsent} 場請假`, source: '例會出席' });
  }
  if (signals.substituteRecent >= 2 && signals.lastMeetingDate) {
    events.push({
      date: signals.lastMeetingDate,
      kind: '出席',
      tone: 'late',
      text: `最近 ${signals.meetingsCounted} 場請代理 ${signals.substituteRecent} 次`,
      source: '例會出席',
    });
  }
  return events.filter((e) => e.date).sort((x, y) => y.date.localeCompare(x.date));
}

/** Short reasons a partner may need the consultant's attention. Empty means nothing stands out. */
export function attentionReasons(partner: Partner, today: Date) {
  const why: string[] = [];
  if (!partner.profile) why.push('沒有一對一表格');
  else if (isStale(partner.profile, today)) why.push('表格超過一年');
  if (partner.signals.consecutiveAbsent >= 3) why.push(`連續 ${partner.signals.consecutiveAbsent} 場請假`);
  const drop = palmsDrop(partner.signals);
  if (drop) why.push(`一對一 ${drop.prev.oneToOnes}→${drop.last.oneToOnes}`);
  if (zeroReferrals(partner, today)) why.push('兩期沒送引薦');
  const age = daysSince(partner.joinedAt, today);
  if (age !== null && age <= NEWBIE_DAYS) why.push(`新會員第 ${age} 天`);
  return why;
}
