import Link from 'next/link';
import { ProfileOnlyNotice } from '@/components/tbx/one-to-one/ui';
import { PageHeader } from '@/components/tbx/ui';
import { pairKey, scorePair } from '@/lib/one-to-one/score';
import { getProfileAccess } from '@/server/one-to-one/access';
import { loadPartners } from '@/server/one-to-one/partners';

export const dynamic = 'force-dynamic';

const STRONG = 14;

export default async function OneToOneMatrixPage() {
  if (!(await getProfileAccess())) return <ProfileOnlyNotice />;
  const today = new Date();
  const partners = (await loadPartners()).filter((p) => p.profile);
  const scores = new Map<string, number>();
  for (let i = 0; i < partners.length; i += 1) {
    for (let j = i + 1; j < partners.length; j += 1) {
      scores.set(pairKey(partners[i].id, partners[j].id), scorePair(partners[i], partners[j], today).score);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="誰和誰最互補"
        description={`${partners.length} 位有知識檔的夥伴，兩兩比對。顏色越金代表兩方訊號越強，數字是分數；點一格看兩人頁和每一項理由。`}
      />
      <div className="flex flex-wrap items-center gap-4 text-sm text-tb-muted">
        <span className="flex items-center gap-1.5">
          <i className="inline-block size-3.5 rounded" style={{ background: 'color-mix(in srgb, var(--tb-gold) 85%, var(--tb-surf2))' }} />
          訊號強
        </span>
        <span className="flex items-center gap-1.5">
          <i className="inline-block size-3.5 rounded bg-tb-surf2" />
          沒有訊號
        </span>
        <span className="text-tb-bad">負分：同行業，可能競爭</span>
      </div>
      <div className="tb-card overflow-x-auto p-3">
        <table className="border-separate border-spacing-[3px] text-[13px]">
          <thead>
            <tr>
              <th />
              {partners.map((p) => (
                <th key={p.id} scope="col" className="h-[7.5em] whitespace-nowrap px-1 align-bottom font-semibold text-tb-muted [writing-mode:vertical-rl]">
                  {p.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {partners.map((a) => (
              <tr key={a.id}>
                <th scope="row" className="whitespace-nowrap pr-2 text-right font-semibold text-tb-muted">
                  {a.name}
                  <span className="ml-1 text-[11px] font-normal text-tb-faint">{a.profile?.industryTags[0]}</span>
                </th>
                {partners.map((b) => {
                  if (a.id === b.id) return <td key={b.id} />;
                  const key = pairKey(a.id, b.id);
                  const score = scores.get(key) ?? 0;
                  const v = Math.max(0, Math.min(1, score / STRONG));
                  return (
                    <td key={b.id} className="p-0">
                      <Link
                        href={`/console/one-to-ones/pairs/${key}`}
                        title={`${a.name} × ${b.name}：${score} 分`}
                        className="tb-num grid size-9 place-items-center rounded-md text-[15px] font-semibold hover:outline hover:outline-2 hover:outline-tb-text"
                        style={{
                          background: score < 0 ? 'var(--tb-bad-soft)' : `color-mix(in srgb, var(--tb-gold) ${Math.round(v * 85)}%, var(--tb-surf2))`,
                          color: score < 0 ? 'var(--tb-bad)' : v > 0.55 ? 'var(--tb-gold-ink)' : 'var(--tb-text)',
                        }}
                      >
                        {score}
                      </Link>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
