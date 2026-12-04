import type { Metadata } from 'next';
import Link from 'next/link';
import { UsersRound } from 'lucide-react';
import { CopyChain } from '@/components/tbx/chain/copy-chain';
import { GuestCards, asChainEntry } from '@/components/tbx/chain/guest-cards';
import { chainFooter, formatChain } from '@/lib/a-qi/talent-chain';
import { upcomingChains } from '@/server/a-qi/talent-chain';
import { getViewer } from '@/server/tbx/viewer';

export const metadata: Metadata = { title: '人才接龍 | 長冠軍工具箱', robots: { index: false } };

type SearchParams = Promise<{ copy?: string }>;

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

function dayLabel(eventKey: string) {
  const date = new Date(`${eventKey}T00:00:00Z`);
  return `${date.getUTCMonth() + 1}/${date.getUTCDate()}（${WEEKDAYS[date.getUTCDay()]}）`;
}

function Shell({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto flex w-full max-w-[560px] flex-col gap-4 px-4 pb-16 pt-6">{children}</main>;
}

/**
 * Every date from today on that has a talent chain (PRD-009 R3; owner, 2026-12-03: past dates are left
 * out, the chain is where future meetings' guests come from). Opened from 「@阿麒 人才接龍」's card.
 */
export default async function UpcomingChainsPage({ searchParams }: { searchParams: SearchParams }) {
  const viewer = await getViewer();
  if (!viewer.leader && !viewer.member) {
    return (
      <Shell>
        <section className="tb-card flex flex-col gap-3 p-5">
          <h1 className="text-lg font-bold">人才接龍</h1>
          <p className="text-sm text-tb-muted">分會夥伴才看得到。在 LINE 裡打開會自動登入；還沒綁定的話，用 LINE 登入後選自己的名字。</p>
          <Link href={`/login?next=${encodeURIComponent('/chain')}`} className="tb-btn self-start no-underline">
            用 LINE 登入
          </Link>
        </section>
      </Shell>
    );
  }

  const query = await searchParams;
  const views = (await upcomingChains()).filter((view) => view.guests.length > 0);
  const total = views.reduce((sum, view) => sum + view.guests.length, 0);
  const copyFirst = query.copy === '1';
  // Every date's guests, then the notices and form once at the end (the latest chain's own, else the usual ones).
  const withFooter = [...views].reverse().find((view) => view.chain && (view.chain.footer.length > 0 || view.chain.links.length > 0));
  const text = [
    ...views.map((view) => formatChain({ eventKey: view.eventKey, entries: view.guests.map(asChainEntry), footer: false })),
    chainFooter(withFooter?.chain?.footer, withFooter?.chain?.links).join('\n'),
  ].join('\n\n');

  const copySection =
    views.length > 0 ? (
      <section className="tb-card flex flex-col gap-2 p-4" id="copy">
        <h2 className="text-sm font-bold">複製接龍文字</h2>
        <p className="text-xs text-tb-muted">今天以後每一天各一段，最後附上注意事項和問卷連結，照群組原本的格式，可以直接貼回 LINE。</p>
        <CopyChain text={text} autoFocus={copyFirst} />
      </section>
    ) : null;

  return (
    <Shell>
      <header className="flex flex-col gap-1">
        <div className="tb-eyebrow flex items-center gap-1">
          <UsersRound className="h-3.5 w-3.5" aria-hidden="true" />
          人才接龍
        </div>
        <h1 className="text-xl font-bold">
          今天以後・<span className="tb-num">{views.length}</span> 場 <span className="tb-num">{total}</span> 位來賓
        </h1>
        <p className="text-sm text-tb-muted">群組裡貼的人才接龍，阿麒依例會日期收在這裡；今天以前的不列。要加來賓，照原本的方式在群組接龍，或 @阿麒 說。</p>
      </header>

      {copyFirst ? copySection : null}

      {views.length === 0 ? <section className="tb-card p-5 text-sm text-tb-muted">今天以後還沒有人接龍。</section> : null}
      {views.map((view) => (
        <section key={view.eventKey} className="flex flex-col gap-2">
          <h2 className="flex items-baseline justify-between gap-2">
            <Link href={`/chain/${view.eventKey}`} className="text-lg font-bold">
              {dayLabel(view.eventKey)}・<span className="tb-num">{view.guests.length}</span> 位
            </Link>
            {view.hasMeeting ? null : <span className="tb-chip tb-chip-plain">例會尚未建立</span>}
          </h2>
          <GuestCards guests={view.guests} focus={null} />
        </section>
      ))}

      {copyFirst ? null : copySection}
    </Shell>
  );
}
