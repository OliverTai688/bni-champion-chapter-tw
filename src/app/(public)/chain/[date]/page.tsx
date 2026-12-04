import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronLeft, ChevronRight, Link2, UsersRound } from 'lucide-react';
import { CopyChain } from '@/components/tbx/chain/copy-chain';
import { GuestCards, asChainEntry } from '@/components/tbx/chain/guest-cards';
import { formatChain, formatChains } from '@/lib/a-qi/talent-chain';
import { taipeiDateKey } from '@/lib/tbx/labels';
import { chainForDate, listChainDates, upcomingChains } from '@/server/a-qi/talent-chain';
import { getViewer } from '@/server/tbx/viewer';

export const metadata: Metadata = { title: '人才接龍 | 長冠軍工具箱', robots: { index: false } };

type Params = Promise<{ date: string }>;
type SearchParams = Promise<{ copy?: string; focus?: string }>;

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

function Shell({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto flex w-full max-w-[560px] flex-col gap-4 px-4 pb-16 pt-6">{children}</main>;
}

function dayLabel(eventKey: string) {
  const date = new Date(`${eventKey}T00:00:00Z`);
  return `${date.getUTCMonth() + 1}/${date.getUTCDate()}（${WEEKDAYS[date.getUTCDay()]}）`;
}

function addDays(eventKey: string, days: number) {
  const date = new Date(`${eventKey}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/**
 * One date's 人才接龍 (PRD-009 R3, TC-004), opened from 阿麒's chain card through LIFF. Members and
 * leaders only; never on a page that needs no sign-in. Everything here is what the group posted.
 */
export default async function ChainPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const { date } = await params;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) notFound();

  const viewer = await getViewer();
  if (!viewer.leader && !viewer.member) {
    return (
      <Shell>
        <section className="tb-card flex flex-col gap-3 p-5">
          <h1 className="text-lg font-bold">人才接龍</h1>
          <p className="text-sm text-tb-muted">分會夥伴才看得到。在 LINE 裡打開會自動登入；還沒綁定的話，用 LINE 登入後選自己的名字。</p>
          <Link href={`/login?next=${encodeURIComponent(`/chain/${date}`)}`} className="tb-btn self-start no-underline">
            用 LINE 登入
          </Link>
        </section>
      </Shell>
    );
  }

  const query = await searchParams;
  // From a date not yet past, the copy also carries the later dates, the way the group posts them.
  const [view, dates, upcoming] = await Promise.all([
    chainForDate(date),
    listChainDates(),
    date >= taipeiDateKey() ? upcomingChains() : Promise.resolve([]),
  ]);
  const focus = typeof query.focus === 'string' && /^[a-f0-9]{24}$/i.test(query.focus) ? query.focus : null;
  const copyFirst = query.copy === '1';
  const onlyThis = view.guests.length > 0 ? formatChain({ eventKey: date, entries: view.guests.map(asChainEntry), notices: view.chain?.footer, links: view.chain?.links }) : '';
  const fromHere = [view, ...upcoming.filter((item) => item.eventKey > date)].filter((item) => item.guests.length > 0);
  const choices =
    fromHere.length > 1
      ? [
          {
            label: '這天以後全部',
            text: formatChains(fromHere.map((item) => ({ eventKey: item.eventKey, entries: item.guests.map(asChainEntry), notices: item.chain?.footer, links: item.chain?.links }))),
          },
          { label: '只有這一天', text: onlyThis },
        ]
      : [{ label: '只有這一天', text: onlyThis }];
  const others = dates.filter((item) => item.eventKey !== date);

  const copySection =
    view.guests.length > 0 ? (
      <section className="tb-card flex flex-col gap-2 p-4" id="copy">
        <h2 className="text-sm font-bold">複製接龍文字</h2>
        <p className="text-xs text-tb-muted">
          照群組最近的寫法（含注意事項和問卷連結），編號從 1 開始，可以直接貼回 LINE。{choices.length > 1 ? '之後的日期接在後面，用「12/17」一行開頭，注意事項和連結放最後。' : ''}
        </p>
        <CopyChain choices={choices} autoFocus={copyFirst} />
      </section>
    ) : null;

  return (
    <Shell>
      <header className="flex flex-col gap-1">
        <div className="tb-eyebrow flex items-center gap-1">
          <UsersRound className="h-3.5 w-3.5" aria-hidden="true" />
          人才接龍
        </div>
        <div className="flex items-center justify-between gap-2">
          <Link href={`/chain/${addDays(date, -7)}`} className="tb-btn tb-btn-quiet tb-btn-sm no-underline" aria-label="上一週">
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </Link>
          <h1 className="text-xl font-bold">
            {dayLabel(date)}・<span className="tb-num">{view.guests.length}</span> 位來賓
          </h1>
          <Link href={`/chain/${addDays(date, 7)}`} className="tb-btn tb-btn-quiet tb-btn-sm no-underline" aria-label="下一週">
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
        <p className="text-sm text-tb-muted">
          群組裡貼的人才接龍，阿麒依日期收在這裡。{view.hasMeeting ? '' : '這天的例會還沒建立。'}要加來賓，照原本的方式在群組接龍，或 @阿麒 說。
        </p>
      </header>

      {others.length > 0 ? (
        <nav aria-label="其他日期" className="flex gap-1 overflow-x-auto">
          <Link href="/chain" className="tb-chip tb-chip-plain shrink-0 no-underline">
            今天以後全部
          </Link>
          {others.map((item) => (
            <Link key={item.eventKey} href={`/chain/${item.eventKey}`} className="tb-chip tb-chip-plain shrink-0 no-underline">
              {dayLabel(item.eventKey)} <span className="tb-num">{item.guests}</span>
            </Link>
          ))}
        </nav>
      ) : null}

      {copyFirst ? copySection : null}

      {view.guests.length === 0 ? (
        <section className="tb-card p-5 text-sm text-tb-muted">這天還沒有人接龍。</section>
      ) : (
        <GuestCards eventKey={date} guests={view.guests} focus={focus} />
      )}

      {view.chain && (view.chain.footer.length > 0 || view.chain.links.length > 0) ? (
        <section className="tb-card flex flex-col gap-2 p-4">
          <h2 className="text-sm font-bold">注意事項</h2>
          <ul className="flex flex-col gap-1 text-sm">
            {view.chain.footer.map((line, index) => (
              <li key={index}>{line}</li>
            ))}
          </ul>
          {view.chain.links.map((link) => (
            <a key={link} href={link} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-sm">
              <Link2 className="h-4 w-4" aria-hidden="true" />
              {link}
            </a>
          ))}
        </section>
      ) : null}

      {copyFirst ? null : copySection}
    </Shell>
  );
}
