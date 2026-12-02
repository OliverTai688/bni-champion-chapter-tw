import { notFound } from 'next/navigation';
import { DraftBanner, PairLink, ProfileOnlyNotice, ProfileView, ReasonList, Score, TONE_CHIP } from '@/components/tbx/one-to-one/ui';
import { Card, Empty, PageHeader } from '@/components/tbx/ui';
import { buildTimeline, pairKey, scorePair } from '@/lib/one-to-one/score';
import { getProfileAccess } from '@/server/one-to-one/access';
import { loadPartners } from '@/server/one-to-one/partners';

export const dynamic = 'force-dynamic';

export default async function OneToOnePartnerPage({ params }: { params: Promise<{ memberId: string }> }) {
  if (!(await getProfileAccess())) return <ProfileOnlyNotice />;
  const { memberId } = await params;
  const today = new Date();
  const partners = await loadPartners();
  const partner = partners.find((p) => p.id === memberId);
  if (!partner) notFound();

  const best = partner.profile
    ? partners
        .filter((p) => p.id !== partner.id && p.profile)
        .map((p) => ({ p, ...scorePair(partner, p, today) }))
        .sort((x, y) => y.score - x.score)
        .slice(0, 8)
    : [];
  const timeline = buildTimeline(partner, today);
  const palms = partner.signals.palms;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow={partner.industry ?? undefined}
        title={partner.name}
        description={[
          partner.joinedAt ? `${partner.joinedAt} 入會` : null,
          partner.mentorName ? `導師 ${partner.mentorName}` : null,
          partner.chains.length ? `產業服務鍊：${partner.chains.join('、')}` : null,
        ]
          .filter(Boolean)
          .join('・')}
      />
      <DraftBanner />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="flex flex-col gap-5">
          <Card title="建議的對象" aside={<span>依兩方訊號排序</span>} bodyClassName="flex flex-col">
            {best.length ? (
              best.map((x) => (
                <div key={x.p.id} className="flex items-start gap-3 border-t border-tb-line px-5 py-3 first:border-t-0">
                  <Score value={x.score} />
                  <div className="min-w-0 flex-1">
                    <PairLink pairKey={pairKey(partner.id, x.p.id)} a={partner.name} b={x.p.name} />
                    <div className="mt-1">
                      <ReasonList reasons={x.reasons} limit={2} />
                    </div>
                  </div>
                </div>
              ))
            ) : (
              <p className="px-5 py-4 text-sm text-tb-muted">沒有知識檔，還不能比對。</p>
            )}
          </Card>
          <Card title="時間軸" bodyClassName="flex flex-col">
            {timeline.length ? (
              timeline.map((e) => (
                <div key={`${e.kind}-${e.text}`} className="flex gap-3 border-t border-tb-line px-5 py-3 first:border-t-0">
                  <span className="tb-mono w-[6.5em] shrink-0 text-tb-faint">{e.date}</span>
                  <div className="min-w-0">
                    <span className={TONE_CHIP[e.tone]}>{e.kind}</span> <span className="text-sm">{e.text}</span>
                    <p className="text-xs text-tb-faint">{e.source}</p>
                  </div>
                </div>
              ))
            ) : (
              <p className="px-5 py-4 text-sm text-tb-muted">沒有時序訊號。</p>
            )}
          </Card>
          <Card title="出席與 PALMS">
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-tb-faint">最近 {partner.signals.meetingsCounted} 場例會</dt>
                <dd>
                  請假 {partner.signals.absentRecent}・代理 {partner.signals.substituteRecent}
                </dd>
              </div>
              {palms.map((p) => (
                <div key={p.label}>
                  <dt className="text-tb-faint">PALMS {p.label}</dt>
                  <dd>
                    一對一 {p.oneToOnes}・送出引薦 {p.referralsGiven}
                  </dd>
                </div>
              ))}
            </dl>
          </Card>
        </div>
        <Card title="知識檔">
          {partner.profile ? <ProfileView profile={partner.profile} /> : <Empty title="還沒有一對一表格" hint="資料夾裡沒有這位夥伴的表格，或還沒有匯入。" />}
        </Card>
      </div>
    </div>
  );
}
