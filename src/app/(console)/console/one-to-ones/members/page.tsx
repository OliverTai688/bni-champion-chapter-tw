import { DraftBanner, PartnerLink, ProfileOnlyNotice } from '@/components/tbx/one-to-one/ui';
import { PageHeader } from '@/components/tbx/ui';
import { isStale } from '@/lib/one-to-one/score';
import { getProfileAccess } from '@/server/one-to-one/access';
import { loadPartners } from '@/server/one-to-one/partners';

export const dynamic = 'force-dynamic';

export default async function OneToOneMembersPage() {
  if (!(await getProfileAccess())) return <ProfileOnlyNotice />;
  const today = new Date();
  const partners = await loadPartners();
  const last = (p: (typeof partners)[number]) => p.signals.palms.at(-1);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="夥伴知識檔" description="每位在職夥伴的一對一表格整理結果。點名字看知識檔、時間軸和建議的對象。" />
      <DraftBanner />
      <div className="tb-card tb-table-wrap">
        <table className="tb-table">
          <thead>
            <tr>
              <th>夥伴</th>
              <th>行業標籤</th>
              <th>人脈圈前三名</th>
              <th>表格日期</th>
              <th>狀態</th>
              <th className="num">一對一（最近一期）</th>
            </tr>
          </thead>
          <tbody>
            {partners.map((p) => (
              <tr key={p.id}>
                <td>
                  <PartnerLink id={p.id} name={p.name} />
                </td>
                <td>{p.profile?.industryTags.join('、') || <span className="text-tb-faint">{p.industry ?? '—'}</span>}</td>
                <td>{p.profile?.business.contactSphereTop3.join('、') || <span className="text-tb-faint">—</span>}</td>
                <td className="tb-mono whitespace-nowrap">{p.profile?.formDate ?? '—'}</td>
                <td>
                  {!p.profile ? (
                    <span className="tb-chip tb-chip-plain">沒有表格</span>
                  ) : isStale(p.profile, today) ? (
                    <span className="tb-chip tb-chip-plain tb-chip-late">可能過期</span>
                  ) : p.profile.status === 'confirmed' ? (
                    <span className="tb-chip tb-chip-plain tb-chip-present">已確認</span>
                  ) : (
                    <span className="tb-chip tb-chip-plain tb-chip-gold">草稿</span>
                  )}
                </td>
                <td className="num">{last(p)?.oneToOnes ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
