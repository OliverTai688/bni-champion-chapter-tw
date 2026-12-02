import type { ReactNode } from 'react';
import Link from 'next/link';
import { Empty } from '@/components/tbx/ui';
import type { PartnerProfile, Reason, TimelineEvent } from '@/lib/one-to-one/score';
import { cn } from '@/lib/utils';

export const TONE_CHIP: Record<TimelineEvent['tone'], string> = {
  ok: 'tb-chip tb-chip-plain tb-chip-present',
  late: 'tb-chip tb-chip-plain tb-chip-late',
  bad: 'tb-chip tb-chip-plain tb-chip-absent',
  gold: 'tb-chip tb-chip-plain tb-chip-gold',
  plain: 'tb-chip tb-chip-plain',
};

export function ProfileOnlyNotice() {
  return (
    <Empty
      title="夥伴知識檔只開放給在任的領導團隊"
      hint="這裡有夥伴一對一表格整理出的資料。請用後台密碼，或用綁定在任幹部（含品牌成長）的 Google、LINE 帳號登入。"
      action={
        <a href="/console" className="tb-btn tb-btn-gold">
          回到中控首頁
        </a>
      }
    />
  );
}

export function DraftBanner() {
  return (
    <p className="rounded-xl border border-tb-line bg-tb-gold-soft px-4 py-3 text-sm">
      知識檔是從夥伴的一對一表格整理的<b>草稿</b>，還沒有幹部逐一確認，內容可能有錯漏。電話、email、地址、家庭和「秘密」沒有匯入。分數只用來排序，配對由品牌顧問決定。
    </p>
  );
}

export function PartnerLink({ id, name }: { id: string; name: string }) {
  return (
    <Link href={`/console/one-to-ones/members/${id}`} className="font-bold hover:text-tb-gold">
      {name}
    </Link>
  );
}

export function PairLink({ pairKey, a, b }: { pairKey: string; a: string; b: string }) {
  return (
    <Link href={`/console/one-to-ones/pairs/${pairKey}`} className="font-bold hover:text-tb-gold">
      {a} × {b}
    </Link>
  );
}

export function Score({ value }: { value: number }) {
  return <span className="tb-num min-w-[2ch] text-right text-[28px] font-semibold text-tb-gold">{value}</span>;
}

export function ReasonList({ reasons, limit }: { reasons: Reason[]; limit?: number }) {
  const shown = limit ? reasons.filter((r) => r.points > 0).slice(0, limit) : reasons;
  if (!shown.length) return <p className="text-sm text-tb-faint">沒有明顯的訊號。</p>;
  return (
    <ul className="flex flex-col gap-1.5">
      {shown.map((r) => (
        <li key={r.text} className="grid grid-cols-[3em_minmax(0,1fr)] items-baseline gap-2 text-sm">
          <span className={cn('tb-num text-right text-base font-bold', r.points >= 0 ? 'text-tb-ok' : 'text-tb-bad')}>
            {r.points > 0 ? '+' : ''}
            {r.points}
          </span>
          <span>
            {r.text} <span className="text-xs text-tb-faint">・{r.source}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

function Tags({ items, hits = [] }: { items: string[]; hits?: string[] }) {
  if (!items.length) return <span className="text-tb-faint">未填</span>;
  return (
    <span className="flex flex-wrap gap-1.5">
      {items.map((item) => (
        <span
          key={item}
          className={cn(
            'rounded-md border px-2 text-[13px]',
            hits.includes(item) ? 'border-tb-gold bg-tb-gold-soft text-tb-gold' : 'border-tb-line text-tb-muted',
          )}
        >
          {item}
        </span>
      ))}
    </span>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 sm:grid-cols-[8em_minmax(0,1fr)] sm:gap-3">
      <dt className="text-sm text-tb-faint">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}

const list = (items: string[]) => (items.length ? items.join('；') : <span className="text-tb-faint">未填</span>);
const text = (value: string | null) => value ?? <span className="text-tb-faint">未填</span>;

/** The three layers of a profile. `hits` marks tags that match the other partner on a pair page. */
export function ProfileView({ profile, hits = [] }: { profile: PartnerProfile; hits?: string[] }) {
  const { business: b, gains: g, rapport } = profile;
  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-2">
        <h3 className="text-xs font-bold text-tb-faint">事業</h3>
        <dl className="flex flex-col gap-2">
          <Row label="行業標籤">
            <Tags items={profile.industryTags} hits={hits} />
          </Row>
          <Row label="公司、職稱">{[b.company, b.title, b.years].filter(Boolean).join('・') || text(null)}</Row>
          <Row label="主要服務">{list(b.services)}</Row>
          {b.usp.length ? <Row label="獨特賣點">{list(b.usp)}</Row> : null}
          <Row label="人脈圈前三名">
            <Tags items={b.contactSphereTop3} />
          </Row>
          <Row label="人脈圈">{list(b.contactSphere)}</Row>
          <Row label="人脈圈標籤">
            <Tags items={profile.sphereTags} hits={hits} />
          </Row>
          <Row label="理想客戶">{list([...b.idealCustomers, ...b.topClientTypes])}</Row>
          <Row label="客戶標籤">
            <Tags items={profile.customerTags} hits={hits} />
          </Row>
          {b.referral.ideal || b.referral.general ? <Row label="好的引薦">{text(b.referral.ideal ?? b.referral.general)}</Row> : null}
          {b.referral.dream ? <Row label="夢幻引薦">{b.referral.dream}</Row> : null}
          {b.referral.bad ? <Row label="壞引薦">{b.referral.bad}</Row> : null}
          {b.referralPhrase ? <Row label="引薦詞">{b.referralPhrase}</Row> : null}
        </dl>
      </section>
      <section className="flex flex-col gap-2">
        <h3 className="text-xs font-bold text-tb-faint">GAINS</h3>
        <dl className="flex flex-col gap-2">
          <Row label="目標">{list(g.goals)}</Row>
          <Row label="成就">{list(g.accomplishments)}</Row>
          <Row label="人際關係">{list(g.networks)}</Row>
          <Row label="技巧">{list(g.skills)}</Row>
          {g.interests.length ? <Row label="興趣">{list(g.interests)}</Row> : null}
        </dl>
      </section>
      {rapport && (rapport.hobbies.length || rapport.activities.length) ? (
        <section className="flex flex-col gap-2">
          <h3 className="text-xs font-bold text-tb-faint">破冰（只給領導團隊，阿麒不讀）</h3>
          <dl className="flex flex-col gap-2">
            <Row label="嗜好、活動">{list([...rapport.hobbies, ...rapport.activities])}</Row>
          </dl>
        </section>
      ) : null}
      <p className="text-xs text-tb-faint">
        來源：{profile.sources.map((s) => `${s.file}${s.formDate ? `（${s.formDate}）` : ''}`).join('、') || '一對一表格'}
        {profile.status === 'draft' ? '・草稿，待幹部確認' : ''}
      </p>
      {profile.reviewNotes.length ? (
        <details className="text-xs text-tb-muted">
          <summary className="cursor-pointer">整理時不確定的地方（{profile.reviewNotes.length}）</summary>
          <ul className="mt-1 list-disc pl-5">
            {profile.reviewNotes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
