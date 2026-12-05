// 長冠軍產業鏈: who links to whom, for the leaders' 關係網, 連結矩陣, 群集 and 串連劇本 views (ARC-013).
// Pure module, safe on client and server. Ported from the 長冠軍產業鏈儀表板's own logic so the site shows
// the same picture. Everything here is relationship data: leader pages only, never member pages or LINE.

import type { ChainCase, ChainData, EdgeType } from './data';

/** r = referral, o = client overlap, c = contact circle, e = worked together (a case with results or in progress). */
export type LinkKind = 'r' | 'o' | 'c';
export type NetKind = 'e' | LinkKind;

export const KIND_LABEL: Record<NetKind, string> = {
  e: '一起合作（成果・進行中）',
  r: '引薦',
  o: '客戶重疊',
  c: '人脈圈',
};

/** Same colours across the graph, matrix and pair cards. */
export const KIND_COLOR: Record<NetKind, string> = {
  e: 'var(--tb-ok)',
  r: 'var(--tb-late)',
  o: 'var(--tb-guest)',
  c: 'var(--tb-sub)',
};

const KIND_OF: Record<EdgeType, LinkKind> = {
  refers_to: 'r',
  referred_by: 'r',
  client_overlap: 'o',
  contact_circle: 'c',
};

export function pairKey(a: string, b: string) {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

export interface PairLink {
  kinds: NetKind[];
  /** Kinds backed by at least one edge that is not a guess. */
  real: NetKind[];
}

function addKind(list: NetKind[], kind: NetKind) {
  if (!list.includes(kind)) list.push(kind);
}

/** Every pair with at least one edge. Kinds are r, o, c. */
export function linkIndex(data: ChainData) {
  const links: Record<string, PairLink> = {};
  for (const edge of data.relationships.edges) {
    const key = pairKey(edge.from, edge.to);
    const link = (links[key] ??= { kinds: [], real: [] });
    addKind(link.kinds, KIND_OF[edge.type]);
    if (!edge.guess) addKind(link.real, KIND_OF[edge.type]);
  }
  return links;
}

/** linkIndex plus e: members who share a case with results or in progress (people outside the case excluded). */
export function networkIndex(data: ChainData) {
  const links = linkIndex(data);
  const members = new Set(data.cards.map((card) => card.name));
  for (const item of data.relationships.cases) {
    if (item.level !== '已有成果' && item.level !== '合作進行中') continue;
    const who = item.who.filter((name) => !item.external.includes(name) && members.has(name));
    who.forEach((a, index) =>
      who.slice(index + 1).forEach((b) => {
        const link = (links[pairKey(a, b)] ??= { kinds: [], real: [] });
        addKind(link.kinds, 'e');
        addKind(link.real, 'e');
      }),
    );
  }
  return links;
}

export function sortKinds(kinds: NetKind[]) {
  return (['e', 'r', 'o', 'c'] as const).filter((kind) => kinds.includes(kind));
}

// ---------------------------------------------------------------------------
// Two people (or two relay steps): what links them
// ---------------------------------------------------------------------------

const CASE_LEVELS: Record<string, { rank: number; color: string }> = {
  已有成果: { rank: 4, color: 'var(--tb-ok)' },
  合作進行中: { rank: 3, color: 'var(--tb-gold)' },
  共同提案: { rank: 2, color: 'var(--tb-late)' },
  互換客戶名單: { rank: 2, color: 'var(--tb-sub)' },
  活動參與: { rank: 1.5, color: 'var(--tb-sub)' },
  可接棒: { rank: 1, color: 'var(--tb-guest)' },
};

export interface PairCase {
  code: string;
  title: string;
  level: string;
  color: string;
  note: string;
  rank: number;
}

/** How a case connects people on side a with people on side b. */
export function caseRelation(item: ChainCase, as: string[], bs: string[]): PairCase {
  const a = as.filter((name) => item.who.includes(name));
  const b = bs.filter((name) => item.who.includes(name));
  const external = [...a, ...b].filter((name) => item.external.includes(name));
  let level = external.length > 0 ? '可接棒' : CASE_LEVELS[item.level] ? item.level : '合作進行中';
  let note = '';
  if (external.length > 0) {
    note = `${item.level}的案子，${external.join('、')} 列為後續可接棒`;
  } else if (item.level === '活動參與') {
    note = a.includes(item.who[0]) || b.includes(item.who[0]) ? `出席 ${item.who[0]} 舉辦的活動` : `同場出席 ${item.who[0]} 舉辦的活動`;
  } else if (item.segments && a.length === 1 && b.length === 1 && item.segments[a[0]] && item.segments[b[0]]) {
    const sa = item.segments[a[0]];
    const sb = item.segments[b[0]];
    note = sa.some((part) => sb.includes(part)) ? '同一條鏈' : `同案、不同環節：${a[0]} 在${sa.join('、')}，${b[0]} 在${sb.join('、')}`;
  }
  if (!CASE_LEVELS[level]) level = '合作進行中';
  return { code: item.code, title: item.title, level, color: CASE_LEVELS[level].color, note, rank: CASE_LEVELS[level].rank };
}

export interface PairEdge {
  kind: LinkKind;
  guess: boolean;
  text: string;
  why: string;
}

export interface PairInfo {
  as: string[];
  bs: string[];
  edges: PairEdge[];
  cases: PairCase[];
}

function edgeText(type: EdgeType, from: string, to: string) {
  switch (type) {
    case 'refers_to':
      return `${from} 會把客戶引薦給 ${to}`;
    case 'referred_by':
      return `${to} 會把客戶引薦給 ${from}`;
    case 'client_overlap':
      return `${from} 和 ${to} 服務同一群客戶`;
    default:
      return `${from} 和 ${to} 在找同一類引薦對象`;
  }
}

export function pairInfo(data: ChainData, as: string[], bs: string[]): PairInfo {
  const seen = new Set<string>();
  const edges: PairEdge[] = [];
  for (const edge of data.relationships.edges) {
    const crosses = (as.includes(edge.from) && bs.includes(edge.to)) || (bs.includes(edge.from) && as.includes(edge.to));
    if (!crosses) continue;
    const key = [edge.from, edge.to, edge.type, edge.why].join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    edges.push({ kind: KIND_OF[edge.type], guess: edge.guess, text: edgeText(edge.type, edge.from, edge.to), why: edge.why });
  }
  const cases = data.relationships.cases
    .filter((item) => as.some((name) => item.who.includes(name)) && bs.some((name) => item.who.includes(name)))
    .map((item) => caseRelation(item, as, bs))
    .sort((x, y) => y.rank - x.rank);
  return { as, bs, edges, cases };
}

// ---------------------------------------------------------------------------
// One person and everyone around them (夥伴關係圖)
// ---------------------------------------------------------------------------

export interface Neighbor {
  name: string;
  /** They bring clients to the person. */
  in: boolean;
  /** The person brings clients to them. */
  out: boolean;
  overlap: boolean;
  circle: boolean;
  real: boolean;
  cases: number;
  done: number;
}

export function neighbors(data: ChainData, person: string): Neighbor[] {
  const found: Record<string, Neighbor> = {};
  const get = (name: string) => (found[name] ??= { name, in: false, out: false, overlap: false, circle: false, real: false, cases: 0, done: 0 });
  for (const edge of data.relationships.edges) {
    if (edge.from !== person && edge.to !== person) continue;
    const mine = edge.from === person;
    const other = get(mine ? edge.to : edge.from);
    if (edge.type === 'client_overlap') other.overlap = true;
    else if (edge.type === 'contact_circle') other.circle = true;
    else if ((edge.type === 'refers_to') === mine) other.out = true;
    else other.in = true;
    if (!edge.guess) other.real = true;
  }
  for (const item of data.relationships.cases) {
    if (!item.who.includes(person)) continue;
    for (const name of item.who) {
      if (name === person) continue;
      const other = get(name);
      other.cases += 1;
      other.real = true;
      if (caseRelation(item, [person], [name]).level === '已有成果') other.done += 1;
    }
  }
  const members = new Set(data.cards.map((card) => card.name));
  return Object.values(found).filter((item) => members.has(item.name));
}

// ---------------------------------------------------------------------------
// 串連劇本: the relay, step by step
// ---------------------------------------------------------------------------

export type RelayStep =
  | { kind: 'people'; people: Array<{ name: string; guess: boolean }>; role: string }
  | { kind: 'gap'; text: string }
  | { kind: 'text'; text: string };

export interface RelayBook {
  code: string;
  name: string;
  sub: string;
  isNew: boolean;
  steps: RelayStep[];
  people: string[];
  groups: string[];
  note: string;
}

/** Reads a playbook flow like "邱孟婷(找店面) → 陳泓睿(產權) → 陳平＊(商空設計)／陳志誠(室內設計)". */
export function parseFlow(flow: string, names: string[]): RelayStep[] {
  const byLength = [...names].sort((a, b) => b.length - a.length);
  return flow
    .replace(/\n/g, ' ')
    .split('→')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((segment): RelayStep => {
      if (/斷點/.test(segment)) return { kind: 'gap', text: segment.replace(/[[\]]/g, '').replace(/：?斷點/, '') };
      const people: Array<{ name: string; guess: boolean }> = [];
      // Every label in the step, read whole so "官網/SEO" is not cut at its slash; two people keep both roles.
      const role = [...segment.matchAll(/[（(](.*?)[）)]/g)].map((match) => match[1]).join('／');
      for (const piece of segment.split(/[／/]/).map((item) => item.trim()).filter(Boolean)) {
        const name = byLength.find((candidate) => piece.startsWith(candidate));
        if (name) people.push({ name, guess: piece.includes('＊') });
      }
      return people.length > 0 ? { kind: 'people', people, role } : { kind: 'text', text: segment };
    });
}

/** Business level: the relay steps of each playbook. Safe for members. */
export function relayBooks(data: Pick<ChainData, 'playbooks' | 'cards'>): RelayBook[] {
  const names = data.cards.map((card) => card.name);
  const groupOf = new Map(data.cards.map((card) => [card.name, card.group]));
  return data.playbooks.map((book) => {
    const title = book.title.replace(/〔.*?〕/, '');
    const match = title.match(/^(.*?)（(.*)）$/);
    const steps = parseFlow(book.flow, names);
    const people = [...new Set(steps.flatMap((step) => (step.kind === 'people' ? step.people.map((person) => person.name) : [])))];
    const groups = [...new Set(people.map((name) => groupOf.get(name)).filter((group): group is string => Boolean(group)))].sort();
    return {
      code: book.code,
      name: match ? match[1] : title,
      sub: match ? match[2] : '',
      isNew: /新增/.test(book.title),
      steps,
      people,
      groups,
      note: book.note,
    };
  });
}

/** Leaders only: what links each pair of neighbouring relay steps. Key: `${bookIndex}-${stepIndex}`. */
export function relayPairs(data: ChainData, books: RelayBook[]) {
  const pairs: Record<string, PairInfo & { has: boolean }> = {};
  books.forEach((book, bookIndex) => {
    book.steps.forEach((step, index) => {
      const next = book.steps[index + 1];
      if (!next || step.kind !== 'people' || next.kind !== 'people') return;
      const info = pairInfo(
        data,
        step.people.map((person) => person.name),
        next.people.map((person) => person.name),
      );
      pairs[`${bookIndex}-${index}`] = { ...info, has: info.cases.length > 0 || info.edges.some((edge) => !edge.guess) };
    });
  });
  return pairs;
}

// ---------------------------------------------------------------------------
// 關係網: a force layout, computed once, deterministic
// ---------------------------------------------------------------------------

export interface NetNode {
  id: string;
  group: string;
  x: number;
  y: number;
  r: number;
}

export interface NetLink {
  a: string;
  b: string;
  kinds: NetKind[];
  guess: boolean;
}

export interface NetZone {
  group: string;
  cx: number;
  cy: number;
  rx: number;
  ry: number;
}

export interface NetworkLayout {
  nodes: NetNode[];
  links: NetLink[];
  zones: NetZone[];
  viewBox: [number, number, number, number];
}

/** A small velocity-Verlet force layout, close to the dashboard's d3 settings, so nothing extra ships to the browser. */
export function layoutNetwork(data: ChainData): NetworkLayout {
  const index = networkIndex(data);
  const degree: Record<string, number> = {};
  for (const key of Object.keys(linkIndex(data))) for (const name of key.split('|')) degree[name] = (degree[name] ?? 0) + 1;
  const members = new Set(data.cards.map((card) => card.name));
  const DX = Math.round(420 * 1.8) + 120;
  const DY = 440;
  const centerX: Record<string, number> = { A: 0, B: DX, C: 0, D: DX };
  const centerY: Record<string, number> = { A: 0, B: 0, C: DY, D: DY };
  const radius = (id: string) => 13 + Math.sqrt(degree[id] ?? 0) * 1.9;

  type SimNode = NetNode & { vx: number; vy: number; tx: number; ty: number; links: number };
  const nodes: SimNode[] = data.cards.map((card, i) => {
    const tx = centerX[card.group] ?? DX / 2;
    const ty = centerY[card.group] ?? DY / 2;
    const angle = i * 2.399963;
    const spread = 10 * Math.sqrt(i + 0.5);
    return { id: card.name, group: card.group || 'X', x: tx + spread * Math.cos(angle), y: ty + spread * Math.sin(angle), r: radius(card.name), vx: 0, vy: 0, tx, ty, links: 0 };
  });
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const links: NetLink[] = [];
  const simLinks: Array<{ s: SimNode; t: SimNode }> = [];
  for (const [key, link] of Object.entries(index)) {
    const [a, b] = key.split('|');
    if (!members.has(a) || !members.has(b)) continue;
    const s = byId.get(a)!;
    const t = byId.get(b)!;
    s.links += 1;
    t.links += 1;
    simLinks.push({ s, t });
    links.push({ a, b, kinds: sortKinds(link.kinds), guess: link.real.length === 0 });
  }

  let alpha = 1;
  const alphaDecay = 1 - Math.pow(0.001, 1 / 300);
  for (let tick = 0; tick < 420; tick += 1) {
    alpha += (0 - alpha) * alphaDecay;
    for (const { s, t } of simLinks) {
      let x = t.x + t.vx - s.x - s.vx;
      let y = t.y + t.vy - s.y - s.vy;
      const length = Math.sqrt(x * x + y * y) || 1e-6;
      const l = ((length - 130) / length) * alpha * 0.03;
      x *= l;
      y *= l;
      const bias = s.links / (s.links + t.links);
      t.vx -= x * bias;
      t.vy -= y * bias;
      s.vx += x * (1 - bias);
      s.vy += y * (1 - bias);
    }
    for (const node of nodes) {
      for (const other of nodes) {
        if (other === node) continue;
        const x = other.x - node.x;
        const y = other.y - node.y;
        let d2 = x * x + y * y;
        if (d2 >= 260 * 260) continue;
        if (d2 < 1) d2 = Math.sqrt(d2 || 1);
        node.vx += (x * -300 * alpha) / d2;
        node.vy += (y * -300 * alpha) / d2;
      }
      node.vx += (node.tx - node.x) * 0.13 * alpha;
      node.vy += (node.ty - node.y) * 0.3 * alpha;
    }
    for (let i = 0; i < nodes.length; i += 1) {
      for (let j = i + 1; j < nodes.length; j += 1) {
        const a = nodes[i];
        const b = nodes[j];
        const r = a.r + 22 + b.r + 22;
        let x = a.x + a.vx - b.x - b.vx;
        const y = a.y + a.vy - b.y - b.vy;
        let d2 = x * x + y * y;
        if (d2 >= r * r) continue;
        if (d2 === 0) {
          x = 1e-3 * (j - i);
          d2 = x * x;
        }
        const d = Math.sqrt(d2);
        const l = (r - d) / d / 2;
        a.vx += x * l;
        a.vy += y * l;
        b.vx -= x * l;
        b.vy -= y * l;
      }
    }
    for (const node of nodes) {
      node.vx *= 0.6;
      node.vy *= 0.6;
      node.x += node.vx;
      node.y += node.vy;
    }
  }

  const zones: NetZone[] = [];
  for (const group of ['A', 'B', 'C', 'D']) {
    const inGroup = nodes.filter((node) => node.group === group);
    if (inGroup.length === 0) continue;
    const cx = inGroup.reduce((sum, node) => sum + node.x, 0) / inGroup.length;
    const cy = inGroup.reduce((sum, node) => sum + node.y, 0) / inGroup.length;
    const rx = Math.max(...inGroup.map((node) => Math.abs(node.x - cx) + node.r)) * 1.22 + 30;
    const ry = Math.max(...inGroup.map((node) => Math.abs(node.y - cy) + node.r)) * 1.22 + 30;
    zones.push({ group, cx, cy, rx, ry });
  }
  const xs = [...nodes.map((node) => node.x - 40), ...zones.map((zone) => zone.cx - zone.rx)];
  const ys = [...nodes.map((node) => node.y - 40), ...zones.map((zone) => zone.cy - zone.ry - 30)];
  const xe = [...nodes.map((node) => node.x + 40), ...zones.map((zone) => zone.cx + zone.rx)];
  const ye = [...nodes.map((node) => node.y + 40), ...zones.map((zone) => zone.cy + zone.ry + 34)];
  const x0 = Math.min(...xs) - 8;
  const y0 = Math.min(...ys);
  const round = (value: number) => Math.round(value * 10) / 10;
  return {
    nodes: nodes.map(({ id, group, x, y, r }) => ({ id, group, x: round(x), y: round(y), r: round(r) })),
    links,
    zones: zones.map((zone) => ({ group: zone.group, cx: round(zone.cx), cy: round(zone.cy), rx: round(zone.rx), ry: round(zone.ry) })),
    viewBox: [round(x0), round(y0), round(Math.max(Math.max(...xe) + 8 - x0, 200)), round(Math.max(Math.max(...ye) + 28 - y0, 200))],
  };
}

/** The three rows above the graph: hubs, most partners worked with, and members barely connected. */
export function networkSummary(data: ChainData) {
  const index = networkIndex(data);
  const entries = Object.entries(index);
  const rows = data.cards.map((card) => {
    const mine = entries.filter(([key]) => key.split('|').includes(card.name));
    return { name: card.name, real: mine.filter(([, link]) => link.real.length > 0).length, together: mine.filter(([, link]) => link.kinds.includes('e')).length };
  });
  return {
    hubs: [...rows].sort((a, b) => b.real - a.real).slice(0, 6),
    together: [...rows].sort((a, b) => b.together - a.together).slice(0, 6),
    lone: rows.filter((row) => row.real <= 3).sort((a, b) => a.real - b.real),
  };
}

/** Members in no sub-chain and leading nothing: the dashboard's 未編組 panel. */
export function unassigned(data: Pick<ChainData, 'cards' | 'groups' | 'subs'>) {
  const leaders = new Set(data.groups.map((group) => group.leader));
  return data.cards.filter(
    (card) =>
      card.subs.length === 0 &&
      !leaders.has(card.name) &&
      !data.subs.some((sub) => sub.leader === card.name || sub.members.includes(card.name)),
  );
}
