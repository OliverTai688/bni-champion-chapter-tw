import 'server-only';

import { prisma } from '@/server/db/prisma';
import { taipeiDateKey } from '@/lib/tbx/labels';

export interface ProxyEntry {
  participationId: string;
  memberId: string | null;
  memberName: string;
  proxyName: string;
  arrivedAt: Date | null;
  registeredAt: Date | null;
  source: string | null;
  note: string | null;
}

export interface ProxyEvent {
  id: string;
  weekId: string;
  title: string;
  date: Date;
  entries: ProxyEntry[];
}

export interface ProxyMemberSummary {
  memberId: string | null;
  memberName: string;
  count: number;
  arrived: number;
  lastDate: Date;
  lastProxyName: string;
  /** Distinct proxy names, most used first. */
  proxyNames: string[];
}

export interface ProxyOverview {
  upcoming: ProxyEvent[];
  history: ProxyEvent[];
  members: ProxyMemberSummary[];
  months: number;
}

const SOURCE_LABEL: Record<string, string> = {
  member: '會員登記',
  leave_form: '請假表單',
  leader: '幹部登記',
  staff: '幹部登記',
  legacy_override: '舊版登記',
  self: '現場報到',
};

export function proxySourceLabel(source: string | null) {
  if (!source) return '—';
  return SOURCE_LABEL[source] ?? source;
}

/**
 * Every registered substitute (代理人): the upcoming events in full, plus the
 * past `months` of history with a per-member tally. Read only — it does not
 * create missing participation rows.
 */
export async function getProxyOverview(options: { months?: number; upcomingLimit?: number } = {}): Promise<ProxyOverview> {
  const months = options.months ?? 6;
  const today = new Date(`${taipeiDateKey()}T00:00:00.000Z`);
  const since = new Date(today);
  since.setUTCMonth(since.getUTCMonth() - months);

  const [upcomingSessions, rows] = await Promise.all([
    prisma.meetingSession.findMany({
      where: { status: { notIn: ['archived', 'canceled'] }, date: { gte: today } },
      orderBy: { date: 'asc' },
      take: options.upcomingLimit ?? 4,
      select: { id: true, weekId: true, title: true, date: true },
    }),
    prisma.participation.findMany({
      where: {
        kind: 'member',
        status: 'substitute',
        session: { status: { notIn: ['archived', 'canceled'] }, date: { gte: since } },
      },
      select: {
        id: true,
        sessionId: true,
        memberId: true,
        displayName: true,
        substituteName: true,
        substituteArrivedAt: true,
        intentAt: true,
        intentSource: true,
        note: true,
        session: { select: { id: true, weekId: true, title: true, date: true } },
      },
    }),
  ]);

  const byEvent = new Map<string, ProxyEvent>();
  for (const session of upcomingSessions) byEvent.set(session.id, { ...session, entries: [] });

  for (const row of rows) {
    let event = byEvent.get(row.sessionId);
    if (!event) {
      event = { ...row.session, entries: [] };
      byEvent.set(row.sessionId, event);
    }
    event.entries.push({
      participationId: row.id,
      memberId: row.memberId,
      memberName: row.displayName,
      proxyName: row.substituteName?.trim() || '代理人',
      arrivedAt: row.substituteArrivedAt,
      registeredAt: row.intentAt,
      source: row.intentSource,
      note: row.note,
    });
  }

  for (const event of byEvent.values()) {
    event.entries.sort((a, b) => a.memberName.localeCompare(b.memberName, 'zh-Hant'));
  }

  const events = [...byEvent.values()];
  const upcoming = events.filter((event) => event.date >= today).sort((a, b) => a.date.getTime() - b.date.getTime());
  const history = events
    .filter((event) => event.date < today && event.entries.length > 0)
    .sort((a, b) => b.date.getTime() - a.date.getTime());

  const tally = new Map<string, ProxyMemberSummary & { names: Map<string, number> }>();
  for (const event of history) {
    for (const entry of event.entries) {
      const key = entry.memberId ?? `name:${entry.memberName}`;
      let item = tally.get(key);
      if (!item) {
        item = {
          memberId: entry.memberId,
          memberName: entry.memberName,
          count: 0,
          arrived: 0,
          lastDate: event.date,
          lastProxyName: entry.proxyName,
          proxyNames: [],
          names: new Map(),
        };
        tally.set(key, item);
      }
      item.count += 1;
      if (entry.arrivedAt) item.arrived += 1;
      // History is newest first, so the first entry seen is the latest one.
      item.names.set(entry.proxyName, (item.names.get(entry.proxyName) ?? 0) + 1);
    }
  }

  const members = [...tally.values()]
    .map(({ names, ...item }) => ({
      ...item,
      proxyNames: [...names.entries()].sort((a, b) => b[1] - a[1]).map(([name]) => name),
    }))
    .sort((a, b) => b.count - a.count || b.lastDate.getTime() - a.lastDate.getTime());

  return { upcoming, history, members, months };
}

/** One 代理 at one meeting, as 阿麒 reports it. Either name can be unknown on old seat maps. */
export interface ProxyRecordEntry {
  /** 請代理的會員. */
  member: string | null;
  /** 實際到場的代理人. */
  proxy: string | null;
  /** The proxy checked in; null when nothing recorded it either way. */
  arrived: boolean | null;
  /** Where the record comes from: a registration (會員登記、請假表單…) or `座位表` only. */
  via: string;
}

export interface ProxyRecordEvent {
  eventKey: string;
  date: string;
  title: string;
  when: 'past' | 'today' | 'upcoming';
  /**
   * False for an upcoming Thursday with no meeting record. Registering 請假／代理 on the site creates the
   * record (ensureWeeklyEvent), so such a date simply has no registrations yet.
   */
  created: boolean;
  canceled: boolean;
  entries: ProxyRecordEntry[];
}

const SEAT_MAP_ONLY = '座位表';

/**
 * Every 代理 at the meetings dated `since`..`until` (YYYY-MM-DD, both included), past, today and
 * upcoming. Registrations (Participation status = substitute) come first. Meetings before October 2026
 * have no registrations, only seat maps with seats marked 代理: those seats carry the member's name on
 * the old maps and the proxy's name on newer ones, so a name on the member roster counts as the member.
 * Read only; private notes (請假原因) stay out.
 */
export async function listProxyRecords(range: { since: string; until: string }): Promise<ProxyRecordEvent[]> {
  const today = taipeiDateKey();
  const found = await prisma.meetingSession.findMany({
    where: {
      status: { not: 'archived' },
      date: { gte: new Date(`${range.since}T00:00:00.000Z`), lte: new Date(`${range.until}T00:00:00.000Z`) },
    },
    orderBy: { date: 'asc' },
    select: { id: true, weekId: true, title: true, date: true, status: true },
  });
  const sessions = found.filter((session) => session.status !== 'canceled');
  const whenOf = (dateKey: string) => (dateKey < today ? 'past' : dateKey === today ? 'today' : 'upcoming') as ProxyRecordEvent['when'];

  // Upcoming Thursdays nobody registered for yet have no meeting record; list them as having no 代理.
  const known = new Set(found.map((session) => session.date.toISOString().slice(0, 10)));
  const notCreated: ProxyRecordEvent[] = thursdaysBetween(range.since > today ? range.since : today, range.until)
    .filter((dateKey) => !known.has(dateKey))
    .map((dateKey) => ({ eventKey: dateKey, date: dateKey, title: weeklyTitle(dateKey), when: whenOf(dateKey), created: false, canceled: false, entries: [] }));
  const canceled: ProxyRecordEvent[] = found
    .filter((session) => session.status === 'canceled')
    .map((session) => {
      const dateKey = session.date.toISOString().slice(0, 10);
      return { eventKey: session.weekId, date: dateKey, title: session.title, when: whenOf(dateKey), created: true, canceled: true, entries: [] };
    });
  const byDate = (a: ProxyRecordEvent, b: ProxyRecordEvent) => a.date.localeCompare(b.date);
  if (sessions.length === 0) return [...notCreated, ...canceled].sort(byDate);
  const sessionIds = sessions.map((session) => session.id);

  const [registrations, seatMaps, roster] = await Promise.all([
    prisma.participation.findMany({
      where: { sessionId: { in: sessionIds }, kind: 'member', status: 'substitute' },
      select: { sessionId: true, displayName: true, substituteName: true, substituteArrivedAt: true, intentSource: true },
    }),
    prisma.seatMap.findMany({ where: { sessionId: { in: sessionIds } }, select: { id: true, sessionId: true, version: true } }),
    prisma.member.findMany({ where: { category: 'member' }, select: { displayName: true } }),
  ]);

  // The latest seat map of each meeting.
  const latestMap = new Map<string, { id: string; version: number }>();
  for (const map of seatMaps) {
    const current = latestMap.get(map.sessionId);
    if (!current || map.version > current.version) latestMap.set(map.sessionId, map);
  }
  const sessionOfMap = new Map([...latestMap.entries()].map(([sessionId, map]) => [map.id, sessionId]));
  const proxySeats = sessionOfMap.size
    ? await prisma.seatAssignment.findMany({
        where: {
          seatMapId: { in: [...sessionOfMap.keys()] },
          status: { notIn: ['canceled', 'released'] },
          OR: [{ role: '代理' }, { seat: { kind: 'proxy' } }],
        },
        select: { seatMapId: true, displayName: true, status: true },
      })
    : [];
  const memberNames = new Set(roster.map((member) => member.displayName.trim()));

  const recorded = sessions.map((session): ProxyRecordEvent => {
    const dateKey = session.date.toISOString().slice(0, 10);
    const entries: ProxyRecordEntry[] = [];
    const named = new Set<string>();
    for (const row of registrations.filter((item) => item.sessionId === session.id)) {
      // Some registrations hold the placeholder 代理人 instead of a name.
      const typed = row.substituteName?.trim();
      const proxy = typed && typed !== '代理人' ? typed : null;
      entries.push({ member: row.displayName.trim(), proxy, arrived: Boolean(row.substituteArrivedAt), via: proxySourceLabel(row.intentSource) });
      named.add(row.displayName.trim());
      if (proxy) named.add(proxy);
    }
    for (const seat of proxySeats.filter((item) => sessionOfMap.get(item.seatMapId) === session.id)) {
      const name = seat.displayName.trim();
      if (!name || named.has(name)) continue;
      named.add(name);
      const isMember = memberNames.has(name);
      entries.push({
        member: isMember ? name : null,
        proxy: isMember ? null : name,
        arrived: seat.status === 'checked_in' ? true : null,
        via: SEAT_MAP_ONLY,
      });
    }
    entries.sort((a, b) => (a.member ?? a.proxy ?? '').localeCompare(b.member ?? b.proxy ?? '', 'zh-Hant'));
    return {
      eventKey: session.weekId,
      date: dateKey,
      title: session.title,
      when: whenOf(dateKey),
      created: true,
      canceled: false,
      entries,
    };
  });
  return [...recorded, ...notCreated, ...canceled].sort(byDate);
}

/** Thursdays (weekly meeting day) from `since` to `until`, both YYYY-MM-DD and included. */
function thursdaysBetween(since: string, until: string) {
  const result: string[] = [];
  const day = new Date(`${since}T00:00:00.000Z`);
  day.setUTCDate(day.getUTCDate() + ((4 - day.getUTCDay() + 7) % 7));
  for (; result.length < 60 && day.toISOString().slice(0, 10) <= until; day.setUTCDate(day.getUTCDate() + 7)) {
    result.push(day.toISOString().slice(0, 10));
  }
  return result;
}

/** Same title ensureWeeklyEvent gives a new weekly meeting, e.g. 115/12/17 例會. */
function weeklyTitle(dateKey: string) {
  const [year, month, day] = dateKey.split('-');
  return `${Number(year) - 1911}/${month}/${day} 例會`;
}
