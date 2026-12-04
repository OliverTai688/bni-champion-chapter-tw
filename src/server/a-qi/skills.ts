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

export const SKILL_IDS = ['meeting_info', 'chain', 'seating', 'reminders', 'memory', 'group_log', 'weekly_deck', 'cross_group'] as const;
export type SkillId = (typeof SKILL_IDS)[number];

/** Where a skill can run. */
export type SkillPlace = 'group' | 'direct' | 'studio';

export const SKILL_PLACE_LABEL: Record<SkillPlace, string> = {
  group: 'LINE 群組',
  direct: 'LINE 私訊',
  studio: '阿麒工作室',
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
    summary: '查現在時間、最近和接下來的例會，給已公開活動的座位表、投票、抽獎連結。',
    trigger: '有人問今天幾號、下次例會是哪天、要座位表或投票連結',
    tools: ['get_current_time', 'list_events', 'get_event_links'],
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
    summary: '讀例會資料、做座位表草稿並檢查規則，記下座位交代和長期座位規則。草稿要幹部採用。',
    trigger: '幹部要排座位、改座位表草稿，或有人交代座位安排、長期座位規則',
    tools: ['get_seating_context', 'get_seat_draft', 'check_seat_draft', 'save_seat_draft', 'record_seating_note'],
    places: ['group', 'studio'],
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
    name: '例會簡報指南',
    summary: '回答例會簡報要收哪些檔案、誰交、檔名慣例。',
    trigger: '有人問例會簡報要交什麼、誰還沒交、檔名怎麼取',
    tools: ['get_weekly_deck_guide'],
    places: ['group', 'studio'],
    control: 'skill',
  },
  {
    id: 'cross_group',
    name: '跨群組查詢',
    summary: '列出阿麒加入的群組、跨群組搜尋訊息。只在工作室給幹部用，群組裡永遠不會有。',
    trigger: '幹部要查阿麒加入了哪些群組，或跨群組找某件事',
    tools: ['list_groups', 'search_group_messages'],
    places: ['studio'],
    control: 'fixed',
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
 * Usage. Calls come from AgentRun.toolNames (recorded from 2026-12-04). Records are what a skill left behind
 * in a chat (guests, chains and seating notes in AgentNote, reminders asked for in LINE), so groups that used
 * a skill before tracking started still show up.
 */

/** A chat id, or `studio` for 阿麒工作室 (runs with no chat). */
export type UsagePlace = string;
export const STUDIO_PLACE = 'studio';

export interface SkillUsage {
  calls: number;
  records: number;
  lastUsedAt: Date | null;
}

const RECENT_RUNS = 5000;

function later(a: Date | null, b: Date | null) {
  if (!a) return b;
  if (!b) return a;
  return a > b ? a : b;
}

/** usage[skillId][place] */
export async function loadSkillUsage() {
  const [runs, notes, reminders] = await Promise.all([
    prisma.agentRun.findMany({
      where: { toolNames: { isEmpty: false } },
      orderBy: { startedAt: 'desc' },
      take: RECENT_RUNS,
      select: { chatId: true, toolNames: true, startedAt: true },
    }),
    prisma.agentNote.groupBy({
      by: ['chatId', 'kind'],
      where: { chatId: { not: null } },
      _count: { _all: true },
      _max: { createdAt: true },
    }),
    prisma.reminder.groupBy({
      by: ['chatId'],
      where: { origin: 'line_mention' },
      _count: { _all: true },
      _max: { createdAt: true },
    }),
  ]);

  const usage = new Map<SkillId, Map<UsagePlace, SkillUsage>>();
  const entry = (skill: SkillId, place: UsagePlace) => {
    let byPlace = usage.get(skill);
    if (!byPlace) usage.set(skill, (byPlace = new Map()));
    let row = byPlace.get(place);
    if (!row) byPlace.set(place, (row = { calls: 0, records: 0, lastUsedAt: null }));
    return row;
  };

  const seenTools = new Set<string>();
  for (const run of runs) {
    const skills = new Set<SkillId>();
    for (const tool of run.toolNames ?? []) {
      seenTools.add(tool);
      const skill = skillForTool(tool);
      if (skill) skills.add(skill);
    }
    for (const skill of skills) {
      const row = entry(skill, run.chatId ?? STUDIO_PLACE);
      row.calls += 1;
      row.lastUsedAt = later(row.lastUsedAt, run.startedAt);
    }
  }

  const NOTE_SKILL: Record<string, SkillId> = { guest: 'chain', talent_chain: 'chain', seating_note: 'seating' };
  for (const note of notes) {
    const skill = NOTE_SKILL[note.kind];
    if (!skill || !note.chatId) continue;
    const row = entry(skill, note.chatId);
    row.records += note._count._all;
    row.lastUsedAt = later(row.lastUsedAt, note._max.createdAt);
  }
  for (const reminder of reminders) {
    const row = entry('reminders', reminder.chatId);
    row.records += reminder._count._all;
    row.lastUsedAt = later(row.lastUsedAt, reminder._max.createdAt);
  }

  return { usage, seenTools };
}
