import 'server-only';

import { stripMarkdown } from '@/lib/plain-text';
import { taipeiDateKey } from '@/lib/tbx/labels';
import { prisma } from '@/server/db/prisma';
import { SEAT_DRAFT } from '@/server/a-qi/drafts';
import { memoryPromptText } from '@/server/a-qi/memory';
import { MEETING_PREP_TOOLS } from '@/server/a-qi/studio-tools';
import { STUDIO_TIMEOUT_MS, eventThreadKey, postAsAQi } from '@/server/a-qi/studio';
import { AI_NOT_CONFIGURED_TEXT, type AgentTrigger } from '@/server/agent/config';
import { dynamicContext, studioSystemPrompt } from '@/server/agent/prompts';
import { runAgent } from '@/server/agent/run-agent';
import type { AgentToolContext } from '@/server/agent/tools';
import { getEventByKey } from '@/server/tbx/events';

/**
 * 例會準備 (ARC-009 §5.2): 阿麒 drafts the seat map for one weekly meeting and reports in that
 * meeting's thread. Started by a leader (「現在排」) or by the daily cron the evening before.
 */

function meetingPrepRequest(eventKey: string) {
  return [
    `請為 ${eventKey} 的例會排一份座位表草稿。`,
    '步驟：用 get_seating_context 讀資料 → 依排座位規則排 → 用 check_seat_draft 檢查並修正 → 用 save_seat_draft 存成草稿。',
    '存好之後回報：這版的重點（來賓和執事、攝影、代理、和上週不同的地方）、檢查有沒有通過、需要幹部決定的事。',
  ].join('\n');
}

export type MeetingPrepResult =
  | { status: 'ok'; draftId: string; postId: string }
  | { status: 'no_draft' | 'failed' | 'not_configured' | 'skipped_budget'; message: string };

export async function runMeetingPrep(input: { eventKey: string; trigger: AgentTrigger; leaderName?: string | null }): Promise<MeetingPrepResult> {
  const event = await getEventByKey(input.eventKey);
  if (!event || !/^\d{4}-\d{2}-\d{2}$/.test(event.weekId)) return { status: 'failed', message: '找不到這場例會。' };

  const threadKey = eventThreadKey(event.weekId);
  const context: AgentToolContext = { leaderName: input.leaderName ?? null, eventKey: event.weekId, savedDraftIds: [] };
  const result = await runAgent({
    job: 'meeting_prep',
    trigger: input.trigger,
    stableSystem: studioSystemPrompt(),
    dynamicSystem: dynamicContext([
      `今天是 ${taipeiDateKey()}（台灣時間）。`,
      `這是 ${event.weekId}（${event.title}）例會的準備工作，eventKey 是 ${event.weekId}。`,
      input.leaderName ? `${input.leaderName} 按了「現在排」。` : '這是例會前一天的自動準備。',
      await memoryPromptText(),
    ]),
    prompt: meetingPrepRequest(event.weekId),
    tools: MEETING_PREP_TOOLS,
    context,
    maxRounds: 10,
    maxTokens: 16_000,
    effort: 'medium',
    timeoutMs: STUDIO_TIMEOUT_MS,
  });

  if (result.status === 'not_configured') return { status: 'not_configured', message: AI_NOT_CONFIGURED_TEXT };
  if (result.status === 'skipped_budget') return { status: 'skipped_budget', message: result.message };

  const draftId = context.savedDraftIds?.at(-1) ?? null;
  if (result.status === 'failed') {
    await postAsAQi(threadKey, 'error', `座位表草稿沒有做完：${result.error}`, { draftId, runId: result.runId });
    return { status: 'failed', message: result.error };
  }
  const body = stripMarkdown(result.text) || '座位表草稿做好了。';
  if (!draftId) {
    await postAsAQi(threadKey, 'report', body, { runId: result.runId });
    return { status: 'no_draft', message: '阿麒這次沒有存草稿，請看例會對話串裡的說明。' };
  }
  const post = await postAsAQi(threadKey, 'report', body, { draftId, runId: result.runId });
  return { status: 'ok', draftId, postId: post.id };
}

/** The weekly meeting tomorrow (Taipei), if there is one. */
export async function tomorrowsMeeting() {
  const today = taipeiDateKey();
  const date = new Date(`${today}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  const tomorrow = date.toISOString().slice(0, 10);
  return prisma.meetingSession.findUnique({ where: { weekId: tomorrow }, select: { id: true, weekId: true, title: true } });
}

/** Weekly meetings from a week ago on, with their official seat map version and latest draft. */
export async function listPrepMeetings(take = 8) {
  const date = new Date(`${taipeiDateKey()}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 7);
  const from = date.toISOString().slice(0, 10);
  const sessions = (
    await prisma.meetingSession.findMany({
      where: { weekId: { gte: from }, status: { not: 'archived' } },
      orderBy: { weekId: 'asc' },
      take: take * 2,
      select: { id: true, weekId: true, title: true },
    })
  )
    .filter((session) => /^\d{4}-\d{2}-\d{2}$/.test(session.weekId))
    .slice(0, take);
  const ids = sessions.map((session) => session.id);
  const [maps, drafts] = await Promise.all([
    prisma.seatMap.findMany({ where: { sessionId: { in: ids } }, select: { sessionId: true, version: true } }),
    prisma.agentDraft.findMany({
      where: { sessionId: { in: ids }, kind: SEAT_DRAFT },
      orderBy: { version: 'desc' },
      select: { id: true, sessionId: true, version: true, status: true, createdAt: true },
    }),
  ]);
  return sessions.map((session) => ({
    ...session,
    seatMapVersion: maps.filter((map) => map.sessionId === session.id).reduce<number | null>((max, map) => Math.max(max ?? 0, map.version), null),
    latestDraft: drafts.find((draft) => draft.sessionId === session.id) ?? null,
  }));
}
