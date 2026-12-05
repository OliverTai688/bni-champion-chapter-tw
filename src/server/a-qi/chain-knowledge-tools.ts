import 'server-only';

import { relationsOf, searchCards, type BusinessCard, type ChainData } from '@/lib/chains/data';
import { getCurrentChains } from '@/server/chains/store';
import { objectSchema, type AgentTool, type AgentToolContext } from '@/server/agent/tools';

/**
 * 長冠軍產業鏈 knowledge for 阿麒 (ARC-013, owner 2026-12-05).
 * - get_industry_chains, get_business_card: the business level. Groups, private chats, the studio and 我的 AI.
 * - get_chain_relationships: referrals, client overlap, contact circles, cases, pairs. 阿麒工作室 only, for
 *   leaders who pass getProfileAccess (context.profileAccess, set by the server), like partner knowledge.
 */

export const CHAIN_RELATIONSHIP_TOOL = 'get_chain_relationships';

const NO_DATA = JSON.stringify({ data: false, note: '網站還沒有匯入長冠軍產業鏈資料。幹部可以在「人脈與產業鏈」頁匯入。' });

function str(input: unknown, key: string, max = 40) {
  const value = input && typeof input === 'object' ? (input as Record<string, unknown>)[key] : undefined;
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function norm(value: string) {
  return value.normalize('NFKC').replace(/\s+/g, '').toLowerCase();
}

function findCard(data: ChainData, name: string) {
  const wanted = norm(name);
  if (!wanted) return { card: null, candidates: [] as string[] };
  const exact = data.cards.filter((card) => norm(card.name) === wanted || (card.nick && norm(card.nick) === wanted));
  if (exact.length === 1) return { card: exact[0], candidates: [] };
  const loose = data.cards.filter((card) => norm(card.name).includes(wanted) || (wanted.length >= 2 && wanted.includes(norm(card.name).slice(-2))));
  if (loose.length === 1) return { card: loose[0], candidates: [] };
  return { card: null, candidates: (exact.length ? exact : loose).map((card) => card.name).slice(0, 8) };
}

function brief(card: BusinessCard) {
  return {
    name: card.name,
    industry: card.industry,
    company: card.company || null,
    subs: card.subs,
    intro: card.headline || card.pitch.slice(0, 120),
    idealCustomers: card.ideal.slice(0, 6),
  };
}

function full(card: BusinessCard) {
  return {
    name: card.name,
    nickname: card.nick || null,
    industry: card.industry,
    company: card.company || null,
    title: card.title || null,
    subs: card.subs,
    roleInChain: card.role || null,
    slogan: card.slogan || null,
    pitch: card.pitch || null,
    idealCustomers: card.ideal,
    wantsToMeet: card.seeks,
    page: card.url || null,
  };
}

function asOf(current: { version: number; importedAt: Date }) {
  return `第 ${current.version} 版，${current.importedAt.toISOString().slice(0, 10)} 匯入`;
}

const industryChainsTool: AgentTool = {
  name: 'get_industry_chains',
  description:
    '查長冠軍產業鏈：四大組、16 條子鏈（鏈長、成員、共同客戶、缺口、運作狀況）、串連劇本、缺口邀新。query 給空字串看全部；給行業、客戶類型、子鏈代號或關鍵字（例如「裝修」「醫生」「B2」「餐廳」）會列出相關的子鏈和夥伴（行業、公司、一句話介紹、理想客戶）。有人問「某個行業找誰」「我們分會有沒有做某某的」時用。',
  inputSchema: objectSchema({ query: { type: 'string', description: '行業、客戶、子鏈代號或關鍵字；全部就給空字串' } }),
  async run(input) {
    const current = await getCurrentChains();
    if (!current) return NO_DATA;
    const { data } = current;
    const query = str(input, 'query', 30);
    const q = norm(query);
    const subs = data.subs.filter(
      (sub) => !q || norm(`${sub.code}${sub.group}${sub.title}${sub.clients}${sub.gaps}`).includes(q),
    );
    const cards = q ? searchCards(data.cards, query).slice(0, 12) : [];
    return JSON.stringify({
      source: asOf(current),
      groups: q ? undefined : data.groups.map((group) => ({ code: group.code, name: group.name, leader: group.leader, clients: group.clients })),
      subChains: subs.map((sub) => ({
        code: sub.code,
        title: sub.title,
        leader: sub.leader,
        members: sub.members,
        clients: sub.clients,
        gaps: sub.gaps,
        status: sub.stateLabel,
      })),
      partners: cards.map(brief),
      playbooks: !q || /劇本|串連|流程|開店|餐廳/.test(query) ? data.playbooks.map((book) => ({ title: book.title, steps: book.steps })) : undefined,
      recruitWaves: !q || /缺|邀|新/.test(query) ? data.waves : undefined,
      note: '這是分會的產業鏈和事業資訊，可以在群組回答。不要說夥伴之間的關係、誰引薦過誰、合作案例。要某位夥伴的完整介紹用 get_business_card；會員可以在「產業鏈」頁看（get_site_links）。',
    });
  },
};

const businessCardTool: AgentTool = {
  name: 'get_business_card',
  description:
    '查一位夥伴的事業名片（長冠軍產業鏈）：行業、公司、職稱、所在子鏈、口號、服務介紹、理想客戶、想認識的行業、分會網站介紹頁。有人問「某某是做什麼的」「某某的理想客戶是誰」「要怎麼幫某某引薦」時用。',
  inputSchema: objectSchema({ member: { type: 'string', description: '夥伴的姓名或英文名' } }),
  async run(input) {
    const current = await getCurrentChains();
    if (!current) return NO_DATA;
    const { card, candidates } = findCard(current.data, str(input, 'member'));
    if (!card) return JSON.stringify({ found: false, candidates, note: candidates.length ? '有幾位名字相近，請對方確認。' : '產業鏈裡沒有這位夥伴。' });
    return JSON.stringify({
      found: true,
      source: asOf(current),
      card: full(card),
      note: '事業資訊可以分享。不要說他和誰有引薦、合作或其他關係。',
    });
  },
};

const NO_ACCESS =
  '夥伴之間的關係與合作案例只開放給在任的領導團隊（含品牌成長）。發問的這位目前沒有權限，請說明這一點，可以改查產業鏈分組或事業名片。';

const chainRelationshipsTool: AgentTool = {
  name: CHAIN_RELATIONSHIP_TOOL,
  description:
    '（工作室、在任幹部）查長冠軍產業鏈裡夥伴之間的關係：member 給姓名時列出他會引薦給誰、誰會引薦給他、客戶重疊、人脈圈相通、一起做過的案子、上下游和建議先約誰；給空字串時列出建議的配對、大客戶來源、跨圈樞紐、群集與合作案例。不能貼到 LINE。',
  inputSchema: objectSchema({ member: { type: 'string', description: '夥伴姓名；看全分會就給空字串' } }),
  async run(input, context: AgentToolContext) {
    if (!context.profileAccess) throw new Error(NO_ACCESS);
    const current = await getCurrentChains();
    if (!current) return NO_DATA;
    const { data } = current;
    const name = str(input, 'member');
    if (name) {
      const { card, candidates } = findCard(data, name);
      if (!card) return JSON.stringify({ found: false, candidates });
      const rel = relationsOf(data, card.name);
      const list = (rows: Array<{ name: string; why: string; guess: boolean }>) => rows.slice(0, 15).map((row) => ({ name: row.name, why: row.why, guess: row.guess }));
      return JSON.stringify({
        source: asOf(current),
        name: card.name,
        refersTo: list(rel.links.refers_to),
        referredBy: list(rel.links.referred_by),
        clientOverlap: list(rel.links.client_overlap),
        contactCircle: list(rel.links.contact_circle),
        cases: rel.cases.map((item) => ({ title: item.title, level: item.level, who: item.who })),
        position: rel.card
          ? { chain: rel.card.chainNote, upstream: rel.card.upstream, downstream: rel.card.downstream, meetFirst: rel.card.meetFirst }
          : null,
        note: 'guess 為 true 的是推測，回答時要說明。關係資料只在工作室談。',
      });
    }
    const rel = data.relationships;
    return JSON.stringify({
      source: asOf(current),
      pairs: rel.pairs.map((pair) => ({ who: pair.who, why: pair.why, isNew: pair.isNew })),
      hotClientSources: rel.hot.map((item) => ({ name: item.name, peopleWhoWantTheirClients: item.n, why: item.why })),
      hubs: rel.hubs,
      clusters: rel.clusters.map((cluster) => ({ title: cluster.title, core: cluster.core })),
      cases: rel.cases.map((item) => ({ title: item.title, level: item.level, who: item.who })),
    });
  },
};

/** Business level: everywhere 阿麒 talks. */
export const CHAIN_BUSINESS_TOOLS: AgentTool[] = [industryChainsTool, businessCardTool];
/** Studio only, behind the profile gate. */
export const CHAIN_RELATIONSHIP_TOOLS: AgentTool[] = [chainRelationshipsTool];
