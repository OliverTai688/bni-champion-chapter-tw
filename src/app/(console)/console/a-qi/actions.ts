'use server';

import { revalidatePath } from 'next/cache';
import { A_QI_BASE_PROMPT } from '@/server/agent/prompts';
import { runAgent } from '@/server/agent/run-agent';
import { currentTimeTool } from '@/server/agent/tools';
import { prisma } from '@/server/db/prisma';
import { adoptSeatDraft, discardSeatDraft, recordDraftSetup } from '@/server/a-qi/drafts';
import { runMeetingPrep } from '@/server/a-qi/meeting-prep';
import { setUpAdoptedMeeting } from '@/server/a-qi/meeting-setup';
import { MAX_MEMORY_LENGTH, adoptPendingRule, isMemoryScope, rejectPendingRule, restoreReplacedRule } from '@/server/a-qi/memory';
import { MAIN_THREAD, MAX_POST_LENGTH, isThreadKey, replyToLeaderPost } from '@/server/a-qi/studio';
import { fail, isObjectId, ok, text, type ActionState } from '@/server/tbx/action';
import { logOperation } from '@/server/tbx/log';
import { requireLeader } from '@/server/tbx/viewer';

/** One short model call with one tool, so a leader can confirm the key, the model and the tool loop work. */
export async function checkAgentAction(): Promise<ActionState> {
  try {
    const viewer = await requireLeader();
    const result = await runAgent({
      job: 'check',
      trigger: 'leader',
      stableSystem: A_QI_BASE_PROMPT,
      prompt: '這是連線測試。請先用工具查現在的台灣時間，再用一句話打招呼，並說出現在的日期和時間。',
      tools: [currentTimeTool],
      context: { leaderName: viewer.leaderName },
      maxTokens: 1000,
      effort: 'low',
      timeoutMs: 60_000,
    });
    revalidatePath('/console/a-qi');
    if (result.status === 'not_configured') return fail(new Error(result.text));
    if (result.status === 'failed') return fail(new Error(result.error));
    if (result.status === 'skipped_budget') return fail(new Error(result.message));
    return ok(`阿麒（${result.model}）：${result.text}`);
  } catch (error) {
    return fail(error);
  }
}

/**
 * A leader posts in 交流區. The post is saved first, then 阿麒 answers within the same request
 * (ARC-009 §5.3 said after(); see studio.ts for why it waits). Other leaders see both on refresh.
 */
export async function postToThreadAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const viewer = await requireLeader();
    const threadKey = text(formData, 'threadKey') || MAIN_THREAD;
    const body = text(formData, 'body');
    if (!isThreadKey(threadKey)) throw new Error('找不到這個對話串。');
    if (!body) throw new Error('請輸入內容。');
    if (body.length > MAX_POST_LENGTH) throw new Error(`請在 ${MAX_POST_LENGTH} 字以內。`);

    const author = viewer.leaderName || '幹部';
    const post = await prisma.agentPost.create({
      data: { threadKey, author, authorRole: 'leader', kind: 'instruction', body, replyToId: null, draftId: null, noteIds: [], runId: null },
    });
    revalidatePath('/console/a-qi', 'layout');
    await replyToLeaderPost(post.id, author);
    revalidatePath('/console/a-qi', 'layout');
    revalidatePath('/console/a-qi/memory');
    return ok('');
  } catch (error) {
    return fail(error);
  }
}

/** Adds or edits one memory. Leaders can always overrule what 阿麒 wrote down. */
export async function saveMemoryAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const viewer = await requireLeader();
    const id = text(formData, 'id');
    const scope = text(formData, 'scope');
    const value = text(formData, 'text');
    if (!isMemoryScope(scope)) throw new Error('請選擇類別。');
    if (!value) throw new Error('請輸入內容。');
    if (value.length > MAX_MEMORY_LENGTH) throw new Error(`請在 ${MAX_MEMORY_LENGTH} 字以內。`);

    let memoryId = id;
    if (id) {
      if (!isObjectId(id)) throw new Error('找不到這則記憶。');
      const { count } = await prisma.agentMemory.updateMany({
        where: { id, isActive: true },
        data: { scope, text: value, updatedBy: viewer.leaderName },
      });
      if (count === 0) throw new Error('找不到這則記憶。');
    } else {
      const memory = await prisma.agentMemory.create({
        data: { scope, text: value, sourcePostIds: [], createdBy: viewer.leaderName || '幹部', updatedBy: null, isActive: true },
      });
      memoryId = memory.id;
    }
    await logOperation({
      actorRole: 'admin',
      actorName: viewer.leaderName,
      action: id ? 'agent_memory_updated' : 'agent_memory_created',
      targetType: 'AgentMemory',
      targetId: memoryId,
      metadata: { scope },
    });
    revalidatePath('/console/a-qi/memory');
    return ok(id ? '已更新。' : '已新增。');
  } catch (error) {
    return fail(error);
  }
}

export async function deleteMemoryAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const viewer = await requireLeader();
    const id = text(formData, 'id');
    if (!isObjectId(id)) throw new Error('找不到這則記憶。');
    const { count } = await prisma.agentMemory.deleteMany({ where: { id } });
    if (count === 0) throw new Error('找不到這則記憶。');
    await logOperation({
      actorRole: 'admin',
      actorName: viewer.leaderName,
      action: 'agent_memory_deleted',
      targetType: 'AgentMemory',
      targetId: id,
    });
    revalidatePath('/console/a-qi/memory');
    return ok('已刪除。');
  } catch (error) {
    return fail(error);
  }
}

/** A member's change to a standing seating rule: a leader adopts it (the old rules are replaced) or rejects it. */
export async function reviewPendingRuleAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const viewer = await requireLeader();
    const id = text(formData, 'id');
    const decision = text(formData, 'decision');
    if (!isObjectId(id)) throw new Error('找不到這項待確認的更動。');
    const name = viewer.leaderName || '幹部';
    if (decision === 'adopt') await adoptPendingRule(id, name);
    else await rejectPendingRule(id, name);
    await logOperation({
      actorRole: 'admin',
      actorName: viewer.leaderName,
      action: decision === 'adopt' ? 'agent_memory_adopted' : 'agent_memory_rejected',
      targetType: 'AgentMemory',
      targetId: id,
    });
    revalidatePath('/console/a-qi/memory');
    return ok(decision === 'adopt' ? '已採用，原本的規則已被取代。' : '已不採用，原本的規則不變。');
  } catch (error) {
    return fail(error);
  }
}

export async function restoreRuleAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const viewer = await requireLeader();
    const id = text(formData, 'id');
    if (!isObjectId(id)) throw new Error('找不到這條規則。');
    await restoreReplacedRule(id, viewer.leaderName || '幹部');
    await logOperation({
      actorRole: 'admin',
      actorName: viewer.leaderName,
      action: 'agent_memory_restored',
      targetType: 'AgentMemory',
      targetId: id,
    });
    revalidatePath('/console/a-qi/memory');
    return ok('已還原。');
  } catch (error) {
    return fail(error);
  }
}

/** 「現在排」: 阿麒 drafts one meeting's seat map now and reports in that meeting's thread. */
export async function runMeetingPrepAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const viewer = await requireLeader();
    const eventKey = text(formData, 'eventKey');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(eventKey)) throw new Error('找不到這場例會。');
    const result = await runMeetingPrep({ eventKey, trigger: 'leader', leaderName: viewer.leaderName || '幹部' });
    revalidatePath('/console/a-qi', 'layout');
    if (result.status === 'ok') return ok('草稿做好了，阿麒的說明在下面的對話串。');
    return fail(new Error(result.message));
  } catch (error) {
    return fail(error);
  }
}

/** A leader adopts a seat draft: it is checked again and saved as a new official seat map version. */
export async function adoptDraftAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const viewer = await requireLeader();
    const id = text(formData, 'id');
    if (!isObjectId(id)) throw new Error('找不到這份草稿。');
    const leaderName = viewer.leaderName || '幹部';
    const result = await adoptSeatDraft(id, leaderName, { overwrite: text(formData, 'overwrite') === '1' });
    // Same follow-up as the weekly-seating skill: guests, gifts, public page, star poll.
    const setup = text(formData, 'setup') === '1' ? await setUpAdoptedMeeting(result.eventKey, result.content, leaderName) : [];
    if (setup.length > 0) await recordDraftSetup(id, setup);
    revalidatePath('/console/a-qi', 'layout');
    revalidatePath('/console/events', 'layout');
    const steps = setup.map((item) => `${item.ok ? '' : '⚠ '}${item.step}：${item.message}`).join(' ');
    return ok(`已採用，正式座位表現在是第 ${result.seatMapVersion} 版。${steps ? ` ${steps}` : ''}`);
  } catch (error) {
    return fail(error);
  }
}

export async function discardDraftAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const viewer = await requireLeader();
    const id = text(formData, 'id');
    if (!isObjectId(id)) throw new Error('找不到這份草稿。');
    await discardSeatDraft(id, viewer.leaderName || '幹部');
    revalidatePath('/console/a-qi', 'layout');
    return ok('已標成不採用。');
  } catch (error) {
    return fail(error);
  }
}
