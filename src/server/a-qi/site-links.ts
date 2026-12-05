import 'server-only';

import { prisma } from '@/server/db/prisma';
import { liffLink } from '@/server/reminders/flex';
import { objectSchema, type AgentTool, type AgentToolContext } from '@/server/agent/tools';

/**
 * 網站頁面連結 (owner, 2026-12-05): someone in a group asked for the 燈號 link and 阿麒 had none.
 * One list of the site's pages, so 阿麒 can hand out the right link anywhere. Pages check access
 * themselves; this list only decides which links are worth offering where:
 * - public and member pages everywhere (a member page shows only the signed-in member's own data);
 * - leader pages only in 阿麒工作室, or to a leader in a private chat or 我的 AI, never in a group.
 * In LINE the links open through LIFF, which signs the member in with LINE.
 */

type Audience = 'public' | 'member' | 'leader';

interface SitePage {
  name: string;
  path: string;
  audience: Audience;
  /** What it is for and who sees what. */
  about: string;
  keywords: string[];
}

export const SITE_PAGES: SitePage[] = [
  { name: '今天的活動頁', path: '/today', audience: 'public', about: '今天（或下一場已公開）例會的座位表、簽到、長冠軍之星投票、抽獎。', keywords: ['座位', '座位表', '簽到', '投票', '抽獎', '活動頁', '今天'] },
  { name: '人才接龍', path: '/chain', audience: 'public', about: '各場例會的來賓接龍，依日期整理。', keywords: ['接龍', '人才接龍', '來賓'] },
  { name: '請假、找代理', path: '/leave', audience: 'public', about: '登記某場例會請假或找代理人；登入後只能幫自己登記。', keywords: ['請假', '代理', '代理人'] },
  { name: '登入、綁定 LINE', path: '/login?next=/me', audience: 'public', about: '用 LINE 登入並選自己的名字，綁定後才收得到提醒、能簽到。', keywords: ['登入', '綁定', '綁定姓名'] },
  { name: '我的會員首頁', path: '/me', audience: 'member', about: '自己的座位和簽到。', keywords: ['我的座位', '會員區', '我的'] },
  { name: '我的燈號', path: '/me/scorecard', audience: 'member', about: '自己的燈號、各項分數、怎麼升燈。只看得到自己的。', keywords: ['燈號', '綠燈', '黃燈', '紅燈', 'PALMS', '分數', '升燈'] },
  { name: '我的活動與請假', path: '/me/events', audience: 'member', about: '接下來的活動、自己的出席登記，也可以請假或找代理。', keywords: ['活動', '出席', '請假'] },
  { name: '我的提醒', path: '/me/reminders', audience: 'member', about: '自己建立或負責的提醒。', keywords: ['提醒', '我的提醒'] },
  { name: '產業鏈與夥伴名片', path: '/me/chains', audience: 'member', about: '分會的產業服務鍊、每位夥伴的事業名片、串連劇本、缺口邀新。', keywords: ['產業鏈', '服務鍊', '名片', '夥伴', '行業', '缺口', '劇本'] },
  { name: '我的 AI', path: '/me/ai', audience: 'member', about: '在網站上問阿麒自己的事：請假、找代理、座位、燈號。', keywords: ['AI', '阿麒'] },
  { name: '我的會員資料', path: '/me/profile', audience: 'member', about: '自己的會員資料。', keywords: ['會員資料', '個人資料'] },
  { name: '我的一對一', path: '/me/one-to-ones', audience: 'member', about: '自己的一對一。', keywords: ['一對一'] },
  { name: '領導團隊中控', path: '/console', audience: 'leader', about: '幹部的中控首頁。', keywords: ['中控', '後台', '幹部'] },
  { name: '燈號總覽', path: '/console/scorecard', audience: 'leader', about: '全分會的燈號、逐期變化。', keywords: ['燈號', '燈號總覽', '綠燈', '紅燈', 'PALMS'] },
  { name: '匯入 PALMS', path: '/console/scorecard/import', audience: 'leader', about: '上傳從 BNI Connect 匯出的 PALMS 摘要報告，更新燈號。', keywords: ['PALMS', '匯入', '更新燈號'] },
  { name: '計分規則', path: '/console/scorecard/rules', audience: 'leader', about: '燈號的計分規則。', keywords: ['計分', '規則'] },
  { name: '人脈與產業鏈', path: '/console/network', audience: 'leader', about: '產業鏈總覽、會員名片、串連劇本、缺口邀新；在任領導團隊另外看得到關係網、連結矩陣、群集與小隊、合作案例，也能匯入新版儀表板。', keywords: ['產業鏈', '人脈', '關係', '案例', '儀表板'] },
  { name: '活動管理', path: '/console/events', audience: 'leader', about: '各場例會的出席、座位表、投票、匯出。', keywords: ['活動', '例會', '座位表', '出席'] },
  { name: '會員管理', path: '/console/members', audience: 'leader', about: '名冊、職位與任期。', keywords: ['會員', '名冊'] },
  { name: '一對一工作台', path: '/console/one-to-ones', audience: 'leader', about: '夥伴知識檔和一對一配對；只開放在任領導團隊（含品牌成長）。', keywords: ['一對一', '配對', '知識檔'] },
  { name: '提醒管理', path: '/console/reminders', audience: 'leader', about: '各群組的提醒。', keywords: ['提醒'] },
  { name: '阿麒工作室', path: '/console/a-qi', audience: 'leader', about: '和阿麒的交流區、例會準備、群組、記憶、技能。', keywords: ['阿麒', '工作室', '交流區'] },
  { name: '禮物', path: '/console/gifts', audience: 'leader', about: '禮物清單和抽獎得主。', keywords: ['禮物', '抽獎'] },
  { name: '場地', path: '/console/venues', audience: 'leader', about: '場地和平面圖。', keywords: ['場地'] },
];

/** Which pages this conversation may be offered. Groups never get leader pages. */
async function allowed(context: AgentToolContext): Promise<Set<Audience>> {
  if (context.chatId) {
    const chat = await prisma.lineChat.findUnique({ where: { id: context.chatId }, select: { kind: true } });
    if (chat && chat.kind !== 'user') return new Set(['public', 'member']);
    return new Set(context.memberIsLeader ? ['public', 'member', 'leader'] : ['public', 'member']);
  }
  // 我的 AI: a member; 阿麒工作室: a leader with no member context.
  if (context.memberId) return new Set(context.memberIsLeader ? ['public', 'member', 'leader'] : ['public', 'member']);
  return new Set(['public', 'member', 'leader']);
}

function link(context: AgentToolContext, path: string) {
  // In LINE (origin set) pages open through LIFF, which signs the member in; on the website, plain links.
  if (context.origin) return liffLink(context.origin, path);
  return context.siteOrigin ? `${context.siteOrigin}${path}` : path;
}

export const siteLinksTool: AgentTool = {
  name: 'get_site_links',
  description:
    '取得分會網站的頁面連結：今天的活動頁、人才接龍、請假、我的燈號、我的活動、我的提醒、我的 AI、登入綁定，以及（只有在工作室或對幹部）燈號總覽、匯入 PALMS 等幹部頁。有人要某個頁面的連結、問「在哪裡看」時用，用 topic 篩選（例如「燈號」「請假」），給空字串列全部。會員頁登入後只看得到自己的資料，可以放心給。',
  inputSchema: objectSchema({ topic: { type: 'string', description: '要找的頁面或主題，例如「燈號」「請假」「接龍」；全部就給空字串' } }),
  async run(input, context) {
    const raw = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
    const topic = typeof raw.topic === 'string' ? raw.topic.trim().slice(0, 20) : '';
    const audiences = await allowed(context);
    const pages = SITE_PAGES.filter((page) => audiences.has(page.audience));
    const matched = topic
      ? pages.filter((page) => page.name.includes(topic) || page.keywords.some((word) => word.includes(topic) || topic.includes(word)))
      : pages;
    const list = (matched.length > 0 ? matched : pages).map((page) => ({
      name: page.name,
      url: link(context, page.path),
      who: page.audience === 'public' ? '大家' : page.audience === 'member' ? '會員登入後看自己的' : '幹部',
      about: page.about,
    }));
    return JSON.stringify({
      pages: list,
      note: matched.length === 0 && topic ? `沒有和「${topic}」直接相關的頁面，以下是全部頁面。` : '給連結時寫出頁面名稱和網址；會員頁要登入（LINE 登入），登入後只看得到自己的資料。',
    });
  },
};
