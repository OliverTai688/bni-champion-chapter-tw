import Link from 'next/link';
import { Upload } from 'lucide-react';
import { ProfileOnlyNotice } from '@/components/tbx/one-to-one/ui';
import { LeaderOnlyNotice } from '@/components/tbx/members/leader-only';
import { LinkMatrix, NetworkGraph, RelayPlaybooks } from '@/components/tbx/chains/interactive';
import { BoardExtras, CardsGrid, ChainBoard, ChainRelationsOverview, ClustersView, MemberRelations, RecruitGaps } from '@/components/tbx/chains/views';
import { Card, Empty, PageHeader } from '@/components/tbx/ui';
import { businessView, searchCards } from '@/lib/chains/data';
import { layoutNetwork, networkSummary, relayBooks, relayPairs } from '@/lib/chains/graph';
import { formatDateTime } from '@/lib/tbx/labels';
import { getCurrentChains } from '@/server/chains/store';
import { getProfileAccess } from '@/server/one-to-one/access';
import { isLeader } from '@/server/tbx/viewer';

export const dynamic = 'force-dynamic';

type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>;

// Same tabs as the 長冠軍產業鏈儀表板. Tabs marked profile are relationship data: in-office leaders only.
// The dashboard's 訪談紀錄 and 成長協調待辦 live in its own private database and are not imported.
const VIEWS = [
  { key: 'board', label: '總覽' },
  { key: 'net', label: '關係網', profile: true },
  { key: 'matrix', label: '連結矩陣', profile: true },
  { key: 'clusters', label: '群集與小隊', profile: true },
  { key: 'playbooks', label: '串連劇本' },
  { key: 'gaps', label: '缺口邀新' },
  { key: 'members', label: '會員' },
  { key: 'relations', label: '合作案例', profile: true },
] as const;

const DATA_LABEL: Record<string, string> = { 完整: '資料完整', 資料夾空: '一對一待補', 骨架: '只有基本資料' };
type ViewKey = (typeof VIEWS)[number]['key'];

function first(value: string | string[] | undefined) {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? '';
}

export default async function NetworkPage({ searchParams }: { searchParams: SearchParams }) {
  if (!(await isLeader())) return <LeaderOnlyNotice />;
  const params = await searchParams;
  const requested = first(params.view);
  const view: ViewKey = VIEWS.some((item) => item.key === requested) ? (requested as ViewKey) : 'board';
  const member = first(params.m).slice(0, 40);
  const query = first(params.q).slice(0, 40);
  const groupFilter = first(params.g).slice(0, 2);
  const dataFilter = first(params.d).slice(0, 10);
  const [current, profileAccess] = await Promise.all([getCurrentChains(), getProfileAccess()]);

  const header = (
    <PageHeader
      eyebrow="人脈與產業鏈"
      title="長冠軍產業鏈"
      description="分會的產業服務鍊、會員的事業名片、串連劇本和缺口。會員在會員區看得到總覽、名片、劇本和缺口；夥伴之間的關係與合作案例只給在任的領導團隊。"
      actions={
        profileAccess ? (
          <Link href="/console/network/import" className="tb-btn">
            <Upload className="h-4 w-4" aria-hidden="true" />
            匯入產業鏈儀表板
          </Link>
        ) : null
      }
    />
  );
  if (!current) {
    return (
      <div className="flex flex-col gap-5">
        {header}
        <Empty title="還沒有匯入產業鏈資料" hint="在任的領導團隊可以匯入「長冠軍產業鏈儀表板」的 HTML。" />
      </div>
    );
  }

  const data = current.data;
  const business = businessView(data);
  const photos = current.photoAssets;
  const MEMBER_BASE = '/console/network?view=members&m=';
  const PEER_BASE = '/console/network?view=matrix&m=';
  const memberHref = (name: string) => `${MEMBER_BASE}${encodeURIComponent(name)}`;
  const tabHref = (key: string) => `/console/network?view=${key}`;
  const groupNames = Object.fromEntries(data.groups.map((group) => [group.code, group.name]));
  const books = view === 'playbooks' ? relayBooks(business) : [];
  const quality = new Map(data.relationships.members.map((row) => [row.name, row.dataQuality]));
  const listHref = (patch: Record<string, string>) => {
    const next = new URLSearchParams({ view: 'members', ...(query ? { q: query } : {}), ...(groupFilter ? { g: groupFilter } : {}), ...(dataFilter ? { d: dataFilter } : {}), ...patch });
    for (const [key, value] of [...next.entries()]) if (!value) next.delete(key);
    return `/console/network?${next.toString()}`;
  };
  const listed = searchCards(business.cards, query).filter(
    (card) =>
      (!groupFilter ||
        card.group === groupFilter ||
        card.subs.some((code) => code.startsWith(groupFilter)) ||
        data.groups.some((group) => group.code === groupFilter && group.leader === card.name)) &&
      (!dataFilter || !profileAccess || quality.get(card.name) === dataFilter),
  );
  const restricted = VIEWS.find((item) => item.key === view && 'profile' in item) && !profileAccess;

  return (
    <div className="flex flex-col gap-5">
      {header}
      <p className="text-xs text-tb-muted">
        第 {current.version} 版・{current.source}・{formatDateTime(current.importedAt)} 由 {current.importedBy} 匯入
        {current.unmatched.length > 0 ? `・名冊對不到：${current.unmatched.join('、')}` : ''}
      </p>
      <nav className="tb-tabs" aria-label="產業鏈">
        {VIEWS.filter((item) => !('profile' in item) || profileAccess).map((item) => (
          <Link key={item.key} href={tabHref(item.key)} className="tb-tab" aria-current={item.key === view ? 'page' : undefined}>
            {item.label}
          </Link>
        ))}
      </nav>

      {restricted ? <ProfileOnlyNotice /> : null}

      {view === 'board' ? (
        <>
          <ChainBoard view={business} photos={photos} memberHref={memberHref} />
          <BoardExtras view={business} data={profileAccess ? data : undefined} photos={photos} memberHref={memberHref} />
        </>
      ) : null}

      {view === 'net' && profileAccess ? (
        <NetworkGraph
          layout={layoutNetwork(data)}
          summary={networkSummary(data)}
          industries={Object.fromEntries(data.cards.map((card) => [card.name, card.industry]))}
          groupNames={groupNames}
          photos={photos}
          peerHref={PEER_BASE}
          memberHref={MEMBER_BASE}
        />
      ) : null}

      {view === 'matrix' && profileAccess ? (
        <LinkMatrix
          key={member}
          data={data}
          photos={photos}
          initialPerson={data.cards.some((card) => card.name === member) ? member : (data.relationships.hot[0]?.name ?? data.cards[0].name)}
          initialMode={first(params.mode) === 'table' ? 'table' : 'peer'}
          memberHref={MEMBER_BASE}
        />
      ) : null}

      {view === 'clusters' && profileAccess ? <ClustersView data={data} photos={photos} memberHref={memberHref} /> : null}

      {view === 'members' && member ? (
        <div className="flex flex-col gap-3">
          <Link href={tabHref('members')} className="self-start text-sm font-semibold">
            ← 所有會員
          </Link>
          {profileAccess ? (
            <>
              <Link href={`${PEER_BASE}${encodeURIComponent(member)}`} className="tb-btn tb-btn-outline tb-btn-sm self-start">
                看夥伴關係圖
              </Link>
              <MemberRelations data={data} name={member} photos={photos} memberHref={memberHref} />
            </>
          ) : (
            <CardsGrid cards={business.cards.filter((card) => card.name === member)} photos={photos} />
          )}
          {!profileAccess ? <p className="text-xs text-tb-muted">夥伴之間的關係只開放給在任的領導團隊。</p> : null}
        </div>
      ) : null}

      {view === 'members' && !member ? (
        <div className="flex flex-col gap-3">
          <form className="flex gap-2" action="/console/network">
            <input type="hidden" name="view" value="members" />
            {groupFilter ? <input type="hidden" name="g" value={groupFilter} /> : null}
            {dataFilter ? <input type="hidden" name="d" value={dataFilter} /> : null}
            <input name="q" defaultValue={query} className="tb-input max-w-sm" placeholder="找姓名、行業、理想客戶，例如：裝修、醫生" />
            <button type="submit" className="tb-btn">
              搜尋
            </button>
          </form>
          <div className="flex flex-wrap gap-1.5 text-xs">
            {['', ...data.groups.map((group) => group.code)].map((code) => (
              <Link key={code || 'all'} href={listHref({ g: code })} className="tb-chip tb-chip-plain no-underline" aria-current={groupFilter === code ? 'true' : undefined} style={groupFilter === code ? { borderColor: 'var(--tb-text)' } : undefined}>
                {code ? `${code} 組` : '全部組別'}
              </Link>
            ))}
            {profileAccess ? (
              <>
                <span className="mx-1 w-px bg-tb-line" />
                {['', ...Object.keys(DATA_LABEL)].map((key) => (
                  <Link key={key || 'all'} href={listHref({ d: key })} className="tb-chip tb-chip-plain no-underline" aria-current={dataFilter === key ? 'true' : undefined} style={dataFilter === key ? { borderColor: 'var(--tb-text)' } : undefined}>
                    {key ? DATA_LABEL[key] : '全部資料'}
                  </Link>
                ))}
              </>
            ) : null}
            <span className="ml-auto text-tb-muted">{listed.length} 人</span>
          </div>
          <CardsGrid
            cards={listed}
            photos={photos}
            footer={(card) => (
              <Link href={memberHref(card.name)} className="self-start text-sm font-semibold">
                {profileAccess ? '看關係與案例 →' : '看名片 →'}
              </Link>
            )}
          />
        </div>
      ) : null}

      {view === 'playbooks' ? (
        <RelayPlaybooks books={books} pairs={profileAccess ? relayPairs(data, books) : undefined} photos={photos} groupNames={groupNames} />
      ) : null}
      {view === 'gaps' ? <RecruitGaps view={business} /> : null}
      {view === 'relations' && profileAccess ? <ChainRelationsOverview data={data} photos={photos} memberHref={memberHref} /> : null}

      {view === 'board' ? (
        <Card title="和網站其他地方的連結">
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-sm">
            <li>・一對一配對分數用這一版的子鏈判斷「同一條產業服務鍊」。</li>
            <li>・阿麒在群組和私訊可以回答產業鏈分組、某個行業找誰、夥伴的事業介紹；關係和案例只在工作室給在任幹部。</li>
            <li>・會員在會員區「產業鏈」頁看得到總覽、名片、串連劇本和缺口。</li>
          </ul>
        </Card>
      ) : null}
    </div>
  );
}
