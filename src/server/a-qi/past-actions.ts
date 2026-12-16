import 'server-only';

import type { AgentPost } from '@prisma/client';
import { prisma } from '@/server/db/prisma';

/**
 * What 阿麒 really did in earlier answers (2026-12-04). A thread keeps only the text of each answer, so a
 * later answer could not tell that "12/18 早上 9:30 會私訊你" came with a reminder it had created, and took
 * it back. Each earlier answer now starts with the tools its run used (AgentRun.toolNames), and 阿麒 is
 * told to look things up before saying any earlier work did or did not happen.
 */

const TOOL_LABELS: Record<string, string> = {
  add_reminders: '建立提醒',
  close_reminders: '刪除或完成提醒',
  update_reminder: '修改提醒',
  list_reminders: '查提醒',
  record_guest: '記接龍來賓',
  update_guest: '改接龍來賓',
  list_chain: '查接龍',
  record_seating_note: '記座位交代',
  propose_memory: '記長期記憶',
  list_memories: '查記憶',
  save_seat_draft: '存座位草稿',
  get_seating_context: '查座位資料',
  get_partner_profile: '讀夥伴知識檔',
  suggest_one_to_one: '一對一配對',
  get_scorecard: '查分會燈號',
  get_my_scorecard: '查自己的燈號',
  list_group_notes: '查群組整理出的事項',
  get_site_links: '查網站頁面連結',
  get_my_member_card: '讀自己的會員資料',
  get_industry_chains: '查產業鏈',
  get_business_card: '讀夥伴事業名片',
  get_chain_relationships: '查產業鏈關係',
  list_my_events: '查自己的活動登記',
  get_my_seat: '查自己的座位',
  propose_attendance: '做請假或代理的確認卡',
};

const RECORD = /〔系統紀錄[^〕]*〕\s*/g;

export const VERIFY_PAST_WORK = [
  '對話紀錄裡你以前的回覆，開頭若有〔系統紀錄：…〕，是伺服器記下你那次實際用過的工具；它只給你看、不會發出去，你的回覆不要寫這種標記。',
  '有人問、或你想確認以前的事有沒有做好（提醒、接龍來賓、座位交代、記憶、座位草稿），先用查詢工具查現在的資料再回答：提醒用 list_reminders，接龍用 list_chain，座位交代和草稿用 get_seating_context，記憶用 list_memories。照查到的說，也可以告訴對方在哪個頁面看得到。',
  '沒查過，不要說已經做好，也不要說沒做好、沒建立或更正之前的說法。',
  '對話紀錄每則都標了寫的日期和時間（發文在【】裡，你的回覆在〔系統紀錄〕裡）。比今天早的對話說的狀態（座位表排好沒、接龍有幾位、後台修好沒、代理是誰）可能已經變了：要回答現況就用工具查，查到的和舊對話不一樣時照查到的說，不要沿用舊說法；幾天前的回覆也不是「上一則」，不要為它道歉或接著它說。',
].join('');

/** Earlier 阿麒 answers, each starting with the tools its run used. Runs without a record are left as they are. */
export async function withActionRecords(posts: AgentPost[]): Promise<AgentPost[]> {
  const runIds = [...new Set(posts.filter((post) => post.authorRole === 'a_qi' && post.runId).map((post) => post.runId as string))];
  if (runIds.length === 0) return posts;
  const runs = await prisma.agentRun.findMany({ where: { id: { in: runIds } }, select: { id: true, toolNames: true } });
  const toolsByRun = new Map(runs.map((run) => [run.id, [...new Set(run.toolNames)]]));
  return posts.map((post) => {
    const tools = post.authorRole === 'a_qi' && post.runId ? toolsByRun.get(post.runId) : undefined;
    if (!tools || tools.length === 0) return post;
    const used = tools.map((name) => (TOOL_LABELS[name] ? `${name}（${TOOL_LABELS[name]}）` : name)).join('、');
    // At the start, so cutting a long answer to the history limit keeps it.
    return { ...post, body: `〔系統紀錄：這則回覆實際用了 ${used}〕\n${post.body}` };
  });
}

/** In case the model copies the marker into an answer: never send it to LINE or save it. */
export function withoutActionRecords(text: string) {
  return text.replace(RECORD, '').trim();
}
