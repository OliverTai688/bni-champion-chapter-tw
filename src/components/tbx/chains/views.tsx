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

export { Avatar, type PhotoMap } from './avatar';
import { Avatar, tone, type PhotoMap } from './avatar';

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

/** Leaders only: link counts, hubs across circles, and every collaboration case. */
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
      <Card title="合作案例" aside={<span>{rel.cases.length} 件</span>}>
        <CasesList cases={rel.cases} photos={photos} memberHref={memberHref} />
      </Card>
    </div>
  );
}

function AvatarRow({ names, guess = [], photos, memberHref, size = 34 }: { names: string[]; guess?: string[]; photos: PhotoMap; memberHref: (name: string) => string; size?: number }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {names.map((name) => (
        <Link key={name} href={memberHref(name)} title={name} className="rounded-full">
          <Avatar name={name} photos={photos} size={size} />
        </Link>
      ))}
      {guess.map((name) => (
        <Link key={name} href={memberHref(name)} title={`${name}（推測）`} className="rounded-full border-2 border-dashed border-tb-faint opacity-60">
          <Avatar name={name} photos={photos} size={size - 4} />
        </Link>
      ))}
    </div>
  );
}

/** Leaders only: 群集與小隊. The two engines, the core squads and the contact-circle clusters. */
export function ClustersView({ data, photos, memberHref }: { data: ChainData; photos: PhotoMap; memberHref: (name: string) => string }) {
  const rel = data.relationships;
  const count = (core: string[], guess: string[]) => `${core.length}${guess.length ? `＋${guess.length}` : ''} 人`;
  return (
    <div className="flex flex-col gap-4">
      <Card title="兩大引擎" aside={<span>串連最密的兩群人</span>}>
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {rel.engines.map((engine) => (
            <div key={engine.name} className="flex flex-col gap-2 rounded-lg border border-tb-line p-3">
              <div className="flex items-baseline justify-between gap-2">
                <b>{engine.name}</b>
                <small className="text-tb-muted">{count(engine.core, engine.guess)}</small>
              </div>
              <AvatarRow names={engine.core} guess={engine.guess} photos={photos} memberHref={memberHref} />
            </div>
          ))}
        </div>
      </Card>
      <Card title="核心小隊" aside={<span>彼此客戶高度重疊，最該互推</span>}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {rel.triangles.map((squad) => (
            <div key={squad.name} className="flex flex-col gap-2 rounded-lg border border-tb-line p-3">
              <b className="text-sm">{squad.name}</b>
              <AvatarRow names={squad.who} photos={photos} memberHref={memberHref} />
              <small className="text-tb-muted">{squad.who.join('、')}</small>
            </div>
          ))}
        </div>
      </Card>
      <Card title="人脈圈群集" aside={<span>在找同一類引薦對象的人</span>}>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {rel.clusters.map((cluster) => (
            <div key={cluster.code} className="flex flex-col gap-2 rounded-lg border border-tb-line p-3">
              <div className="flex items-baseline gap-2">
                <span className="font-mono text-xs text-tb-faint">{cluster.code}</span>
                <b className="text-sm">{cluster.title.replace(/（.*?）/g, '')}</b>
                <small className="ml-auto text-tb-muted">{count(cluster.core, cluster.guess)}</small>
              </div>
              <AvatarRow names={cluster.core} guess={cluster.guess} photos={photos} memberHref={memberHref} size={28} />
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

/** Below the board. 全分會公共財 and 未編組 are business level; pairs and 最常被指名 only when `data` is given. */
export function BoardExtras({
  view,
  data,
  photos,
  memberHref,
}: {
  view: ChainBusinessView;
  data?: ChainData;
  photos: PhotoMap;
  memberHref?: (name: string) => string;
}) {
  const leaders = new Set(view.groups.map((group) => group.leader));
  const loose = view.cards.filter(
    (card) => card.subs.length === 0 && !leaders.has(card.name) && !view.subs.some((sub) => sub.leader === card.name || sub.members.includes(card.name)),
  );
  const faces = view.publicFaces;
  const hot = data?.relationships.hot ?? [];
  const top = Math.max(1, ...hot.map((item) => item.n));
  return (
    <div className="flex flex-col gap-4">
      {loose.length > 0 ? (
        <Card title="未編組" aside={<span>分組表尚未收錄</span>}>
          <div className="flex flex-wrap gap-3">
            {loose.map((card) => (
              <span key={card.name} className="inline-flex items-center gap-1.5 text-sm">
                <NameChip name={card.name} photos={photos} href={memberHref?.(card.name)} />
                <span className="text-xs text-tb-muted">{card.industry}</span>
              </span>
            ))}
          </div>
        </Card>
      ) : null}
      <div className={`grid grid-cols-1 gap-4 ${data ? 'lg:grid-cols-2' : ''}`}>
        {data ? (
          <Card title="建議先跑的一對一" aside={<span>金框＝新會員</span>}>
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {data.relationships.pairs.map((pair, index) => (
                <li key={index} className={`flex flex-wrap items-center gap-2 rounded-lg p-1.5 text-sm ${pair.isNew ? 'ring-1 ring-tb-gold' : ''}`}>
                  {pair.who.map((name, i) => (
                    <span key={name} className="inline-flex items-center gap-1.5">
                      {i > 0 ? <span className="text-tb-faint">×</span> : null}
                      <NameChip name={name} photos={photos} href={memberHref?.(name)} />
                    </span>
                  ))}
                  <span className="text-xs text-tb-muted" title={pair.why}>
                    {pair.why.split(/[；;]/)[0]}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
        <div className="flex flex-col gap-4">
          {data && hot.length > 0 ? (
            <Card title="最常被指名" aside={<span>被其他會員列為引薦對象的次數</span>}>
              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                {hot.map((item) => (
                  <li key={item.name} className="grid grid-cols-[auto_1fr_auto] items-center gap-2 text-sm" title={item.why}>
                    <NameChip name={item.name} photos={photos} href={memberHref?.(item.name)} />
                    <span className="h-2 overflow-hidden rounded-full bg-tb-surf2">
                      <span className="block h-full rounded-full bg-tb-gold" style={{ width: `${(item.n / top) * 100}%` }} />
                    </span>
                    <b className="tabular-nums">{item.n}</b>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
          {faces.length > 0 ? (
            <Card title="全分會公共財" aside={<span>每條鏈都會用到</span>}>
              <div className="flex flex-wrap gap-4">
                {faces.map((face) => (
                  <span key={`${face.role}-${face.name}`} className="flex flex-col items-center gap-1 text-xs">
                    <Avatar name={face.name} photos={photos} size={40} />
                    <b>{face.name}</b>
                    <span className="text-tb-muted">{face.role}</span>
                  </span>
                ))}
              </div>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
