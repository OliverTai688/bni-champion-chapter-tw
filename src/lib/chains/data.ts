// 長冠軍產業鏈 knowledge (ARC-013): the chapter's industry service chains, members' business cards and how
// partners connect. Imported from the 長冠軍產業鏈儀表板 export; pure module, safe on client and server.
//
// Two levels (owner, 2026-12-05):
// - business: groups, sub-chains, chain playbooks, recruiting gaps, members' business cards. Every member.
// - relationships: referrals, client overlap, contact circles, collaboration cases, pairs, clusters, hot
//   clients, hubs. In-office leaders only (getProfileAccess), and never in a LINE group or private chat.

export interface ChainGroup {
  code: string;
  name: string;
  leader: string;
  count: number;
  clients: string[];
}

export interface SubChain {
  code: string;
  group: string;
  title: string;
  leader: string;
  members: string[];
  clients: string;
  gaps: string;
  /** ok | warn | bad, from the dashboard's status table. */
  state: string;
  stateLabel: string;
  stateNote: string;
}

export interface ChainPlaybook {
  code: string;
  title: string;
  steps: string;
  flow: string;
  note: string;
}

export interface RecruitWave {
  name: string;
  items: string[];
}

export interface BusinessCard {
  name: string;
  nick: string;
  industry: string;
  company: string;
  group: string;
  subs: string[];
  role: string;
  pitch: string;
  ideal: string[];
  seeks: string[];
  title: string;
  slogan: string;
  headline: string;
  url: string;
}

/** Leaders only: who to meet first, upstream, downstream, data completeness. */
export interface MemberRelations {
  name: string;
  chainNote: string;
  upstream: string;
  downstream: string;
  meetFirst: string;
  oneOnOne: boolean;
  dataQuality: string;
}

export type EdgeType = 'refers_to' | 'referred_by' | 'client_overlap' | 'contact_circle';

export interface ChainEdge {
  from: string;
  to: string;
  type: EdgeType;
  guess: boolean;
  why: string;
}

export interface ChainCase {
  code: string;
  title: string;
  who: string[];
  level: string;
  external: string[];
  /** Which part of the case each person worked on, e.g. { 黎士銓: ['餐飲業服務鏈'] }. Older imports have none. */
  segments?: Record<string, string[]>;
}

export interface ChainRelationships {
  edges: ChainEdge[];
  cases: ChainCase[];
  pairs: Array<{ who: string[]; why: string; isNew: boolean }>;
  clusters: Array<{ code: string; title: string; core: string[]; guess: string[] }>;
  triangles: Array<{ name: string; who: string[] }>;
  hot: Array<{ rank: number; name: string; n: number; why: string }>;
  hubs: Array<{ name: string; spans: string[] }>;
  engines: Array<{ name: string; core: string[]; guess: string[] }>;
  publicFaces: Array<{ role: string; name: string }>;
  members: MemberRelations[];
}

export interface ChainData {
  groups: ChainGroup[];
  subs: SubChain[];
  playbooks: ChainPlaybook[];
  waves: RecruitWave[];
  cards: BusinessCard[];
  relationships: ChainRelationships;
}

export const EDGE_TYPE_LABEL: Record<EdgeType, string> = {
  refers_to: '會引薦給對方',
  referred_by: '對方會引薦給他',
  client_overlap: '客戶重疊',
  contact_circle: '人脈圈相通',
};

const STATE_LABEL: Record<string, string> = { ok: '運作中', warn: '人少或沒有組長', bad: '需要調整', idle: '未定案' };
const EDGE_TYPES: Record<string, EdgeType> = { '我→他': 'refers_to', '他→我': 'referred_by', 客戶重疊: 'client_overlap', 人脈圈: 'contact_circle' };

// ---------------------------------------------------------------------------
// Reading the dashboard export
// ---------------------------------------------------------------------------

/**
 * Finds `DATA = {...}` in the dashboard's HTML and returns the object. Reads it as JSON text only: the page's
 * scripts are never run. Throws when the file is not a 長冠軍產業鏈儀表板 export.
 */
export function extractDashboardData(html: string): unknown {
  const marker = html.search(/\bDATA\s*=\s*\{/);
  if (marker < 0) throw new Error('找不到產業鏈資料（DATA）。請上傳「長冠軍產業鏈儀表板」的 HTML。');
  const start = html.indexOf('{', marker);
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < html.length; index += 1) {
    const char = html[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === '{') depth += 1;
    else if (char === '}') {
      depth -= 1;
      if (depth === 0) return JSON.parse(html.slice(start, index + 1));
    }
  }
  throw new Error('產業鏈資料不完整。');
}

function obj(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function arr(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function str(value: unknown, max = 2000) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function strs(value: unknown, max = 200) {
  return arr(value).map((item) => str(item, max)).filter(Boolean);
}

/** Turns the dashboard's DATA into ChainData, dropping anything unexpected. Photos are returned apart. */
export function normalizeDashboardData(raw: unknown): { data: ChainData; photos: Record<string, string> } {
  const root = obj(raw);
  const status = obj(root.status);
  const subs: SubChain[] = arr(root.subs).map((item) => {
    const row = obj(item);
    const code = str(row.code, 10);
    const st = arr(status[code]);
    const state = str(st[0], 10) || 'ok';
    return {
      code,
      group: str(row.group, 5),
      title: str(row.title, 80),
      leader: str(row.leader, 40),
      members: strs(row.members, 40),
      clients: str(row.clients, 300),
      gaps: str(row.gaps, 500),
      state,
      stateLabel: str(st[1], 40) || STATE_LABEL[state] || state,
      stateNote: str(st[2], 600),
    };
  });
  const members = arr(root.members).map(obj);
  const cards: BusinessCard[] = members.map((row) => {
    const profile = obj(row.profile);
    return {
      name: str(row.name, 40),
      nick: str(row.nick, 40),
      industry: str(row.industry, 80),
      company: str(row.company, 120),
      group: str(row.group, 5),
      subs: strs(row.subs, 10),
      role: str(row.role, 60),
      pitch: str(row.pitch, 1500),
      ideal: strs(row.ideal),
      seeks: strs(row.seeks),
      title: str(profile.role, 120),
      slogan: str(profile.slogan, 120),
      headline: str(profile.headline, 300),
      url: /^https:\/\//.test(str(profile.url, 300)) ? str(profile.url, 300) : '',
    };
  });
  const relationships: ChainRelationships = {
    edges: arr(root.edges).flatMap((item) => {
      const row = obj(item);
      const type = EDGE_TYPES[str(row.type, 10)];
      const from = str(row.s, 40);
      const to = str(row.t, 40);
      return type && from && to ? [{ from, to, type, guess: row.guess === true, why: str(row.why, 300) }] : [];
    }),
    cases: arr(root.cases).map((item) => {
      const row = obj(item);
      const segments: Record<string, string[]> = {};
      for (const [name, parts] of Object.entries(obj(row.seg))) {
        const list = strs(parts, 40);
        if (name && list.length > 0) segments[str(name, 40)] = list;
      }
      return { code: str(row.code, 10), title: str(row.title, 120), who: strs(row.who, 40), level: str(row.level, 20), external: strs(row.ext, 40), segments };
    }),
    pairs: arr(root.pairs).map((item) => {
      const row = obj(item);
      return { who: strs(row.who, 40), why: str(row.why, 300), isNew: row.new === true };
    }),
    clusters: arr(root.clusters).map((item) => {
      const row = obj(item);
      return { code: str(row.code, 10), title: str(row.title, 80), core: strs(row.core, 40), guess: strs(row.guess, 40) };
    }),
    triangles: arr(root.triangles).map((item) => {
      const row = obj(item);
      return { name: str(row.name, 80), who: strs(row.who, 40) };
    }),
    hot: arr(root.hot).map((item) => {
      const row = obj(item);
      return { rank: Number(row.rank) || 0, name: str(row.name, 40), n: Number(row.n) || 0, why: str(row.why, 300) };
    }),
    hubs: arr(root.hubs).map((item) => {
      const row = obj(item);
      return { name: str(row.name, 40), spans: strs(row.spans, 40) };
    }),
    engines: arr(root.engines).map((item) => {
      const row = obj(item);
      return { name: str(row.name, 80), core: strs(row.core, 40), guess: strs(row.guess, 40) };
    }),
    publicFaces: arr(root.public).map((item) => {
      const row = obj(item);
      return { role: str(row.role, 40), name: str(row.name, 40) };
    }),
    members: members.map((row) => {
      const card = obj(row.card);
      return {
        name: str(row.name, 40),
        chainNote: str(card.chain, 300),
        upstream: str(card.up, 600),
        downstream: str(card.down, 1200),
        meetFirst: str(card.first, 200),
        oneOnOne: row.oneOnOne === true,
        dataQuality: str(row.data, 20),
      };
    }),
  };
  const data: ChainData = {
    groups: arr(root.groups).map((item) => {
      const row = obj(item);
      return { code: str(row.code, 5), name: str(row.name, 40), leader: str(row.leader, 40), count: Number(row.count) || 0, clients: strs(row.clients, 60) };
    }),
    subs,
    playbooks: arr(root.chains).map((item) => {
      const row = obj(item);
      return { code: str(row.code, 10), title: str(row.title, 120), steps: str(row.steps, 400), flow: str(row.flow, 2000), note: str(row.note, 600) };
    }),
    waves: arr(root.waves).map((item) => {
      const row = obj(item);
      return { name: str(row.name, 60), items: strs(row.items, 200) };
    }),
    cards: cards.filter((card) => card.name),
    relationships,
  };
  if (data.groups.length === 0 || data.subs.length === 0 || data.cards.length === 0) {
    throw new Error('產業鏈資料缺少分組、子鏈或會員。');
  }
  const photos: Record<string, string> = {};
  for (const [name, value] of Object.entries(obj(root.photos))) {
    if (typeof value === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(value)) photos[name] = value;
  }
  return { data, photos };
}

// ---------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------

/** What every member may see: the business level. */
export interface ChainBusinessView {
  groups: ChainGroup[];
  subs: SubChain[];
  playbooks: ChainPlaybook[];
  waves: RecruitWave[];
  cards: BusinessCard[];
  /** 全分會公共財: the go-to person for a role every chain needs (品牌, 法律…). A role, not a relationship. */
  publicFaces: Array<{ role: string; name: string }>;
}

export function businessView(data: ChainData): ChainBusinessView {
  return {
    groups: data.groups,
    subs: data.subs,
    playbooks: data.playbooks,
    waves: data.waves,
    cards: data.cards,
    publicFaces: data.relationships.publicFaces,
  };
}

/** Everything one person is connected to, for the leaders' member view. */
export function relationsOf(data: ChainData, name: string) {
  const edges = data.relationships.edges.filter((edge) => edge.from === name || edge.to === name);
  const other = (edge: ChainEdge) => (edge.from === name ? edge.to : edge.from);
  // An edge is written from one side; seen from the other side the direction flips.
  const direction = (edge: ChainEdge): EdgeType => {
    if (edge.from === name || (edge.type !== 'refers_to' && edge.type !== 'referred_by')) return edge.type;
    return edge.type === 'refers_to' ? 'referred_by' : 'refers_to';
  };
  const grouped: Record<EdgeType, Array<{ name: string; why: string; guess: boolean }>> = {
    refers_to: [],
    referred_by: [],
    client_overlap: [],
    contact_circle: [],
  };
  for (const edge of edges) grouped[direction(edge)].push({ name: other(edge), why: edge.why, guess: edge.guess });
  return {
    links: grouped,
    cases: data.relationships.cases.filter((item) => item.who.includes(name)),
    card: data.relationships.members.find((row) => row.name === name) ?? null,
  };
}

/** Case-insensitive search over business cards: name, nickname, industry, company, pitch, ideal customers. */
export function searchCards(cards: BusinessCard[], query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return cards;
  return cards.filter((card) =>
    [card.name, card.nick, card.industry, card.company, card.pitch, card.title, ...card.ideal, ...card.seeks, ...card.subs]
      .join(' ')
      .toLowerCase()
      .includes(q),
  );
}
