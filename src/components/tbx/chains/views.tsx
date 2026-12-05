import Link from 'next/link';
import { Card, Empty } from '@/components/tbx/ui';
import {
  EDGE_TYPE_LABEL,
  type BusinessCard,
  type ChainBusinessView,
  type ChainData,
  type EdgeType,
} from '@/lib/chains/data';
import { relationsOf } from '@/lib/chains/data';

// 長冠軍產業鏈 views (ARC-013). Business views take ChainBusinessView, so a member page cannot render
// relationships by mistake; relationship views take the full ChainData and are used on leader pages only.

const GROUP_TONE: Record<string, string> = {
  A: 'var(--tb-gold)',
  B: '#c2410c',
  C: '#7c3aed',
  D: '#0f766e',
};

function tone(group: string) {
  return GROUP_TONE[group] ?? 'var(--tb-faint)';
}

function initials(name: string) {
  return name.length >= 3 ? name.slice(-2) : name;
}

export type PhotoMap = Record<string, string>;

/** Round photo, or the last two characters of the name. Photos come from the signed-in photo route. */
export function Avatar({ name, photos, size = 32, group }: { name: string; photos: PhotoMap; size?: number; group?: string }) {
  const asset = photos[name];
  const style = { width: size, height: size, borderColor: group ? tone(group) : 'var(--tb-line)' };
  return asset ? (
    // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URLs from our own route
    <img src={`/api/member-photos/${asset}`} alt={name} title={name} loading="lazy" className="shrink-0 rounded-full border-2 object-cover" style={style} />
  ) : (
    <span
      title={name}
      className="inline-flex shrink-0 items-center justify-center rounded-full border-2 bg-tb-surf2 text-[11px] font-bold text-tb-muted"
      style={style}
    >
      {initials(name)}
    </span>
  );
}

function NameChip({ name, photos, href }: { name: string; photos: PhotoMap; href?: string }) {
  const body = (
    <>
      <Avatar name={name} photos={photos} size={22} />
      <span>{name}</span>
    </>
  );
  return href ? (
    <Link href={href} className="inline-flex items-center gap-1.5 rounded-full border border-tb-line px-2 py-0.5 text-xs font-semibold no-underline">
      {body}
    </Link>
  ) : (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-tb-line px-2 py-0.5 text-xs font-semibold">{body}</span>
  );
}

const STATE_CHIP: Record<string, string> = { ok: 'tb-chip-present', warn: 'tb-chip-late', bad: 'tb-chip-absent' };

/** 總覽: four groups, each with its sub-chains, leaders, members, clients and gaps. */
export function ChainBoard({ view, photos, memberHref }: { view: ChainBusinessView; photos: PhotoMap; memberHref?: (name: string) => string }) {
  const states = view.subs.map((sub) => sub.state);
  const count = (state: string) => states.filter((value) => value === state).length;
  // Same counts as the original dashboard: 需要調整 = red sub-chains, 出缺 = a leader who left.
  const vacant = view.subs.filter((sub) => sub.leader.startsWith('出缺')).length;
  const gaps = view.waves.reduce((total, wave) => total + wave.items.length, 0);
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[
          ['會員', `${view.cards.length} 人`],
          ['子鏈運作中', `${count('ok')} / ${view.subs.length}`],
          ['需要調整的子鏈', `${count('bad')} 條`],
          ['鏈長出缺', `${vacant} 條`],
          ['邀新缺口', `${gaps} 項`],
        ].map(([label, value]) => (
          <div key={label} className="tb-card p-3">
            <div className="text-xs text-tb-faint">{label}</div>
            <div className="mt-1 text-xl font-bold">{value}</div>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-4">
        {view.groups.map((group) => (
          <section key={group.code} className="tb-card flex flex-col" style={{ borderTop: `3px solid ${tone(group.code)}` }}>
            <div className="tb-card-head">
              <h2>
                <span style={{ color: tone(group.code) }}>{group.code}</span> {group.name}
              </h2>
              <span className="text-xs text-tb-muted">
                {group.count} 人・大組長 {group.leader}
              </span>
            </div>
            <div className="flex flex-col gap-3 p-3">
              {group.clients.length > 0 ? <p className="text-xs text-tb-muted">主要客群：{group.clients.join('、')}</p> : null}
              {view.subs
                .filter((sub) => sub.group === group.code)
                .map((sub) => (
                  <article key={sub.code} className="flex flex-col gap-2 rounded-lg border border-tb-line p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold" style={{ color: tone(group.code) }}>
                        {sub.code}
                      </span>
                      <span className="font-bold">{sub.title}</span>
                      <span className={`tb-chip ${STATE_CHIP[sub.state] ?? 'tb-chip-plain'}`}>{sub.stateLabel}</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {!sub.leader ? (
                        <span className="tb-chip tb-chip-plain">未指定鏈長</span>
                      ) : !sub.leader.startsWith('出缺') ? (
                        <span className="inline-flex items-center gap-1 text-xs">
                          <NameChip name={sub.leader} photos={photos} href={memberHref?.(sub.leader)} />
                          <span className="text-tb-faint">鏈長</span>
                        </span>
                      ) : (
                        <span className="tb-chip tb-chip-absent" title={sub.leader}>
                          鏈長出缺
                        </span>
                      )}
                      {sub.members.map((name) => (
                        <NameChip key={name} name={name} photos={photos} href={memberHref?.(name)} />
                      ))}
                    </div>
                    {sub.clients ? <p className="text-xs text-tb-muted">客戶：{sub.clients}</p> : null}
                    {sub.stateNote ? <p className="text-xs">{sub.stateNote}</p> : null}
                    {sub.gaps ? <p className="text-xs text-tb-muted">缺口：{sub.gaps}</p> : null}
                  </article>
                ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

/** One member's business card. */
export function BusinessCardView({ card, photos, footer }: { card: BusinessCard; photos: PhotoMap; footer?: React.ReactNode }) {
  return (
    <article className="tb-card flex flex-col gap-3 p-4" style={{ borderTop: `3px solid ${tone(card.group)}` }}>
      <div className="flex items-center gap-3">
        <Avatar name={card.name} photos={photos} size={48} group={card.group} />
        <div className="min-w-0">
          <div className="font-bold">
            {card.name}
            {card.nick ? <span className="ml-1 text-sm font-normal text-tb-muted">{card.nick}</span> : null}
          </div>
          <div className="text-sm text-tb-muted">{card.industry}</div>
          {card.title || card.company ? <div className="text-xs text-tb-faint">{card.title || card.company}</div> : null}
        </div>
      </div>
      {card.subs.length > 0 ? (
        <div className="flex flex-wrap gap-1">
          {card.subs.map((code) => (
            <span key={code} className="tb-chip tb-chip-plain">
              {code}
            </span>
          ))}
          {card.role ? <span className="tb-chip tb-chip-plain">{card.role}</span> : null}
        </div>
      ) : null}
      {card.slogan ? <p className="text-sm font-semibold">{card.slogan}</p> : null}
      {card.pitch ? <p className="whitespace-pre-wrap text-sm">{card.pitch}</p> : null}
      {card.ideal.length > 0 ? (
        <div className="text-sm">
          <div className="text-xs font-bold text-tb-faint">理想客戶</div>
          <p>{card.ideal.join('、')}</p>
        </div>
      ) : null}
      {card.seeks.length > 0 ? (
        <div className="text-sm">
          <div className="text-xs font-bold text-tb-faint">想認識的行業</div>
          <p>{card.seeks.join('、')}</p>
        </div>
      ) : null}
      {card.url ? (
        <a href={card.url} target="_blank" rel="noreferrer" className="self-start text-xs font-semibold">
          分會網站介紹頁 →
        </a>
      ) : null}
      {footer}
    </article>
  );
}

export function CardsGrid({
  cards,
  photos,
  footer,
}: {
  cards: BusinessCard[];
  photos: PhotoMap;
  footer?: (card: BusinessCard) => React.ReactNode;
}) {
  if (cards.length === 0) return <Empty title="找不到符合的夥伴" />;
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
      {cards.map((card) => (
        <BusinessCardView key={card.name} card={card} photos={photos} footer={footer?.(card)} />
      ))}
    </div>
  );
}

/** 串連劇本: how a whole job passes from partner to partner. */
export function Playbooks({ view }: { view: ChainBusinessView }) {
  return (
    <div className="flex flex-col gap-4">
      {view.playbooks.map((book) => (
        <Card key={book.code} title={`${book.code} ${book.title}`}>
          <div className="flex flex-col gap-2 text-sm">
            {book.steps ? <p className="font-semibold">{book.steps}</p> : null}
            {book.flow ? <p className="whitespace-pre-wrap text-tb-muted">{book.flow}</p> : null}
            {book.note ? <p className="text-xs">{book.note}</p> : null}
          </div>
        </Card>
      ))}
    </div>
  );
}

/** 缺口邀新: industries to invite, by wave, plus each sub-chain's gaps. */
export function RecruitGaps({ view }: { view: ChainBusinessView }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {view.waves.map((wave) => (
          <Card key={wave.name} title={wave.name}>
            <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-sm">
              {wave.items.map((item) => (
                <li key={item}>・{item}</li>
              ))}
            </ul>
          </Card>
        ))}
      </div>
      <Card title="各子鏈的缺口" bodyClassName="p-0">
        <div className="tb-table-wrap">
          <table className="tb-table">
            <thead>
              <tr>
                <th scope="col">子鏈</th>
                <th scope="col">缺的行業</th>
              </tr>
            </thead>
            <tbody>
              {view.subs
                .filter((sub) => sub.gaps)
                .map((sub) => (
                  <tr key={sub.code}>
                    <td className="whitespace-nowrap font-semibold">
                      {sub.code} {sub.title}
                    </td>
                    <td>{sub.gaps}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

const LINK_ORDER: EdgeType[] = ['refers_to', 'referred_by', 'client_overlap', 'contact_circle'];

/** Leaders only: one member's links and cases. */
export function MemberRelations({ data, name, photos, memberHref }: { data: ChainData; name: string; photos: PhotoMap; memberHref: (name: string) => string }) {
  const relations = relationsOf(data, name);
  const card = data.cards.find((item) => item.name === name);
  return (
    <div className="flex flex-col gap-4">
      {card ? <BusinessCardView card={card} photos={photos} /> : null}
      {relations.card ? (
        <Card title="產業鏈位置">
          <dl className="grid grid-cols-1 gap-3 text-sm md:grid-cols-2">
            {[
              ['鏈上的角色', relations.card.chainNote],
              ['上游', relations.card.upstream],
              ['下游（客戶 → 可以接棒的夥伴）', relations.card.downstream],
              ['建議先約', relations.card.meetFirst],
            ]
              .filter(([, value]) => value)
              .map(([label, value]) => (
                <div key={label}>
                  <dt className="text-xs font-bold text-tb-faint">{label}</dt>
                  <dd className="whitespace-pre-wrap">{value}</dd>
                </div>
              ))}
          </dl>
        </Card>
      ) : null}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {LINK_ORDER.map((type) => (
          <Card key={type} title={EDGE_TYPE_LABEL[type]} aside={<span>{relations.links[type].length}</span>}>
            {relations.links[type].length === 0 ? (
              <p className="text-sm text-tb-muted">沒有紀錄。</p>
            ) : (
              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                {relations.links[type].map((link, index) => (
                  <li key={`${link.name}-${index}`} className="flex flex-col gap-1 text-sm">
                    <span className="flex items-center gap-2">
                      <NameChip name={link.name} photos={photos} href={memberHref(link.name)} />
                      {link.guess ? <span className="tb-chip tb-chip-plain">推測</span> : null}
                    </span>
                    {link.why ? <span className="text-xs text-tb-muted">{link.why}</span> : null}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        ))}
      </div>
      {relations.cases.length > 0 ? (
        <Card title="一起做過的案子">
          <CasesList cases={relations.cases} photos={photos} memberHref={memberHref} />
        </Card>
      ) : null}
    </div>
  );
}

function CasesList({ cases, photos, memberHref }: { cases: ChainData['relationships']['cases']; photos: PhotoMap; memberHref: (name: string) => string }) {
  return (
    <ul className="m-0 flex list-none flex-col gap-3 p-0">
      {cases.map((item) => (
        <li key={item.code} className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-bold">{item.title}</span>
            {item.level ? <span className="tb-chip tb-chip-plain">{item.level}</span> : null}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {item.who.map((name) => (
              <NameChip key={name} name={name} photos={photos} href={memberHref(name)} />
            ))}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Leaders only: cases, recommended pairs, clusters, hot clients, hubs. */
export function ChainRelationsOverview({ data, photos, memberHref }: { data: ChainData; photos: PhotoMap; memberHref: (name: string) => string }) {
  const rel = data.relationships;
  const counts = LINK_ORDER.map((type) => [EDGE_TYPE_LABEL[type], rel.edges.filter((edge) => edge.type === type).length] as const);
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {counts.map(([label, value]) => (
          <div key={label} className="tb-card p-3">
            <div className="text-xs text-tb-faint">{label}</div>
            <div className="mt-1 text-xl font-bold">{value} 條</div>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card title="建議的配對">
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {rel.pairs.map((pair, index) => (
              <li key={index} className="flex flex-col gap-1 text-sm">
                <span className="flex flex-wrap items-center gap-1.5">
                  {pair.who.map((name) => (
                    <NameChip key={name} name={name} photos={photos} href={memberHref(name)} />
                  ))}
                  {pair.isNew ? <span className="tb-chip tb-chip-gold">新</span> : null}
                </span>
                <span className="text-xs text-tb-muted">{pair.why}</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="大客戶來源（被最多人列為理想客戶）">
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {rel.hot.map((item) => (
              <li key={item.name} className="flex flex-col gap-1 text-sm">
                <span className="flex items-center gap-2">
                  <NameChip name={item.name} photos={photos} href={memberHref(item.name)} />
                  <span className="text-xs text-tb-faint">{item.n} 人</span>
                </span>
                <span className="text-xs text-tb-muted">{item.why}</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="群集與小隊">
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {[...rel.clusters.map((c) => ({ title: `${c.code} ${c.title}`, core: c.core, guess: c.guess })), ...rel.triangles.map((t) => ({ title: t.name, core: t.who, guess: [] as string[] }))].map((group) => (
              <li key={group.title} className="flex flex-col gap-1.5">
                <span className="text-sm font-bold">{group.title}</span>
                <span className="flex flex-wrap gap-1.5">
                  {group.core.map((name) => (
                    <NameChip key={name} name={name} photos={photos} href={memberHref(name)} />
                  ))}
                  {group.guess.map((name) => (
                    <span key={name} className="opacity-60">
                      <NameChip name={name} photos={photos} href={memberHref(name)} />
                    </span>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="跨圈的樞紐">
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {rel.hubs.map((hub) => (
              <li key={hub.name} className="flex flex-wrap items-center gap-2 text-sm">
                <NameChip name={hub.name} photos={photos} href={memberHref(hub.name)} />
                <span className="text-xs text-tb-muted">{hub.spans.join('、')}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
      <Card title="合作案例" aside={<span>{rel.cases.length} 件</span>}>
        <CasesList cases={rel.cases} photos={photos} memberHref={memberHref} />
      </Card>
    </div>
  );
}
