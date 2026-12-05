import Link from 'next/link';
import { Upload } from 'lucide-react';
import { ProfileOnlyNotice } from '@/components/tbx/one-to-one/ui';
import { LeaderOnlyNotice } from '@/components/tbx/members/leader-only';
import { CardsGrid, ChainBoard, ChainRelationsOverview, MemberRelations, Playbooks, RecruitGaps } from '@/components/tbx/chains/views';
import { Card, Empty, PageHeader } from '@/components/tbx/ui';
import { businessView, searchCards } from '@/lib/chains/data';
import { formatDateTime } from '@/lib/tbx/labels';
import { getCurrentChains } from '@/server/chains/store';
import { getProfileAccess } from '@/server/one-to-one/access';
import { isLeader } from '@/server/tbx/viewer';

export const dynamic = 'force-dynamic';

type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>;

const VIEWS = [
  { key: 'board', label: '總覽' },
  { key: 'members', label: '會員' },
  { key: 'playbooks', label: '串連劇本' },
  { key: 'gaps', label: '缺口邀新' },
  { key: 'relations', label: '關係與案例', profile: true },
] as const;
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
  const memberHref = (name: string) => `/console/network?view=members&m=${encodeURIComponent(name)}`;
  const tabHref = (key: string) => `/console/network?view=${key}`;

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

      {view === 'board' ? <ChainBoard view={business} photos={photos} memberHref={memberHref} /> : null}

      {view === 'members' && member ? (
        <div className="flex flex-col gap-3">
          <Link href={tabHref('members')} className="self-start text-sm font-semibold">
            ← 所有會員
          </Link>
          {profileAccess ? (
            <MemberRelations data={data} name={member} photos={photos} memberHref={memberHref} />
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
            <input name="q" defaultValue={query} className="tb-input max-w-sm" placeholder="找姓名、行業、理想客戶，例如：裝修、醫生" />
            <button type="submit" className="tb-btn">
              搜尋
            </button>
          </form>
          <CardsGrid
            cards={searchCards(business.cards, query)}
            photos={photos}
            footer={(card) => (
              <Link href={memberHref(card.name)} className="self-start text-sm font-semibold">
                {profileAccess ? '看關係與案例 →' : '看名片 →'}
              </Link>
            )}
          />
        </div>
      ) : null}

      {view === 'playbooks' ? <Playbooks view={business} /> : null}
      {view === 'gaps' ? <RecruitGaps view={business} /> : null}
      {view === 'relations' ? (
        profileAccess ? (
          <ChainRelationsOverview data={data} photos={photos} memberHref={memberHref} />
        ) : (
          <ProfileOnlyNotice />
        )
      ) : null}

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
