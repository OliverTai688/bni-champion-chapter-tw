'use server';

import { revalidatePath } from 'next/cache';
import { prisma } from '@/server/db/prisma';
import { isGroupCategory } from '@/server/a-qi/groups';
import { DIGEST_KINDS, digestGroup } from '@/server/a-qi/digest';
import { announceRecording, deleteChatMessages, refreshChatSummary } from '@/server/line/archive';
import { fail, isObjectId, ok, text, type ActionState } from '@/server/tbx/action';
import { logOperation } from '@/server/tbx/log';
import { requireLeader } from '@/server/tbx/viewer';

async function loadGroup(formData: FormData) {
  const id = text(formData, 'chatId');
  if (!isObjectId(id)) throw new Error('找不到這個群組。');
  const chat = await prisma.lineChat.findUnique({ where: { id } });
  if (!chat || (chat.kind !== 'group' && chat.kind !== 'room')) throw new Error('找不到這個群組。');
  return chat;
}

function refresh(chatId: string) {
  revalidatePath('/console/a-qi/groups');
  revalidatePath(`/console/a-qi/groups/${chatId}`);
}

/** Turns recording on or off. The first time a group is recorded, 阿麒 tells the group once (PRD-005 R2.5). */
export async function setRecordingAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const viewer = await requireLeader();
    const chat = await loadGroup(formData);
    const enable = text(formData, 'enable') === 'true';
    if (enable && chat.leftAt) throw new Error('阿麒已經不在這個群組，無法開始記錄。');

    let announced = false;
    if (enable && !chat.recordingAnnouncedAt) {
      try {
        announced = await announceRecording(chat);
      } catch {
        throw new Error('公告沒有發出去，所以還沒開始記錄。請稍後再試，或檢查官方帳號本月的推播則數。');
      }
    }
    await prisma.lineChat.update({ where: { id: chat.id }, data: { archiveEnabled: enable } });
    await logOperation({
      actorRole: 'admin',
      actorName: viewer.leaderName,
      action: enable ? 'line_recording_enabled' : 'line_recording_disabled',
      targetType: 'LineChat',
      targetId: chat.id,
      metadata: { announced },
    });
    refresh(chat.id);
    if (!enable) return ok('已停止記錄。已經記錄的訊息會保留。');
    return ok(announced ? '已開始記錄，並在群組發了公告。' : '已開始記錄。');
  } catch (error) {
    return fail(error);
  }
}

/** Lets 阿麒 answer with AI when someone @阿麒 in this group. Everyone in the group sees the answers. */
export async function setAiChatAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const viewer = await requireLeader();
    const chat = await loadGroup(formData);
    const enable = text(formData, 'enable') === 'true';
    if (enable && chat.leftAt) throw new Error('阿麒已經不在這個群組。');
    await prisma.lineChat.update({ where: { id: chat.id }, data: { aiChatEnabled: enable } });
    await logOperation({
      actorRole: 'admin',
      actorName: viewer.leaderName,
      action: enable ? 'line_ai_chat_enabled' : 'line_ai_chat_disabled',
      targetType: 'LineChat',
      targetId: chat.id,
    });
    refresh(chat.id);
    return ok(enable ? '已開啟：在這個群組 @阿麒 會由 AI 回覆。' : '已關閉：@阿麒 只會回固定的一句話。');
  } catch (error) {
    return fail(error);
  }
}

/** A leader sets the group's purpose and type; this overrides 阿麒's guess (PRD-005 R1.3). */
export async function saveGroupProfileAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const viewer = await requireLeader();
    const chat = await loadGroup(formData);
    const purpose = text(formData, 'purpose');
    const category = text(formData, 'category');
    if (purpose.length > 300) throw new Error('用途說明請在 300 字以內。');
    if (category && !isGroupCategory(category)) throw new Error('請選擇群組類型。');

    await prisma.lineChat.update({
      where: { id: chat.id },
      data: {
        purpose: purpose || null,
        category: category || null,
        purposeStatus: purpose || category ? 'confirmed' : null,
        purposeUpdatedAt: new Date(),
      },
    });
    await logOperation({
      actorRole: 'admin',
      actorName: viewer.leaderName,
      action: 'line_group_profile_saved',
      targetType: 'LineChat',
      targetId: chat.id,
      metadata: { category: category || null },
    });
    refresh(chat.id);
    return ok('已儲存群組檔案。');
  } catch (error) {
    return fail(error);
  }
}

export async function refreshGroupSummaryAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    await requireLeader();
    const chat = await loadGroup(formData);
    if (chat.leftAt) throw new Error('阿麒已經不在這個群組，拿不到最新資料。');
    await refreshChatSummary(chat);
    refresh(chat.id);
    return ok('已更新群組名稱和人數。');
  } catch (error) {
    return fail(error);
  }
}

/** Deletes every recorded message and file of one group (two-step confirm in the page). */
export async function deleteGroupMessagesAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const viewer = await requireLeader();
    const chat = await loadGroup(formData);
    const count = await deleteChatMessages(chat.id);
    await logOperation({
      actorRole: 'admin',
      actorName: viewer.leaderName,
      action: 'line_group_messages_deleted',
      targetType: 'LineChat',
      targetId: chat.id,
      metadata: { count },
    });
    refresh(chat.id);
    return ok(`已刪除 ${count} 則訊息和檔案。`);
  } catch (error) {
    return fail(error);
  }
}

/** 現在整理 (ARC-009 §5.1, manual first): 阿麒 reads this group's new messages with the small model. */
export async function digestGroupAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const viewer = await requireLeader();
    const chat = await loadGroup(formData);
    const result = await digestGroup(chat.id, viewer.leaderName || '幹部');
    refresh(chat.id);
    revalidatePath('/console/a-qi');
    if (result.status === 'nothing_new') return ok('沒有新的訊息要整理。');
    if (result.status === 'failed') throw new Error(result.message);
    const more = result.remaining > 0 ? `還有 ${result.remaining} 則沒讀，再按一次繼續。` : '';
    return ok(`讀了 ${result.read} 則：新事項 ${result.created} 則、更新 ${result.updated} 則。${more}`);
  } catch (error) {
    return fail(error);
  }
}

/** A leader confirms or dismisses a note the digest found. Only digest kinds; the talent chain has its own page. */
export async function setDigestNoteStatusAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const viewer = await requireLeader();
    const id = text(formData, 'noteId');
    const status = text(formData, 'status');
    if (!isObjectId(id)) throw new Error('找不到這則事項。');
    if (status !== 'confirmed' && status !== 'dismissed' && status !== 'pending') throw new Error('狀態不正確。');
    const note = await prisma.agentNote.findFirst({ where: { id, kind: { in: [...DIGEST_KINDS] } } });
    if (!note) throw new Error('找不到這則事項。');
    const who = viewer.leaderName || '幹部';
    const history = Array.isArray(note.history) ? note.history : [];
    await prisma.agentNote.update({
      where: { id },
      data: {
        status,
        reviewedBy: status === 'pending' ? null : who,
        reviewedAt: status === 'pending' ? null : new Date(),
        history: [...history, { at: new Date().toISOString(), by: who, action: status }],
      },
    });
    if (note.chatId) refresh(note.chatId);
    return ok(status === 'confirmed' ? '已確認。' : status === 'dismissed' ? '已標成不採用。' : '已改回待確認。');
  } catch (error) {
    return fail(error);
  }
}
