import { notFound } from 'next/navigation';
import { DraftBanner, PartnerLink, ProfileOnlyNotice, ProfileView, ReasonList } from '@/components/tbx/one-to-one/ui';
import { Card, Empty, PageHeader } from '@/components/tbx/ui';
import { scorePair, type Partner } from '@/lib/one-to-one/score';
import { getProfileAccess } from '@/server/one-to-one/access';
import { loadPartners } from '@/server/one-to-one/partners';

export const dynamic = 'force-dynamic';

/** Tags on one side that the other partner matches: their industry, or a shared customer type. */
function hitsFor(self: Partner, other: Partner) {
  if (!self.profile || !other.profile) return [];
  const otherIndustry = other.profile.industryTags;
  return [
    ...otherIndustry.filter((tag) => self.profile?.sphereTags.includes(tag)),
    ...self.profile.industryTags.filter((tag) => other.profile?.sphereTags.includes(tag)),
    ...self.profile.customerTags.filter((tag) => other.profile?.customerTags.includes(tag)),
  ];
}

export default async function OneToOnePairPage({ params }: { params: Promise<{ pairKey: string }> }) {
  if (!(await getProfileAccess())) return <ProfileOnlyNotice />;
  const { pairKey } = await params;
  const [idA, idB] = pairKey.split('_');
  const partners = await loadPartners();
  const a = partners.find((p) => p.id === idA);
  const b = partners.find((p) => p.id === idB);
  if (!a || !b || a.id === b.id) notFound();
  const today = new Date();
  const result = scorePair(a, b, today);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={`${a.name} × ${b.name}`}
        description={`${a.profile?.industryTags.join('、') || a.industry || ''} 和 ${b.profile?.industryTags.join('、') || b.industry || ''}。金色標籤是兩人對得上的地方。`}
      />
      <DraftBanner />
      <Card
        title={
          <>
            兩方訊號 <span className="tb-num ml-1 text-2xl text-tb-gold">{result.score}</span> 分
          </>
        }
      >
        <ReasonList reasons={result.reasons} />
        {result.warnings.map((w) => (
          <p key={w} className="mt-2 text-sm text-tb-late">
            {w}
          </p>
        ))}
        <p className="mt-3 text-xs text-tb-faint">還沒有一對一紀錄和群組事項，所以「上次一對一」「群組需求」這兩類訊號這一版還沒算進去。</p>
      </Card>
      <div className="grid gap-5 lg:grid-cols-2">
        {[a, b].map((p, i) => (
          <Card key={p.id} title={<PartnerLink id={p.id} name={p.name} />}>
            {p.profile ? <ProfileView profile={p.profile} hits={hitsFor(p, i === 0 ? b : a)} /> : <Empty title="還沒有一對一表格" />}
          </Card>
        ))}
      </div>
    </div>
  );
}
