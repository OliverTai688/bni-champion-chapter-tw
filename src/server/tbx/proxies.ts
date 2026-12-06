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
