import 'server-only';

import type { LineChat } from '@prisma/client';
import { prisma } from '@/server/db/prisma';

/**
 * 阿麒的技能（skills）：一組工具加上怎麼用的說明，寫在程式裡。阿麒不會自己在群組裡學會新技能；
 * 它在群組裡累積的是記憶（記憶頁）和接龍、座位交代這些紀錄。這份清單讓幹部看到阿麒會什麼、
 * 在哪些群組用過，並逐群組開關。之後要分享給其他 AI，就從這裡匯出（id、說明、工具名稱）。
 *
 * 新增工具時，記得把它放進某個技能；技能頁會列出還沒歸類的工具。
 */

export const SKILL_IDS = [
  'meeting_info',
  'chain',
  'seating',
  'reminders',
  'memory',
  'group_log',
  'weekly_deck',
  'cross_group',
  'partner_knowledge',
  'scorecard',
  'self_service',
  'site_links',
  'my_card',
  'industry_chain',
  'chain_relationships',
] as const;
export type SkillId = (typeof SKILL_IDS)[number];

/** Where a skill can run. */
export type SkillPlace = 'group' | 'direct' | 'studio' | 'website';

export const SKILL_PLACE_LABEL: Record<SkillPlace, string> = {
  group: 'LINE 群組',
  direct: 'LINE 私訊',
  studio: '阿麒工作室',
  website: '網站「我的 AI」',
};

/**
 * How leaders control a skill per group:
 * - `skill`: on/off in LineChat.disabledSkills
 * - `reminders`: the group's existing reminders switch (LineChat.remindersEnabled)
 * - `fixed`: always on where it runs (basic, or never offered in groups)
 */
export type SkillControl = 'skill' | 'reminders' | 'fixed';

export interface AQiSkill {
  id: SkillId;
  name: string;
  summary: string;
  /** When to reach for it, for the exported SKILL.md description. */
  trigger: string;
  /** Tool names, exactly as the model sees them. */
  tools: readonly string[];
  places: readonly SkillPlace[];
  control: SkillControl;
  /** Who can use it, when not everyone in an AI-enabled group. */
  needs?: string;
  /** Work this skill does without an @阿麒. */
  passive?: string;
}

export const A_QI_SKILLS: readonly AQiSkill[] = [
  {
    id: 'meeting_info',
    name: '例會資訊',
    summary: '查現在時間、最近和接下來的例會、過去到未來每一場的代理人，給已公開活動的座位表、投票、抽獎連結。',
    trigger: '有人問今天幾號、下次例會是哪天、誰請代理或誰代理誰、要座位表或投票連結',
    tools: ['get_current_time', 'list_events', 'get_event_links', 'list_proxies'],
    places: ['group', 'direct', 'studio'],
    control: 'fixed',
  },
  {
    id: 'chain',
    name: '人才接龍與來賓',
    summary: '記下有人交代的來賓、列出某天的接龍名單、改期取消或補資料。',
    trigger: '有人貼人才接龍、交代來賓、問某天有哪些來賓，或要改期、取消、補來賓資料',
    tools: ['record_guest', 'list_chain', 'update_guest'],
    places: ['group', 'studio'],
    control: 'skill',
    passive: '群組開啟記錄時，照格式貼的人才接龍會不出聲地收進接龍簿。關掉這項技能也會停止收接龍。',
  },
  {
    id: 'seating',
    name: '座位安排',
    summary: '讀例會資料、做座位表草稿並檢查規則，記下座位交代和長期座位規則（私訊阿麒也能交代）。草稿要幹部採用。',
    trigger: '幹部要排座位、改座位表草稿，或有人交代座位安排、長期座位規則',
    tools: ['get_seating_context', 'get_seat_draft', 'check_seat_draft', 'save_seat_draft', 'record_seating_note'],
    // LINE 私訊只記座位交代和長期規則（record_seating_note），不做草稿。
    places: ['group', 'direct', 'studio'],
    control: 'skill',
  },
  {
    id: 'reminders',
    name: '提醒',
    summary: '建立、列出、修改、完成提醒，時間到私訊負責人。',
    trigger: '有人請你提醒某件事、要看或改提醒、說某件事做完了',
    tools: ['add_reminders', 'list_reminders', 'close_reminders', 'update_reminder'],
    places: ['group', 'direct'],
    control: 'reminders',
    needs: '已綁定姓名的夥伴',
  },
  {
    id: 'memory',
    name: '記住偏好',
    summary: '查看長期記憶，記下有人交代的長期慣例、群組用途、說話方式。',
    trigger: '有人要你記住以後都適用的慣例、群組用途或說話方式',
    tools: ['list_memories', 'propose_memory'],
    places: ['group', 'studio'],
    control: 'skill',
    needs: '群組裡已綁定姓名的夥伴；工作室的幹部',
  },
  {
    id: 'group_log',
    name: '讀群組紀錄',
    summary: '讀一段時間的群組訊息來回答問題。在群組裡只讀這個群組自己的紀錄。',
    trigger: '有人問群組裡之前說過什麼、要整理一段時間的群組討論',
    tools: ['list_group_messages'],
    places: ['group', 'studio'],
    control: 'skill',
  },
  {
    id: 'weekly_deck',
    name: '例會簡報',
    summary: '回答例會簡報要收哪些檔案、誰交、檔名慣例；在資訊組群組裡，有人說可以開始時組裝這週的簡報，回傳進度頁並 @ 檢查人。',
    trigger: '有人問例會簡報要交什麼、誰還沒交、檔名怎麼取；資訊組說可以開始產生簡報了',
    tools: ['get_weekly_deck_guide', 'list_weekly_deck_files', 'start_weekly_deck'],
    places: ['group', 'studio'],
    control: 'skill',
  },
  {
    id: 'cross_group',
    name: '跨群組查詢',
    summary: '列出阿麒加入的群組、跨群組搜尋訊息、查阿麒從群組整理出的事項。只在工作室給幹部用，群組裡永遠不會有。',
    trigger: '幹部要查阿麒加入了哪些群組，或跨群組找某件事',
    tools: ['list_groups', 'search_group_messages', 'list_group_notes'],
    places: ['studio'],
    control: 'fixed',
  },
  {
    id: 'partner_knowledge',
    name: '夥伴知識與一對一配對',
    summary: '讀夥伴已確認的一對一知識檔（事業、收穫、行業標籤，不含私人興趣），算配對分數、建議誰跟誰約一對一。只在工作室給在任幹部用。',
    trigger: '幹部問某位夥伴在做什麼、適合引薦什麼客戶，或要一對一配對建議',
    tools: ['get_partner_profile', 'suggest_one_to_one'],
    places: ['studio'],
    control: 'fixed',
    needs: '在任領導團隊（含品牌成長），和一對一工作台同一道門檻',
  },
  {
    id: 'scorecard',
    name: '燈號',
    summary: '查 PALMS 燈號：工作室的幹部看全分會，LINE 私訊的夥伴只看自己的。群組裡不談任何人的燈號。',
    trigger: '幹部問分會或某位夥伴的燈號、誰掉燈；夥伴私訊問自己的燈號、怎麼升燈',
    tools: ['get_scorecard', 'get_my_scorecard'],
    places: ['studio', 'direct', 'website'],
    control: 'fixed',
    needs: '工作室：幹部；私訊和網站：夥伴本人（只看自己）',
  },
  {
    id: 'self_service',
    name: '會員自助',
    summary: '在網站「我的 AI」查自己接下來的活動和出席登記、自己的座位，請假或找代理時做成確認卡，會員按確認才登記。',
    trigger: '夥伴說要請假、找代理、改回出席，或問自己這週有沒有登記、坐哪裡',
    tools: ['list_my_events', 'get_my_seat', 'propose_attendance'],
    places: ['website'],
    control: 'fixed',
    needs: '已登入網站的夥伴本人',
  },
  {
    id: 'site_links',
    name: '網站頁面連結',
    summary: '給分會網站各頁面的連結：活動頁、接龍、請假、我的燈號、我的提醒、登入綁定；幹部頁只在工作室或對幹部給，群組裡不給。',
    trigger: '有人要某個頁面的連結，或問某件事在網站哪裡看',
    tools: ['get_site_links'],
    places: ['group', 'direct', 'studio', 'website'],
    control: 'fixed',
  },
  {
    id: 'my_card',
    name: '認識你',
    summary: '在私訊和網站「我的 AI」讀這位夥伴自己的會員資料（行業、公司、職位、導師、入會日期），陪他聊。群組裡只把發問者的行業當背景，不談導師、一對一或夥伴之間的關係。',
    trigger: '夥伴問「你認識我嗎」「我是做什麼的」「我的職位是什麼」',
    tools: ['get_my_member_card'],
    places: ['direct', 'website'],
    control: 'fixed',
    needs: '已綁定或已登入的夥伴本人',
  },
  {
    id: 'industry_chain',
    name: '產業鏈與事業名片',
    summary: '查長冠軍產業鏈的分組、子鏈、串連劇本、缺口邀新，依行業找夥伴，讀夥伴的事業名片（服務介紹、理想客戶、想認識的行業）。不談夥伴之間的關係。',
    trigger: '有人問某個行業找誰、分會有沒有做某某的、某位夥伴在做什麼、理想客戶是誰、產業鏈怎麼分',
    tools: ['get_industry_chains', 'get_business_card'],
    places: ['group', 'direct', 'studio', 'website'],
    control: 'fixed',
  },
  {
    id: 'chain_relationships',
    name: '產業鏈關係與案例',
    summary: '查夥伴之間的引薦、客戶重疊、人脈圈、合作案例、建議配對。只在工作室給在任領導團隊，和一對一工作台同一道門檻。',
    trigger: '幹部問某位夥伴和誰有引薦或合作、誰的客戶重疊、建議誰跟誰合作',
    tools: ['get_chain_relationships'],
    places: ['studio'],
    control: 'fixed',
    needs: '在任領導團隊（含品牌成長）',
  },
];

export function isSkillId(value: string): value is SkillId {
  return (SKILL_IDS as readonly string[]).includes(value);
}

export function getSkill(id: SkillId) {
  return A_QI_SKILLS.find((skill) => skill.id === id)!;
}

const SKILL_BY_TOOL = new Map(A_QI_SKILLS.flatMap((skill) => skill.tools.map((tool) => [tool, skill.id] as const)));

export function skillForTool(toolName: string): SkillId | null {
  return SKILL_BY_TOOL.get(toolName) ?? null;
}

/** Tool names no skill lists, so the skills page can show them until someone files them. */
export function toolsWithoutSkill(toolNames: Iterable<string>) {
  return [...new Set(toolNames)].filter((name) => !SKILL_BY_TOOL.has(name)).sort();
}

type SkillSwitches = Pick<LineChat, 'remindersEnabled'> & { disabledSkills?: string[] | null };

/** Whether leaders left this skill on in this group. Fixed skills are always on. */
export function isSkillOn(chat: SkillSwitches, id: SkillId) {
  const skill = getSkill(id);
  if (skill.control === 'fixed') return true;
  if (skill.control === 'reminders') return chat.remindersEnabled !== false;
  return !(chat.disabledSkills ?? []).includes(id);
}

/** Skills a leader turned off in this group (only the ones that can be turned off). */
export function skillsOffIn(chat: SkillSwitches) {
  return A_QI_SKILLS.filter((skill) => skill.control !== 'fixed' && skill.places.includes('group') && !isSkillOn(chat, skill.id));
}

/** Tool names the group's switches remove. */
export function toolsOffIn(chat: SkillSwitches) {
  return new Set(skillsOffIn(chat).flatMap((skill) => skill.tools));
}

/*
 * Usage, for the skills page (read only; nothing here writes).
 *
 * A "use" is one request to 阿麒 (an @阿麒 in LINE, a private message, or a leader's post in 阿麒工作室)
 * that needed a skill.
 * - From TRACKING_START on, AgentRun records the chat and the tools called, so the count is exact.
 * - Before that, nothing recorded the tools. The page then sorts each request by what it left behind
 *   (a draft, a reminder, a memory) and by keywords in the request. Those counts are marked as estimates.
 * Records are what a skill left behind in a chat: guests and chains, seating notes and drafts, reminders,
 * memories. They count the same way before and after tracking started.
 */

/** When AgentRun started recording chatId and toolNames (the skills page went live, PR #2). */
export const TRACKING_START = new Date('2026-12-04T06:09:25Z');

/** A chat id, or `studio` for 阿麒工作室 (runs with no chat). */
export type UsagePlace = string;
export const STUDIO_PLACE = 'studio';
/** 我的 AI on the website (job member_reply), all members together. */
export const WEBSITE_PLACE = 'website';

export interface SkillUsage {
  calls: number;
  /** Of `calls`, how many were sorted by keywords or evidence (before TRACKING_START). */
  estimated: number;
  records: number;
  lastUsedAt: Date | null;
}

export interface PlaceRequests {
  /** Requests to 阿麒 in this place. */
  total: number;
  /** Requests that used no skill (small talk, questions out of scope, or unclear). */
  noSkill: number;
  /** Of `total`, how many happened before TRACKING_START. */
  estimated: number;
}

/** Keywords for sorting requests from before tracking started. A request can match several skills. */
const REQUEST_KEYWORDS: Array<[SkillId, RegExp]> = [
  ['reminders', /提醒/],
  ['chain', /接龍|來賓|賓\s*\d|執事|邀約/],
  ['seating', /座位|排在|坐在|改坐|換位|換座|旁邊|排座/],
  ['memory', /記住|記得|以後都|以後每/],
  ['meeting_info', /連結|投票|抽獎|幾號|哪天|下週|下周|這週|這周|明天|今天|例會|代理/],
  ['weekly_deck', /簡報|交件|檔案|缺件/],
  ['group_log', /之前|剛剛|剛才|討論|整理|摘要|說了什麼|聊了/],
];

export function skillsInRequest(text: string): SkillId[] {
  return REQUEST_KEYWORDS.filter(([, pattern]) => pattern.test(text)).map(([id]) => id);
}

const REQUEST_JOBS = ['line_reply', 'studio_reply', 'member_reply'];
const MAX_ROWS = 5000;

function later(a: Date | null, b: Date | null) {
  if (!a) return b;
  if (!b) return a;
  return a > b ? a : b;
}

function placeOfThread(threadKey: string): UsagePlace {
  return threadKey.startsWith('line:') ? threadKey.slice(5) : STUDIO_PLACE;
}

function range(since: Date | null, until: Date | null) {
  return { ...(since ? { gte: since } : {}), ...(until ? { lt: until } : {}) };
}

/** usage[skillId][place] and requests[place] for requests and records in [since, until). */
export async function loadSkillUsage(options: { since?: Date | null; until?: Date | null } = {}) {
  const since = options.since ?? null;
  const until = options.until ?? null;
  const when = range(since, until);
  // Exact part: runs from TRACKING_START on.
  const trackedSince = !since || since < TRACKING_START ? TRACKING_START : since;
  const trackedWhen = range(trackedSince, until);
  // Estimated part: requests before TRACKING_START.
  const untracked = !since || since < TRACKING_START;
  const untrackedWhen = range(since, until && until < TRACKING_START ? until : TRACKING_START);

  const [runs, oldRequests, notes, reminders, drafts, memories] = await Promise.all([
    !until || until > trackedSince
      ? prisma.agentRun.findMany({
          where: { job: { in: REQUEST_JOBS }, startedAt: trackedWhen },
          orderBy: { startedAt: 'desc' },
          take: MAX_ROWS,
          select: { job: true, chatId: true, toolNames: true, startedAt: true },
        })
      : Promise.resolve([]),
    untracked
      ? prisma.agentPost.findMany({
          where: {
            createdAt: untrackedWhen,
            OR: [
              { authorRole: 'member', threadKey: { startsWith: 'line:' } },
              { authorRole: 'leader', NOT: { threadKey: { startsWith: 'line:' } } },
            ],
          },
          take: MAX_ROWS,
          select: { id: true, threadKey: true, body: true, createdAt: true },
        })
      : Promise.resolve([]),
    prisma.agentNote.findMany({
      where: { chatId: { not: null }, kind: { in: ['guest', 'talent_chain', 'seating_note'] }, createdAt: when },
      take: MAX_ROWS,
      select: { chatId: true, kind: true, createdAt: true },
    }),
    prisma.reminder.findMany({
      where: { origin: 'line_mention', createdAt: when },
      take: MAX_ROWS,
      select: { chatId: true, createdAt: true, sourcePostId: true },
    }),
    prisma.agentPost.findMany({
      where: { authorRole: 'a_qi', draftId: { not: null }, createdAt: when },
      take: MAX_ROWS,
      select: { threadKey: true, replyToId: true, createdAt: true },
    }),
    prisma.agentMemory.findMany({
      where: { createdAt: when, sourcePostIds: { isEmpty: false } },
      take: MAX_ROWS,
      select: { scope: true, sourcePostIds: true, createdAt: true },
    }),
  ]);

  const usage = new Map<SkillId, Map<UsagePlace, SkillUsage>>();
  const requests = new Map<UsagePlace, PlaceRequests>();
  const entry = (skill: SkillId, place: UsagePlace) => {
    let byPlace = usage.get(skill);
    if (!byPlace) usage.set(skill, (byPlace = new Map()));
    let row = byPlace.get(place);
    if (!row) byPlace.set(place, (row = { calls: 0, estimated: 0, records: 0, lastUsedAt: null }));
    return row;
  };
  const request = (place: UsagePlace) => {
    let row = requests.get(place);
    if (!row) requests.set(place, (row = { total: 0, noSkill: 0, estimated: 0 }));
    return row;
  };
  const count = (place: UsagePlace, skills: Set<SkillId>, at: Date, estimated: boolean) => {
    const totals = request(place);
    totals.total += 1;
    if (estimated) totals.estimated += 1;
    if (skills.size === 0) totals.noSkill += 1;
    for (const skill of skills) {
      const row = entry(skill, place);
      row.calls += 1;
      if (estimated) row.estimated += 1;
      row.lastUsedAt = later(row.lastUsedAt, at);
    }
  };

  // Memories point at the request that made them; resolve those posts to a place.
  const memoryPostIds = [...new Set(memories.flatMap((memory) => memory.sourcePostIds ?? []))];
  const memoryPosts = memoryPostIds.length
    ? await prisma.agentPost.findMany({ where: { id: { in: memoryPostIds } }, select: { id: true, threadKey: true } })
    : [];
  const threadOfPost = new Map(memoryPosts.map((post) => [post.id, post.threadKey]));
  const memorySkill = (scope: string): SkillId => (scope === 'seating' ? 'seating' : 'memory');

  // Evidence for old requests: what each one left behind.
  const evidence = new Map<string, Set<SkillId>>();
  const addEvidence = (postId: string | null | undefined, skill: SkillId) => {
    if (!postId) return;
    let set = evidence.get(postId);
    if (!set) evidence.set(postId, (set = new Set()));
    set.add(skill);
  };
  for (const draft of drafts) addEvidence(draft.replyToId, 'seating');
  for (const reminder of reminders) addEvidence(reminder.sourcePostId, 'reminders');
  for (const memory of memories) for (const id of memory.sourcePostIds ?? []) addEvidence(id, memorySkill(memory.scope));

  const seenTools = new Set<string>();
  for (const run of runs) {
    const skills = new Set<SkillId>();
    for (const tool of run.toolNames ?? []) {
      seenTools.add(tool);
      const skill = skillForTool(tool);
      if (skill) skills.add(skill);
    }
    // get_current_time alone is the clock, not a request for meeting info.
    if (skills.size === 1 && skills.has('meeting_info') && (run.toolNames ?? []).every((tool) => tool === 'get_current_time')) skills.clear();
    count(run.job === 'member_reply' ? WEBSITE_PLACE : (run.chatId ?? STUDIO_PLACE), skills, run.startedAt, false);
  }
  for (const post of oldRequests) {
    const skills = new Set<SkillId>([...skillsInRequest(post.body ?? ''), ...(evidence.get(post.id) ?? [])]);
    count(placeOfThread(post.threadKey), skills, post.createdAt, true);
  }

  const record = (skill: SkillId, place: UsagePlace, at: Date) => {
    const row = entry(skill, place);
    row.records += 1;
    row.lastUsedAt = later(row.lastUsedAt, at);
  };
  const NOTE_SKILL: Record<string, SkillId> = { guest: 'chain', talent_chain: 'chain', seating_note: 'seating' };
  for (const note of notes) if (note.chatId) record(NOTE_SKILL[note.kind], note.chatId, note.createdAt);
  for (const reminder of reminders) record('reminders', reminder.chatId, reminder.createdAt);
  for (const draft of drafts) record('seating', placeOfThread(draft.threadKey), draft.createdAt);
  for (const memory of memories) {
    const thread = (memory.sourcePostIds ?? []).map((id) => threadOfPost.get(id)).find(Boolean);
    if (thread) record(memorySkill(memory.scope), placeOfThread(thread), memory.createdAt);
  }

  return { usage, requests, seenTools };
}

/*
 * Two-week review periods (the owner reviews usage every two weeks). Fixed windows in Taiwan time from the
 * day 阿麒 joined the chapter's groups, so a period means the same days every time it is looked at.
 */

const REVIEW_ANCHOR = '2026-12-02';
const REVIEW_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface ReviewPeriod {
  /** First day, YYYY-MM-DD (Taiwan). */
  key: string;
  label: string;
  since: Date;
  until: Date;
}

function taipeiMidnight(dateKey: string) {
  return new Date(`${dateKey}T00:00:00+08:00`);
}

function shortDate(date: Date) {
  const key = new Date(date.getTime() + 8 * 60 * 60 * 1000).toISOString().slice(5, 10);
  return `${Number(key.slice(0, 2))}/${Number(key.slice(3))}`;
}

/** Every period from the anchor up to the one containing `now`, newest first. */
export function reviewPeriods(now = new Date()): ReviewPeriod[] {
  const start = taipeiMidnight(REVIEW_ANCHOR);
  const periods: ReviewPeriod[] = [];
  for (let since = start; since <= now; since = new Date(since.getTime() + REVIEW_DAYS * DAY_MS)) {
    const until = new Date(since.getTime() + REVIEW_DAYS * DAY_MS);
    const key = new Date(since.getTime() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
    periods.push({ key, since, until, label: `${shortDate(since)}–${shortDate(new Date(until.getTime() - DAY_MS))}` });
  }
  return periods.reverse();
}
