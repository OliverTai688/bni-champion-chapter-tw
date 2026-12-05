'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import type { ChainData } from '@/lib/chains/data';
import {
  KIND_COLOR,
  KIND_LABEL,
  linkIndex,
  neighbors,
  pairInfo,
  type LinkKind,
  type NetKind,
  type NetworkLayout,
  type PairInfo,
  type RelayBook,
} from '@/lib/chains/graph';
import { Avatar, initials, tone, type PhotoMap } from './avatar';

// Interactive 長冠軍產業鏈 views (ARC-013): 關係網, 連結矩陣 and the 串連劇本 relay. Everything that takes
// ChainData or PairInfo is relationship data and only rendered on leader pages that passed getProfileAccess().
// RelayPlaybooks without `pairs` is business level and safe on member pages.

const EDGE_TAG: Record<LinkKind, string> = { r: '引薦', o: '客戶重疊', c: '人脈圈' };

function Swatch({ color, square }: { color: string; square?: boolean }) {
  return <i aria-hidden="true" className={`inline-block h-2.5 w-2.5 shrink-0 ${square ? 'rounded-[3px]' : 'rounded-full'}`} style={{ background: color }} />;
}

function Toggle({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${
        pressed ? 'border-tb-text bg-tb-surf2' : 'border-tb-line text-tb-muted opacity-70'
      }`}
    >
      {children}
    </button>
  );
}

/** Two people (or two relay steps): shared cases first, then edges; or a nudge to book a one-to-one. */
export function PairCard({ info, photos, lead, onClose, emptyHint }: { info: PairInfo; photos: PhotoMap; lead?: React.ReactNode; onClose?: () => void; emptyHint?: string }) {
  const side = (names: string[]) => (
    <span className="flex items-center gap-2">
      <span className="flex -space-x-2">
        {names.map((name) => (
          <Avatar key={name} name={name} photos={photos} size={28} />
        ))}
      </span>
      <b className="text-sm">{names.join('／')}</b>
    </span>
  );
  return (
    <div className="tb-card flex flex-col gap-2 p-3" aria-live="polite">
      <div className="flex flex-wrap items-center gap-3">
        {side(info.as)}
        <span className="text-tb-faint">⇄</span>
        {side(info.bs)}
        {onClose ? (
          <button type="button" className="tb-btn tb-btn-quiet tb-btn-sm ml-auto" onClick={onClose}>
            關閉
          </button>
        ) : null}
      </div>
      {lead}
      {info.cases.length + info.edges.length > 0 ? (
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-sm">
          {info.cases.map((item) => (
            <li key={item.code} className="flex gap-2">
              <span className="tb-chip shrink-0" style={{ borderColor: item.color, color: item.color }}>
                {item.level}
              </span>
              <span>
                {item.code}｜{item.title}
                {item.note ? <small className="block text-tb-muted">{item.note}</small> : null}
              </span>
            </li>
          ))}
          {info.edges.map((edge, index) => (
            <li key={index} className="flex gap-2">
              <span className={`tb-chip shrink-0 ${edge.guess ? 'opacity-60' : ''}`} style={{ borderColor: KIND_COLOR[edge.kind], color: KIND_COLOR[edge.kind] }}>
                {edge.guess ? '推測' : EDGE_TAG[edge.kind]}
              </span>
              <span>
                {edge.text}
                {edge.why ? `：${edge.why}` : ''}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-tb-muted">{emptyHint ?? '資料庫還沒有兩人直接合作的紀錄，很適合排一次一對一，聊聊彼此的客戶在哪裡交會。'}</p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 關係網
// ---------------------------------------------------------------------------

export function NetworkGraph({
  layout,
  summary,
  industries,
  groupNames,
  photos,
  peerHref: peerBase,
  memberHref: memberBase,
}: {
  layout: NetworkLayout;
  summary: { hubs: Array<{ name: string; real: number }>; together: Array<{ name: string; together: number }>; lone: Array<{ name: string; real: number }> };
  industries: Record<string, string>;
  groupNames: Record<string, string>;
  photos: PhotoMap;
  /** URL prefixes; the member's name is appended. Server pages cannot pass functions to client components. */
  peerHref: string;
  memberHref: string;
}) {
  const peerHref = (name: string) => `${peerBase}${encodeURIComponent(name)}`;
  const memberHref = (name: string) => `${memberBase}${encodeURIComponent(name)}`;
  const [kinds, setKinds] = useState<Record<NetKind, boolean>>({ e: true, r: true, o: false, c: false });
  const [hover, setHover] = useState<string | null>(null);
  const [pin, setPin] = useState<string | null>(null);
  const focus = hover ?? pin;
  const visible = (link: NetworkLayout['links'][number]) => link.kinds.some((kind) => kinds[kind]);
  const near = useMemo(() => {
    if (!focus) return null;
    const set = new Set([focus]);
    for (const link of layout.links) {
      if (!link.kinds.some((kind) => kinds[kind])) continue;
      if (link.a === focus) set.add(link.b);
      if (link.b === focus) set.add(link.a);
    }
    return set;
  }, [focus, kinds, layout.links]);
  const count = (name: string, kind: NetKind) => layout.links.filter((link) => (link.a === name || link.b === name) && link.kinds.includes(kind)).length;
  const chip = (name: string, note: string) => (
    <button
      key={name}
      type="button"
      aria-pressed={pin === name}
      onClick={() => setPin(pin === name ? null : name)}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-semibold ${pin === name ? 'border-tb-text bg-tb-surf2' : 'border-tb-line'}`}
    >
      <Avatar name={name} photos={photos} size={20} />
      {name}
      <small className="font-normal text-tb-muted">{note}</small>
    </button>
  );
  const [x0, y0, width, height] = layout.viewBox;

  return (
    <div className="flex flex-col gap-3">
      <div className="tb-card flex flex-col gap-2 p-3 text-sm">
        <p>
          這張圖看<b>全分會的交流熱度</b>：誰是樞紐、哪幾群人已經常往來、誰還沒被接上。滑到一個人只看他的連結，點一下看他的關係摘要。
        </p>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs text-tb-muted">
            <Swatch color="var(--tb-gold)" />
            樞紐：實際連結最多
          </span>
          {summary.hubs.map((row) => chip(row.name, `${row.real} 人`))}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs text-tb-muted">
            <Swatch color="var(--tb-ok)" />
            一起合作的夥伴最多
          </span>
          {summary.together.map((row) => chip(row.name, `${row.together} 人`))}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs text-tb-muted">
            <Swatch color="var(--tb-bad)" />
            還沒被接上（≤3 人）
          </span>
          {summary.lone.length > 0 ? summary.lone.map((row) => chip(row.name, `${row.real} 人`)) : <small className="text-tb-muted">目前沒有</small>}
          {summary.lone.length > 0 ? <small className="text-tb-muted">適合優先排一對一</small> : null}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {(['e', 'r', 'o', 'c'] as const).map((kind) => (
          <Toggle key={kind} pressed={kinds[kind]} onClick={() => setKinds({ ...kinds, [kind]: !kinds[kind] })}>
            <Swatch color={KIND_COLOR[kind]} />
            {KIND_LABEL[kind]}
          </Toggle>
        ))}
        {Object.entries(groupNames).map(([code, name]) => (
          <span key={code} className="inline-flex items-center gap-1 text-xs text-tb-muted">
            <Swatch color={tone(code)} />
            {code} {name}
          </span>
        ))}
      </div>

      <div className="relative overflow-hidden rounded-xl border border-tb-line bg-tb-surf">
        <svg
          viewBox={`${x0} ${y0} ${width} ${height}`}
          role="img"
          aria-label="會員關係網"
          className="block h-[70vh] min-h-[460px] w-full"
          onClick={() => setPin(null)}
        >
          <defs>
            <clipPath id="net-avatar" clipPathUnits="objectBoundingBox">
              <circle cx=".5" cy=".5" r=".5" />
            </clipPath>
          </defs>
          {layout.zones.map((zone) => (
            <g key={zone.group}>
              <ellipse cx={zone.cx} cy={zone.cy} rx={zone.rx} ry={zone.ry} fill={tone(zone.group)} fillOpacity={0.06} stroke={tone(zone.group)} strokeOpacity={0.35} />
              <text
                x={zone.cx}
                y={zone.group < 'C' ? zone.cy - zone.ry - 10 : zone.cy + zone.ry + 22}
                textAnchor="middle"
                fill={tone(zone.group)}
                fontSize={16}
                fontWeight={700}
              >
                {zone.group} {groupNames[zone.group] ?? ''}
              </text>
            </g>
          ))}
          {layout.links.filter(visible).map((link) => {
            const a = layout.nodes.find((node) => node.id === link.a)!;
            const b = layout.nodes.find((node) => node.id === link.b)!;
            const kind = link.kinds.find((item) => kinds[item]) ?? link.kinds[0];
            const touches = focus && (link.a === focus || link.b === focus);
            return (
              <line
                key={`${link.a}|${link.b}`}
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke={KIND_COLOR[kind]}
                strokeWidth={kind === 'e' ? 1.8 : 1.1}
                strokeDasharray={link.guess ? '3 3' : undefined}
                strokeLinecap="round"
                strokeOpacity={focus ? (touches ? 0.9 : 0.05) : kind === 'e' ? 0.42 : 0.24}
              />
            );
          })}
          {layout.nodes.map((node) => {
            const asset = photos[node.id];
            const dim = near && !near.has(node.id);
            return (
              <g
                key={node.id}
                transform={`translate(${node.x},${node.y})`}
                opacity={dim ? 0.18 : 1}
                className="cursor-pointer"
                onMouseEnter={() => setHover(node.id)}
                onMouseLeave={() => setHover(null)}
                onClick={(event) => {
                  event.stopPropagation();
                  setPin(node.id);
                }}
              >
                <title>{`${node.id}・${industries[node.id] ?? ''}`}</title>
                <circle r={node.r} fill={tone(node.group)} />
                {asset ? (
                  <image
                    href={`/api/member-photos/${asset}`}
                    x={-node.r + 2}
                    y={-node.r + 2}
                    width={2 * node.r - 4}
                    height={2 * node.r - 4}
                    clipPath="url(#net-avatar)"
                    preserveAspectRatio="xMidYMid slice"
                    pointerEvents="none"
                  />
                ) : (
                  <text dy="0.35em" textAnchor="middle" fill="#fff" fontSize={11} fontWeight={700}>
                    {initials(node.id)}
                  </text>
                )}
                <text dy={-(node.r + 4)} textAnchor="middle" fill="currentColor" fontSize={12} fontWeight={600} className="fill-tb-text">
                  {node.id}
                </text>
              </g>
            );
          })}
        </svg>
        {pin ? (
          <div className="tb-card absolute right-3 top-3 flex w-64 flex-col gap-2 p-3 text-sm shadow-lg">
            <div className="flex items-center gap-2">
              <Avatar name={pin} photos={photos} size={36} />
              <div className="min-w-0">
                <b>{pin}</b>
                <div className="text-xs text-tb-muted">{industries[pin]}</div>
              </div>
            </div>
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {(['e', 'r', 'o', 'c'] as const).map((kind) => (
                <li key={kind} className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5">
                    <Swatch color={KIND_COLOR[kind]} />
                    {KIND_LABEL[kind]}
                  </span>
                  <b>{count(pin, kind)} 人</b>
                </li>
              ))}
            </ul>
            <div className="flex gap-2">
              <Link href={peerHref(pin)} className="tb-btn tb-btn-sm flex-1">
                和每位夥伴的關係
              </Link>
              <Link href={memberHref(pin)} className="tb-btn tb-btn-outline tb-btn-sm">
                名片
              </Link>
            </div>
          </div>
        ) : null}
      </div>
      <p className="text-xs text-tb-muted">
        圓越大＝連結越多；綠線＝一起合作過（已有成果或進行中；共同提案請看連結矩陣），橘線＝引薦，虛線＝推測。
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 連結矩陣: 夥伴關係圖 and 全體表格
// ---------------------------------------------------------------------------

export function LinkMatrix({
  data,
  photos,
  initialPerson,
  initialMode,
  memberHref: memberBase,
}: {
  data: ChainData;
  photos: PhotoMap;
  initialPerson: string;
  initialMode: 'peer' | 'table';
  /** URL prefix; the member's name is appended. */
  memberHref: string;
}) {
  const memberHref = (name: string) => `${memberBase}${encodeURIComponent(name)}`;
  const [mode, setMode] = useState(initialMode);
  const [pair, setPair] = useState<[string, string] | null>(null);
  const info = pair ? pairInfo(data, [pair[0]], [pair[1]]) : null;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2" role="group" aria-label="檢視">
        <Toggle pressed={mode === 'peer'} onClick={() => (setMode('peer'), setPair(null))}>
          夥伴關係圖
        </Toggle>
        <Toggle pressed={mode === 'table'} onClick={() => (setMode('table'), setPair(null))}>
          全體表格
        </Toggle>
      </div>
      {mode === 'peer' ? (
        <PeerView data={data} photos={photos} initialPerson={initialPerson} onPair={setPair} pair={pair} memberHref={memberHref} />
      ) : (
        <MatrixTable data={data} onPair={setPair} pair={pair} />
      )}
      {info ? <PairCard info={info} photos={photos} onClose={() => setPair(null)} /> : null}
    </div>
  );
}

function PeerView({
  data,
  photos,
  initialPerson,
  pair,
  onPair,
  memberHref,
}: {
  data: ChainData;
  photos: PhotoMap;
  initialPerson: string;
  pair: [string, string] | null;
  onPair: (pair: [string, string] | null) => void;
  memberHref: (name: string) => string;
}) {
  const [who, setWho] = useState(initialPerson);
  const cards = useMemo(() => new Map(data.cards.map((card, index) => [card.name, { ...card, seq: index }])), [data.cards]);
  const person = cards.get(who);
  const around = useMemo(() => neighbors(data, who), [data, who]);
  const groups = useMemo(() => {
    const rank = (n: (typeof around)[number]) => n.done * 30 + n.cases * 10 + (n.real ? 5 : 0);
    const out = { mutual: [] as typeof around, in: [] as typeof around, out: [] as typeof around, overlap: [] as typeof around, circle: [] as typeof around, cases: [] as typeof around };
    for (const n of around) {
      if (n.in && n.out) out.mutual.push(n);
      else if (n.in) out.in.push(n);
      else if (n.out) out.out.push(n);
      else if (n.overlap) out.overlap.push(n);
      else if (n.circle) out.circle.push(n);
      else out.cases.push(n);
    }
    for (const list of Object.values(out)) list.sort((a, b) => rank(b) - rank(a) || (cards.get(a.name)?.seq ?? 0) - (cards.get(b.name)?.seq ?? 0));
    return out;
  }, [around, cards]);
  const selected = pair && pair[0] === who ? pair[1] : null;

  const neighbor = (n: (typeof around)[number], arrow?: string) => {
    const card = cards.get(n.name);
    return (
      <button
        key={n.name}
        type="button"
        aria-pressed={selected === n.name}
        onMouseEnter={() => onPair([who, n.name])}
        onFocus={() => onPair([who, n.name])}
        onClick={() => onPair([who, n.name])}
        className={`flex w-full items-center gap-2 rounded-lg border px-2 py-1.5 text-left text-sm ${selected === n.name ? 'border-tb-text bg-tb-surf2' : 'border-tb-line'} ${n.real ? '' : 'border-dashed opacity-70'}`}
        style={{ borderLeft: `3px solid ${tone(card?.group ?? '')}` }}
      >
        {arrow ? <span className="text-xs text-tb-faint">{arrow}</span> : null}
        <Avatar name={n.name} photos={photos} size={26} />
        <span className="min-w-0 flex-1">
          <b className="block truncate">{n.name}</b>
          <small className="block truncate text-tb-muted">{card?.industry}</small>
        </span>
        <span className="flex shrink-0 flex-wrap justify-end gap-1">
          {n.done > 0 ? <span className="tb-chip tb-chip-present">成果 {n.done}</span> : null}
          {n.cases > n.done ? <span className="tb-chip tb-chip-plain">事件 {n.cases - n.done}</span> : null}
          {!n.real ? <span className="tb-chip tb-chip-plain">推測</span> : null}
        </span>
      </button>
    );
  };
  const column = (title: string, color: string, list: typeof around, arrow: string) => (
    <div className="flex min-w-0 flex-col gap-1.5">
      <h4 className="flex items-center gap-1.5 text-xs font-bold text-tb-muted">
        <Swatch color={color} square />
        {title}（{list.length}）
      </h4>
      {list.length > 0 ? list.map((n) => neighbor(n, arrow)) : <span className="text-xs text-tb-faint">目前沒有</span>}
    </div>
  );
  const wide = (title: string, color: string, list: typeof around) =>
    list.length > 0 ? (
      <div className="flex flex-col gap-1.5">
        <h4 className="flex items-center gap-1.5 text-xs font-bold text-tb-muted">
          <Swatch color={color} square />
          {title}（{list.length}）
        </h4>
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 xl:grid-cols-3">{list.map((n) => neighbor(n, '⇄'))}</div>
      </div>
    ) : null;

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-tb-muted">
        選一位夥伴放在中間，看誰會把客戶帶給他、他會把客戶帶給誰、誰和他服務同一群客戶。滑到（或點）旁邊的夥伴，看兩人可以怎麼合作。
      </p>
      <div className="flex flex-col gap-1.5">
        {['A', 'B', 'C', 'D', 'X'].map((group) => {
          const list = data.cards.filter((card) => (card.group || 'X') === group);
          if (list.length === 0) return null;
          return (
            <div key={group} className="flex flex-wrap items-center gap-1">
              <span className="w-5 text-xs font-bold" style={{ color: tone(group) }}>
                {group === 'X' ? '未' : group}
              </span>
              {list.map((card) => (
                <button
                  key={card.name}
                  type="button"
                  title={`${card.name}・${card.industry}`}
                  aria-pressed={who === card.name}
                  onClick={() => (setWho(card.name), onPair(null))}
                  className={`rounded-full ${who === card.name ? 'ring-2 ring-tb-text ring-offset-1' : 'opacity-80 hover:opacity-100'}`}
                >
                  <Avatar name={card.name} photos={photos} size={30} group={card.group} />
                </button>
              ))}
            </div>
          );
        })}
      </div>
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[1fr_auto_1fr]">
        {column('把客戶帶給他', KIND_COLOR.r, groups.in, '→')}
        <div className="tb-card flex flex-col items-center gap-1.5 self-start p-4 text-center" style={{ borderTop: `3px solid ${tone(person?.group ?? '')}` }}>
          <Avatar name={who} photos={photos} size={72} group={person?.group} />
          <b>{who}</b>
          <small className="text-tb-muted">{person?.industry}</small>
          <div className="flex flex-wrap justify-center gap-1 text-xs">
            <span className="tb-chip tb-chip-plain">連結 {around.length} 人</span>
            <span className="tb-chip tb-chip-plain">一起經歷事件 {around.filter((n) => n.cases > 0).length} 人</span>
          </div>
          <Link href={memberHref(who)} className="text-xs font-semibold">
            名片與上下游 →
          </Link>
        </div>
        {column('他把客戶帶給', KIND_COLOR.r, groups.out, '→')}
      </div>
      {wide('互相引薦', KIND_COLOR.r, groups.mutual)}
      {wide('服務同一群客戶', KIND_COLOR.o, groups.overlap)}
      {wide('在找同類引薦對象', KIND_COLOR.c, groups.circle)}
      {wide('一起經歷的事件（成果・進行中・提案・活動・可接棒）', KIND_COLOR.e, groups.cases)}
    </div>
  );
}

function MatrixTable({ data, pair, onPair }: { data: ChainData; pair: [string, string] | null; onPair: (pair: [string, string] | null) => void }) {
  const [sort, setSort] = useState<'group' | 'degree'>('group');
  const [kinds, setKinds] = useState<Record<LinkKind, boolean>>({ r: true, o: true, c: true });
  const [focus, setFocus] = useState<string | null>(null);
  const links = useMemo(() => linkIndex(data), [data]);
  const visible = (a: string, b: string) => {
    const link = links[a < b ? `${a}|${b}` : `${b}|${a}`];
    if (!link) return null;
    const shown = (['r', 'o', 'c'] as const).filter((kind) => link.kinds.includes(kind) && kinds[kind]);
    return shown.length > 0 ? { shown, real: shown.some((kind) => link.real.includes(kind)) } : null;
  };
  const cards = data.cards.map((card, seq) => ({ ...card, group: card.group || 'X', seq }));
  const degree = (name: string) => cards.filter((other) => other.name !== name && visible(name, other.name)).length;
  const groupOrder = ['A', 'B', 'C', 'D', 'X'];
  const order =
    sort === 'group'
      ? groupOrder.flatMap((group) => cards.filter((card) => card.group === group))
      : [...cards].sort((a, b) => degree(b.name) - degree(a.name) || a.seq - b.seq);
  const bands =
    sort === 'group'
      ? groupOrder
          .map((group) => [group, cards.filter((card) => card.group === group).length] as const)
          .filter(([, count]) => count > 0)
      : null;
  const groupName = new Map(data.groups.map((group) => [group.code, group.name]));
  const on = (name: string) => focus && (name === focus || Boolean(visible(focus, name)));

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Toggle pressed={sort === 'group'} onClick={() => setSort('group')}>
          依組別
        </Toggle>
        <Toggle pressed={sort === 'degree'} onClick={() => setSort('degree')}>
          依連結數
        </Toggle>
        <span className="mx-1 h-4 w-px bg-tb-line" />
        {(['r', 'o', 'c'] as const).map((kind) => (
          <Toggle key={kind} pressed={kinds[kind]} onClick={() => setKinds({ ...kinds, [kind]: !kinds[kind] })}>
            <Swatch color={KIND_COLOR[kind]} square />
            {EDGE_TAG[kind]}
          </Toggle>
        ))}
        <span className="text-xs text-tb-muted">淡色＝推測・白點＝不只一種關係・點名字只看這個人・點色塊看兩人關係</span>
      </div>
      <div className="max-h-[75vh] overflow-auto rounded-xl border border-tb-line bg-tb-surf">
        <table className="border-separate border-spacing-[2px] text-xs">
          <thead>
            {bands ? (
              <tr>
                <th className="sticky left-0 top-0 z-30 bg-tb-surf" />
                {bands.map(([group, count]) => (
                  <th key={group} colSpan={count} className="sticky top-0 z-20 h-6 bg-tb-surf text-left font-bold" style={{ color: tone(group), borderBottom: `2px solid ${tone(group)}` }}>
                    {group === 'X' ? '未編組' : `${group} ${groupName.get(group) ?? ''}`}
                  </th>
                ))}
              </tr>
            ) : null}
            <tr>
              <th className={`sticky left-0 z-30 bg-tb-surf ${bands ? 'top-6' : 'top-0'}`} />
              {order.map((card) => (
                <th key={card.name} className={`sticky z-20 bg-tb-surf p-0 align-bottom ${bands ? 'top-6' : 'top-0'}`}>
                  <button
                    type="button"
                    onClick={() => setFocus(focus === card.name ? null : card.name)}
                    title={card.industry}
                    className={`h-20 w-5 text-[11px] font-semibold [writing-mode:vertical-rl] ${focus && !on(card.name) ? 'opacity-30' : ''}`}
                    style={{ color: tone(card.group) }}
                  >
                    {card.name}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {order.map((row) => (
              <tr key={row.name}>
                <th className="sticky left-0 z-10 bg-tb-surf pr-1 text-right">
                  <button
                    type="button"
                    onClick={() => setFocus(focus === row.name ? null : row.name)}
                    title={row.industry}
                    className={`whitespace-nowrap text-[11px] font-semibold ${focus && !on(row.name) ? 'opacity-30' : ''}`}
                    style={{ color: tone(row.group) }}
                  >
                    {row.name}
                    <span className="ml-1 text-tb-faint">{degree(row.name)}</span>
                  </button>
                </th>
                {order.map((col) => {
                  if (row.name === col.name) return <td key={col.name} className="h-5 w-5 rounded-[3px] bg-tb-line" />;
                  const cell = visible(row.name, col.name);
                  const same = bands && row.group === col.group;
                  const lit = !focus || row.name === focus || col.name === focus;
                  const chosen = pair && ((pair[0] === row.name && pair[1] === col.name) || (pair[0] === col.name && pair[1] === row.name));
                  if (!cell) {
                    return <td key={col.name} className="h-5 w-5 rounded-[3px]" style={{ background: same ? 'var(--tb-surf2)' : undefined, opacity: lit ? 1 : 0.4 }} />;
                  }
                  return (
                    <td key={col.name} className="h-5 w-5 p-0">
                      <button
                        type="button"
                        title={`${row.name} × ${col.name}`}
                        aria-label={`${row.name} 和 ${col.name}`}
                        onClick={() => onPair([row.name, col.name])}
                        className={`relative block h-5 w-5 rounded-[3px] ${chosen ? 'ring-2 ring-tb-text' : ''}`}
                        style={{ background: KIND_COLOR[cell.shown[0]], opacity: (cell.real ? 1 : 0.4) * (lit ? 1 : 0.15) }}
                      >
                        {cell.shown.length > 1 ? <span className="absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white" /> : null}
                      </button>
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

// ---------------------------------------------------------------------------
// 串連劇本: the relay
// ---------------------------------------------------------------------------

export function RelayPlaybooks({
  books,
  pairs,
  photos,
  groupNames,
}: {
  books: RelayBook[];
  /** Leaders only. Without it the relay shows the hand-off but not who has worked together. */
  pairs?: Record<string, PairInfo & { has: boolean }>;
  photos: PhotoMap;
  groupNames: Record<string, string>;
}) {
  const [current, setCurrent] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  const [pinned, setPinned] = useState<number | null>(null);
  const book = books[current];
  if (!book) return null;
  const active = hover ?? pinned;
  const a = active !== null ? book.steps[active] : null;
  const b = active !== null ? book.steps[active + 1] : null;
  const info = active !== null ? pairs?.[`${current}-${active}`] : undefined;
  const names = (step: RelayBook['steps'][number] | null | undefined) => (step && step.kind === 'people' ? step.people.map((person) => person.name).join('／') : '');
  const role = (step: RelayBook['steps'][number] | null | undefined) => (step && step.kind === 'people' ? step.role : '');

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-tb-muted">
        一個需求進來，夥伴依序接棒。選一條劇本，滑到（或點）兩人中間的箭頭，看他們交棒時可以怎麼合作。
        {pairs ? '紅點＝兩人已有事件紀錄（成果、進行中、提案或引薦）。' : ''}虛線＝位置推測。
      </p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {books.map((item, index) => (
          <button
            key={item.code}
            type="button"
            aria-pressed={index === current}
            onClick={() => (setCurrent(index), setHover(null), setPinned(null))}
            className={`flex flex-col gap-1.5 rounded-lg border p-2.5 text-left ${index === current ? 'border-tb-text bg-tb-surf2' : 'border-tb-line'}`}
          >
            <span className="flex items-center gap-2 text-sm">
              <span className="font-mono text-xs text-tb-faint">{item.code}</span>
              <b>{item.name}</b>
            </span>
            <span className="flex items-center gap-2">
              <span className="flex -space-x-1.5">
                {item.people.slice(0, 6).map((name) => (
                  <Avatar key={name} name={name} photos={photos} size={22} />
                ))}
              </span>
              <small className="text-tb-muted">
                {item.steps.length} 棒・{item.people.length} 人
              </small>
            </span>
          </button>
        ))}
      </div>

      <section className="tb-card flex flex-col gap-3 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-mono text-2xl font-bold text-tb-faint">{book.code}</span>
          <div className="min-w-0">
            <h3 className="text-lg font-bold">{book.name}</h3>
            <small className="text-tb-muted">
              {book.sub}
              {book.isNew ? '・新增' : ''}
            </small>
          </div>
          <div className="ml-auto flex flex-wrap gap-1">
            {book.groups.map((group) => (
              <span key={group} className="tb-chip" style={{ borderColor: tone(group), color: tone(group) }}>
                {group} {groupNames[group] ?? ''}
              </span>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-stretch gap-1.5" onMouseLeave={() => setHover(null)}>
          {book.steps.map((step, index) => {
            const link = index > 0 ? pairs?.[`${current}-${index - 1}`] : undefined;
            const inPair = active !== null && (index === active || index === active + 1);
            return (
              <div key={index} className="flex items-stretch gap-1.5">
                {index > 0 ? (
                  <button
                    type="button"
                    aria-label={`第 ${index} 棒到第 ${index + 1} 棒的合作`}
                    aria-pressed={pinned === index - 1}
                    onMouseEnter={() => setHover(index - 1)}
                    onFocus={() => setHover(index - 1)}
                    onClick={() => setPinned(pinned === index - 1 ? null : index - 1)}
                    className={`relative flex w-6 items-center justify-center rounded ${active === index - 1 ? 'bg-tb-surf2' : ''}`}
                  >
                    <span className="text-tb-faint">→</span>
                    {link?.has ? <span className="absolute right-0.5 top-1/3 h-2 w-2 rounded-full bg-tb-bad" aria-hidden="true" /> : null}
                  </button>
                ) : null}
                <Station step={step} index={index} photos={photos} faded={active !== null && !inPair} />
              </div>
            );
          })}
        </div>

        {active !== null && a && b ? (
          a.kind === 'people' && b.kind === 'people' ? (
            info ? (
              <PairCard
                info={info}
                photos={photos}
                lead={<HandOff a={names(a)} b={names(b)} ra={role(a)} rb={role(b)} />}
                emptyHint="資料庫還沒有兩人直接合作的紀錄，很適合排一次一對一，聊聊客戶在哪個時間點交棒。"
              />
            ) : (
              <div className="tb-card p-3">
                <HandOff a={names(a)} b={names(b)} ra={role(a)} rb={role(b)} />
              </div>
            )
          ) : (
            <div className="tb-card p-3 text-sm">這一棒目前分會內沒有人承接。</div>
          )
        ) : (
          <p className="text-xs text-tb-muted">把滑鼠移到兩人中間的箭頭（手機用點的），看這一棒交給下一棒時可以怎麼合作。</p>
        )}
        {book.note ? <p className="rounded-lg bg-tb-surf2 p-3 text-sm">{book.note}</p> : null}
      </section>
    </div>
  );
}

function HandOff({ a, b, ra, rb }: { a: string; b: string; ra: string; rb: string }) {
  return (
    <p className="text-sm">
      {a} 做完「<em>{ra}</em>」，客戶接著需要「<em>{rb}</em>」，這時交給 {b}。
    </p>
  );
}

function Station({ step, index, photos, faded }: { step: RelayBook['steps'][number]; index: number; photos: PhotoMap; faded: boolean }) {
  const base = `relative flex w-28 flex-col items-center gap-1 rounded-lg border p-2 text-center transition-opacity ${faded ? 'opacity-35' : ''}`;
  const number = <span className="absolute left-1.5 top-1 font-mono text-[10px] text-tb-faint">{index + 1}</span>;
  if (step.kind === 'gap') {
    return (
      <div className={`${base} border-tb-bad`}>
        {number}
        <span className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-tb-bad font-bold text-tb-bad">!</span>
        <span className="text-xs font-semibold">{step.text}</span>
        <span className="text-[11px] text-tb-bad">分會內暫無</span>
      </div>
    );
  }
  if (step.kind === 'text') {
    return (
      <div className={`${base} border-tb-line`}>
        {number}
        <span className="pt-3 text-xs">{step.text}</span>
      </div>
    );
  }
  const one = step.people.length === 1;
  return (
    <div className={`${base} border-tb-line`}>
      {number}
      <span className="flex -space-x-2">
        {step.people.map((person) => (
          <span key={person.name} className={person.guess ? 'rounded-full border-2 border-dashed border-tb-faint opacity-70' : ''}>
            <Avatar name={person.name} photos={photos} size={one ? 44 : 32} />
          </span>
        ))}
      </span>
      <span className="text-xs font-semibold">{step.people.map((person) => person.name).join('／')}</span>
      <span className="text-[11px] text-tb-muted">{step.role}</span>
    </div>
  );
}
