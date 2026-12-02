import Link from 'next/link';
import { DraftBanner, PairLink, PartnerLink, ProfileOnlyNotice, ReasonList, Score, TONE_CHIP } from '@/components/tbx/one-to-one/ui';
import { Card, PageHeader, Stat } from '@/components/tbx/ui';
import { attentionReasons, buildTimeline, daysSince, rankPairs } from '@/lib/one-to-one/score';
import { getProfileAccess } from '@/server/one-to-one/access';
import { loadPartners } from '@/server/one-to-one/partners';

export const dynamic = 'force-dynamic';

const FEED_DAYS = 90;

export default async function OneToOnesPage() {
  if (!(await getProfileAccess())) return <ProfileOnlyNotice />;

  const today = new Date();
  const partners = await loadPartners();
  const withProfile = partners.filter((p) => p.profile);
  const pairs = rankPairs(withProfile, today);
  const attention = partners.map((p) => ({ p, why: attentionReasons(p, today) })).filter((x) => x.why.length);
  const feed = partners
    .flatMap((p) => buildTimeline(p, today).map((e) => ({ ...e, partner: p })))
    .filter((e) => {
      const age = daysSince(e.date, today);
      return age !== null && age <= FEED_DAYS && e.kind !== '表格';
    })
    .sort((x, y) => y.date.localeCompare(x.date));

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow="品牌顧問"
        title="一對一配對工作台"
        description="把夥伴的一對一表格、出席和 PALMS 排在一起，列出可能適合一對一的兩人和理由。網站整理，阿麒建議，品牌顧問決定。"
        actions={
          <Link href="/console/one-to-ones/matrix" className="tb-btn tb-btn-gold">
            看配對矩陣
          </Link>
        }
      />
      <DraftBanner />

      <div className="tb-card flex flex-wrap gap-y-4 px-5 py-4">
        <Stat value={withProfile.length} total={partners.length} label="有知識檔的夥伴" />
        <Stat value={pairs.filter((x) => x.score >= 8).length} label="強訊號的兩人" hint="8 分以上" tone="gold" />
        <Stat value={attention.length} label="位夥伴可以留意" tone="late" />
        <Stat value={feed.length} label={`最近 ${FEED_DAYS} 天的時序訊號`} />
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Card title="分數最高的兩人" aside={<span>點名字看兩人頁</span>} bodyClassName="flex flex-col">
          {pairs.slice(0, 15).map((pair) => (
            <div key={pair.key} className="flex items-start gap-3 border-t border-tb-line px-5 py-3 first:border-t-0">
              <Score value={pair.score} />
              <div className="min-w-0 flex-1">
                <PairLink pairKey={pair.key} a={pair.a.name} b={pair.b.name} />
                <div className="mt-1">
                  <ReasonList reasons={pair.reasons} limit={3} />
                </div>
              </div>
            </div>
          ))}
        </Card>

        <div className="flex flex-col gap-5">
          <Card title="可以留意的夥伴" bodyClassName="flex flex-col">
            {attention.length ? (
              attention.map(({ p, why }) => (
                <div key={p.id} className="border-t border-tb-line px-5 py-3 first:border-t-0">
                  <PartnerLink id={p.id} name={p.name} /> <span className="text-xs text-tb-faint">{p.industry}</span>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {why.map((w) => (
                      <span key={w} className="rounded-md border border-tb-line px-2 text-[13px] text-tb-muted">
                        {w}
                      </span>
                    ))}
                  </div>
                </div>
              ))
            ) : (
              <p className="px-5 py-4 text-sm text-tb-muted">目前沒有特別需要留意的夥伴。</p>
            )}
          </Card>

          <Card title={`時序訊號（最近 ${FEED_DAYS} 天）`} bodyClassName="flex flex-col">
            {feed.length ? (
              feed.map((e) => (
                <div key={`${e.partner.id}-${e.kind}-${e.text}`} className="flex gap-3 border-t border-tb-line px-5 py-3 first:border-t-0">
                  <span className="tb-mono w-[5.5em] shrink-0 text-tb-faint">{e.date.slice(5).replace('-', '/')}</span>
                  <div className="min-w-0">
                    <PartnerLink id={e.partner.id} name={e.partner.name} /> <span className={TONE_CHIP[e.tone]}>{e.kind}</span>
                    <p className="text-sm">{e.text}</p>
                    <p className="text-xs text-tb-faint">{e.source}</p>
                  </div>
                </div>
              ))
            ) : (
              <p className="px-5 py-4 text-sm text-tb-muted">最近沒有新的訊號。</p>
            )}
          </Card>

          <Card title="還沒有的訊號">
            <ul className="list-disc pl-5 text-sm text-tb-muted">
              <li>LINE 群組的需求和感謝：等阿麒整理群組事項（AQ-004）。</li>
              <li>你的觀察、配對輪次、一對一紀錄：下一版加上，先用這一版討論。</li>
            </ul>
          </Card>
        </div>
      </div>
    </div>
  );
}
