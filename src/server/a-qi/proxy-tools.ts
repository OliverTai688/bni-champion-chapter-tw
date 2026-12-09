import 'server-only';

import { taipeiDateKey } from '@/lib/tbx/labels';
import { prisma } from '@/server/db/prisma';
import { objectSchema, type AgentTool } from '@/server/agent/tools';
import { listProxyRecords, type ProxyRecordEntry } from '@/server/tbx/proxies';

/**
 * 代理人 lookup for 阿麒: who stood in for whom at past, today's and upcoming meetings. Read only, in every
 * place 阿麒 answers (groups, private chat with a bound member, 阿麒工作室). It leaves out 請假原因 and notes.
 */

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DEFAULT_PAST_DAYS = 56;
const NAMED_PAST_DAYS = 365;
const DEFAULT_FUTURE_DAYS = 60;
const MAX_RANGE_DAYS = 400;

function addDays(dateKey: string, days: number) {
  const date = new Date(`${dateKey}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function field(input: unknown, key: string, max: number) {
  const value = input && typeof input === 'object' ? (input as Record<string, unknown>)[key] : undefined;
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

/** The full names a short name may mean: the name itself, a member's alias, or a given name (睿紳 → 程睿紳). */
async function namesFor(query: string) {
  const members = await prisma.member.findMany({ select: { displayName: true, aliases: true } });
  const names = new Set([query]);
  for (const member of members) {
    const full = member.displayName.trim();
    const aliases = member.aliases ?? [];
    if (aliases.includes(query) || (query.length >= 2 && full.includes(query))) names.add(full);
  }
  return names;
}

function involves(entry: ProxyRecordEntry, names: Set<string>, query: string) {
  return [entry.member, entry.proxy].some((name) => name && (names.has(name) || name.includes(query)));
}

export const listProxiesTool: AgentTool = {
  name: 'list_proxies',
  description:
    '查例會的代理人：哪一場、哪位會員請代理、代理人是誰、代理人有沒有到。過去、今天、接下來的例會都查得到，還沒排座位表、甚至還沒建立的未來例會也查得到（會員可以先在網站登記未來幾週的請假和代理）。問「明天／下週誰請代理」「某某上次是誰代理」「某某這幾個月請過幾次代理」「某某代理過誰」都用這個。since、until 是 YYYY-MM-DD，給空字串用預設（過去 8 週到接下來 60 天；有給 name 時往前查一年）。name 是會員或代理人的名字（可以只給名字或別名），不限就給空字串。',
  inputSchema: objectSchema({
    since: { type: 'string', description: '從哪一場開始（含），YYYY-MM-DD；預設給空字串' },
    until: { type: 'string', description: '到哪一場為止（含），YYYY-MM-DD；預設給空字串' },
    name: { type: 'string', description: '只看跟這個人有關的代理（他請代理，或他當代理人）；不限給空字串' },
  }),
  async run(input) {
    const today = taipeiDateKey();
    const name = field(input, 'name', 40);
    const sinceInput = field(input, 'since', 10);
    const untilInput = field(input, 'until', 10);
    if (sinceInput && !DATE.test(sinceInput)) throw new Error('since 要是 YYYY-MM-DD 或空字串。');
    if (untilInput && !DATE.test(untilInput)) throw new Error('until 要是 YYYY-MM-DD 或空字串。');
    const until = untilInput || addDays(today, DEFAULT_FUTURE_DAYS);
    let since = sinceInput || addDays(today, -(name ? NAMED_PAST_DAYS : DEFAULT_PAST_DAYS));
    if (since > until) throw new Error('since 不能晚於 until。');
    if (since < addDays(until, -MAX_RANGE_DAYS)) since = addDays(until, -MAX_RANGE_DAYS);

    const events = await listProxyRecords({ since, until });
    const names = name ? await namesFor(name) : null;
    const shown = events
      .map((event) => ({ ...event, entries: names ? event.entries.filter((entry) => involves(entry, names, name)) : event.entries }))
      .filter((event) => !names || event.entries.length > 0);

    const asMember = new Map<string, number>();
    for (const event of shown) {
      if (event.when === 'upcoming') continue;
      for (const entry of event.entries) if (entry.member) asMember.set(entry.member, (asMember.get(entry.member) ?? 0) + 1);
    }

    return JSON.stringify({
      today,
      range: { since, until },
      name: name || null,
      matchedNames: names ? [...names] : null,
      events: shown,
      pastCountsByMember: Object.fromEntries([...asMember.entries()].sort((a, b) => b[1] - a[1])),
      note: [
        'member 是請代理的會員，proxy 是代理人。when：past 已經開過、today 今天、upcoming 還沒開。',
        'entries 是空的場次表示這場沒有代理紀錄；upcoming 的場次之後還可能有人登記。',
        'created=false 是還沒有人登記請假或代理的未來週四：網站登記時才會建立這天的例會，所以就是「目前沒有人登記代理」，不要說成例會還沒建立所以查不到。canceled=true 是取消的例會。',
        'via=座位表 的是 2026 年 10 月前的舊紀錄，只有座位表標了代理：member 是 null 表示不知道代理誰，proxy 是 null 表示座位表沒寫代理人的名字，不要猜。',
        'arrived=true 是代理人有簽到；false 是登記了但沒有簽到紀錄；null 是沒有紀錄。',
        'pastCountsByMember 只算已經開過和今天的場次。',
        '只有登記在網站或排進座位表的代理查得到；只在群組裡說過、還沒登記的查不到，要說查不到，請對方到網站登記代理或問幹部。',
        '不要寫出請假原因。',
      ].join(''),
    });
  },
};
