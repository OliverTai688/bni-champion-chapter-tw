import 'server-only';

import { isStale, isNewbie, scorePair, type Partner } from '@/lib/one-to-one/score';
import { prisma } from '@/server/db/prisma';
import { loadPartners } from '@/server/one-to-one/partners';
import { objectSchema, type AgentTool, type AgentToolContext } from '@/server/agent/tools';

/**
 * Partner knowledge for 阿麒工作室 (PRD-006, ARC-010 §4). Studio only: never in a LINE group or private chat.
 * - Reads confirmed MemberProfile versions only (loadPartners forAQi). Drafts stay with 品牌顧問 until confirmed.
 * - rapport (hobbies, activities) never reaches 阿麒: loadPartners leaves it out and the DTO below picks fields by name.
 * - Same gate as /console/one-to-ones: the leader who posted must pass getProfileAccess(); the server sets
 *   context.profileAccess, the model cannot. Answers that used these tools are hidden from other viewers
 *   without that access (studio.ts).
 */

/** Tools behind the profile gate. Studio answers that used any of them are masked for other viewers (studio.ts). */
export const PROFILE_TOOL_NAMES = ['get_partner_profile', 'suggest_one_to_one', 'get_chain_relationships'] as const;

const NO_ACCESS =
  '夥伴知識檔只開放給在任的領導團隊（含品牌成長）。發問的這位目前沒有權限，請說明這一點，請在任幹部發問或到一對一工作台查看。';

const MAX_LIST = 5;

function asObject(input: unknown): Record<string, unknown> {
  return input && typeof input === 'object' && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
}

function str(input: unknown, key: string, max = 40) {
  const value = asObject(input)[key];
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function requireProfileAccess(context: AgentToolContext) {
  if (!context.profileAccess) throw new Error(NO_ACCESS);
}

function key(value: string) {
  return value.normalize('NFKC').replace(/[\s()（）]/g, '').toLowerCase();
}

/** Finds one partner by name or alias. Ambiguous or unknown names return the candidates instead. */
async function findPartner(partners: Partner[], name: string) {
  const wanted = key(name);
  if (!wanted) return { partner: null, candidates: [] as string[] };
  const aliases = await prisma.member.findMany({
    where: { id: { in: partners.map((partner) => partner.id) } },
    select: { id: true, aliases: true },
  });
  const aliasesOf = new Map(aliases.map((row) => [row.id, row.aliases.map(key)]));
  const exact = partners.filter((partner) => key(partner.name) === wanted || (aliasesOf.get(partner.id) ?? []).includes(wanted));
  if (exact.length === 1) return { partner: exact[0], candidates: [] };
  const loose = exact.length > 0 ? exact : partners.filter((partner) => key(partner.name).includes(wanted) || (wanted.length >= 2 && wanted.includes(key(partner.name))));
  if (loose.length === 1) return { partner: loose[0], candidates: [] };
  return { partner: null, candidates: loose.map((partner) => partner.name).slice(0, 8) };
}

function list(values: string[], max = MAX_LIST) {
  return values.slice(0, max);
}

/** What 阿麒 may see of one partner. Fields are picked one by one so nothing private rides along. */
export function partnerForAQi(partner: Partner, today: Date) {
  const profile = partner.profile;
  return {
    name: partner.name,
    industry: partner.industry,
    joinedAt: partner.joinedAt,
    newMember: isNewbie(partner, today),
    mentor: partner.mentorName,
    chains: partner.chains,
    profile: profile
      ? {
          version: profile.version,
          formDate: profile.formDate,
          mayBeOutdated: isStale(profile, today),
          business: {
            company: profile.business.company,
            title: profile.business.title,
            years: profile.business.years,
            services: list(profile.business.services, 8),
            usp: list(profile.business.usp),
            idealCustomers: list(profile.business.idealCustomers),
            topClientTypes: list(profile.business.topClientTypes),
            contactSphereTop3: list(profile.business.contactSphereTop3, 3),
            contactSphere: list(profile.business.contactSphere, 10),
            referral: {
              general: profile.business.referral.general,
              ideal: profile.business.referral.ideal,
              dream: profile.business.referral.dream,
              bad: profile.business.referral.bad,
            },
            referralPhrase: profile.business.referralPhrase,
            keywords: list(profile.business.keywords, 8),
          },
          gains: {
            goals: list(profile.gains.goals),
            accomplishments: list(profile.gains.accomplishments),
            interests: list(profile.gains.interests),
            networks: list(profile.gains.networks),
            skills: list(profile.gains.skills),
          },
          tags: {
            industry: profile.industryTags,
            sphere: profile.sphereTags,
            top3: profile.top3Tags,
            customer: profile.customerTags,
          },
        }
      : null,
  };
}

/** Short version for match lists. */
function partnerBrief(partner: Partner) {
  const profile = partner.profile;
  return {
    name: partner.name,
    industry: partner.industry,
    company: profile?.business.company ?? null,
    services: list(profile?.business.services ?? [], 3),
    idealCustomers: list(profile?.business.idealCustomers ?? [], 3),
    hasConfirmedProfile: Boolean(profile),
  };
}

function pairForAQi(a: Partner, b: Partner, today: Date) {
  const { score, reasons, warnings } = scorePair(a, b, today);
  return { a: a.name, b: b.name, score, reasons: reasons.map((reason) => `${reason.text}（${reason.points > 0 ? '+' : ''}${reason.points}）`), warnings };
}

const SCORE_NOTE =
  '分數只代表「可能值得約一對一」，依據是知識檔的人脈圈、前三名人脈、共同客戶、同一條產業服務鍊、新會員；同行業會扣分。給建議時要說理由，不要只給分數。';

function coverageNote(confirmed: number, total: number) {
  return confirmed === 0
    ? `目前 ${total} 位夥伴都還沒有已確認的知識檔（品牌顧問在一對一工作台確認後才讀得到），所以分數只用了產業服務鍊和新會員兩項。回答時要說明這一點。`
    : `${total} 位夥伴裡有 ${confirmed} 位有已確認的知識檔；沒有的人分數只用了產業服務鍊和新會員兩項。`;
}

const getPartnerProfileTool: AgentTool = {
  name: 'get_partner_profile',
  description:
    '讀一位夥伴已確認的知識檔（來自一對一表格）：公司、職稱、服務、獨特賣點、理想客戶、人脈圈、引薦說法、目標與專長、行業標籤，以及跟他最值得約一對一的幾位夥伴和理由。只在阿麒工作室給在任幹部用。內容不要貼到 LINE 或群組。',
  inputSchema: objectSchema({ member: { type: 'string', description: '夥伴的姓名或別名' } }),
  async run(input, context) {
    requireProfileAccess(context);
    const name = str(input, 'member');
    if (!name) throw new Error('請提供夥伴的姓名。');
    const today = new Date();
    const partners = await loadPartners({ forAQi: true });
    const { partner, candidates } = await findPartner(partners, name);
    if (!partner) {
      return JSON.stringify({ found: false, candidates, note: candidates.length > 0 ? '有幾位名字相近，請幹部確認是哪一位。' : '名冊上找不到這位夥伴。' });
    }
    const matches = partners
      .filter((other) => other.id !== partner.id)
      .map((other) => ({ other, ...pairForAQi(partner, other, today) }))
      .sort((x, y) => y.score - x.score)
      .slice(0, MAX_LIST)
      .map(({ other, score, reasons, warnings }) => ({ partner: partnerBrief(other), score, reasons, warnings }));
    return JSON.stringify({
      found: true,
      partner: partnerForAQi(partner, today),
      note: partner.profile
        ? '知識檔是已確認的版本。mayBeOutdated 為 true 時要提醒表格超過一年。'
        : '這位夥伴還沒有已確認的知識檔，只能用名冊上的行業回答；請品牌顧問在一對一工作台確認。',
      bestMatches: matches,
      scoreNote: SCORE_NOTE,
    });
  },
};

const suggestOneToOneTool: AgentTool = {
  name: 'suggest_one_to_one',
  description:
    '建議誰跟誰約一對一，附配對分數和理由（人脈圈、共同客戶、產業服務鍊、新會員；同行業扣分）。member 給某位夥伴時，列出最適合他的人；給空字串時，列出全分會分數最高的組合。只讀已確認的知識檔。只在阿麒工作室給在任幹部用。',
  inputSchema: objectSchema({
    member: { type: 'string', description: '要幫誰找一對一對象；全分會就給空字串' },
    limit: { type: 'integer', description: '列幾組，1 到 10' },
  }),
  async run(input, context) {
    requireProfileAccess(context);
    const raw = asObject(input);
    const limit = typeof raw.limit === 'number' ? Math.min(10, Math.max(1, Math.round(raw.limit))) : 5;
    const name = str(input, 'member');
    const today = new Date();
    const partners = await loadPartners({ forAQi: true });
    const confirmed = partners.filter((partner) => partner.profile).length;
    const coverage = coverageNote(confirmed, partners.length);

    if (name) {
      const { partner, candidates } = await findPartner(partners, name);
      if (!partner) {
        return JSON.stringify({ found: false, candidates, note: candidates.length > 0 ? '有幾位名字相近，請幹部確認是哪一位。' : '名冊上找不到這位夥伴。' });
      }
      const pairs = partners
        .filter((other) => other.id !== partner.id)
        .map((other) => ({ other, ...pairForAQi(partner, other, today) }))
        .sort((x, y) => y.score - x.score)
        .slice(0, limit)
        .map(({ other, score, reasons, warnings }) => ({ partner: partnerBrief(other), score, reasons, warnings }));
      return JSON.stringify({ found: true, for: partnerBrief(partner), suggestions: pairs, coverage, scoreNote: SCORE_NOTE });
    }

    const pairs = [];
    for (let i = 0; i < partners.length; i += 1) {
      for (let j = i + 1; j < partners.length; j += 1) pairs.push(pairForAQi(partners[i], partners[j], today));
    }
    pairs.sort((x, y) => y.score - x.score);
    return JSON.stringify({ suggestions: pairs.slice(0, limit), coverage, scoreNote: SCORE_NOTE });
  },
};

export const PARTNER_TOOLS: AgentTool[] = [getPartnerProfileTool, suggestOneToOneTool];
