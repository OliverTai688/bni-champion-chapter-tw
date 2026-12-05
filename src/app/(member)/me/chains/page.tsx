import Link from 'next/link';
import { RelayPlaybooks } from '@/components/tbx/chains/interactive';
import { BoardExtras, CardsGrid, ChainBoard, RecruitGaps } from '@/components/tbx/chains/views';
import { Empty } from '@/components/tbx/ui';
import { businessView, searchCards } from '@/lib/chains/data';
import { relayBooks } from '@/lib/chains/graph';
import { getCurrentChains } from '@/server/chains/store';

// Members see the business level only (ARC-013): groups, sub-chains, business cards, playbooks, gaps.
// Relationships and cases stay on the leaders' page. The member layout already requires a signed-in member.

type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>;

const VIEWS = [
  { key: 'board', label: '總覽' },
  { key: 'cards', label: '夥伴名片' },
  { key: 'playbooks', label: '串連劇本' },
  { key: 'gaps', label: '缺口邀新' },
] as const;

function first(value: string | string[] | undefined) {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? '';
}

export default async function MemberChainsPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const view = VIEWS.some((item) => item.key === first(params.view)) ? first(params.view) : 'board';
  const query = first(params.q).slice(0, 40);
  const current = await getCurrentChains();
  const business = current ? businessView(current.data) : null;
  const groupNames = Object.fromEntries((business?.groups ?? []).map((group) => [group.code, group.name]));
  const cardHref = (name: string) => `/me/chains?view=cards&q=${encodeURIComponent(name)}`;

  return (
    <>
      <div>
        <div className="tb-eyebrow">長冠軍產業鏈</div>
        <h1 className="mt-1 text-2xl font-bold">產業鏈與夥伴名片</h1>
        <p className="mt-1 text-sm text-tb-muted">分會的產業服務鍊、每位夥伴在做什麼、理想客戶是誰。想找某個行業的夥伴，到「夥伴名片」搜尋。</p>
      </div>
      {!current || !business ? (
        <Empty title="產業鏈資料還沒匯入" />
      ) : (
        <>
          <nav className="tb-tabs" aria-label="產業鏈">
            {VIEWS.map((item) => (
              <Link key={item.key} href={`/me/chains?view=${item.key}`} className="tb-tab" aria-current={item.key === view ? 'page' : undefined}>
                {item.label}
              </Link>
            ))}
          </nav>
          {view === 'board' ? (
            <>
              <ChainBoard view={business} photos={current.photoAssets} memberHref={cardHref} />
              <BoardExtras view={business} photos={current.photoAssets} memberHref={cardHref} />
            </>
          ) : null}
          {view === 'cards' ? (
            <div className="flex flex-col gap-3">
              <form className="flex gap-2" action="/me/chains">
                <input type="hidden" name="view" value="cards" />
                <input name="q" defaultValue={query} className="tb-input" placeholder="找姓名、行業、客戶，例如：裝修" />
                <button type="submit" className="tb-btn">
                  搜尋
                </button>
              </form>
              <CardsGrid cards={searchCards(current.data.cards, query)} photos={current.photoAssets} />
            </div>
          ) : null}
          {/* No `pairs`: members see the hand-offs, not who has worked with whom. */}
          {view === 'playbooks' ? <RelayPlaybooks books={relayBooks(business)} photos={current.photoAssets} groupNames={groupNames} /> : null}
          {view === 'gaps' ? <RecruitGaps view={business} /> : null}
        </>
      )}
    </>
  );
}
