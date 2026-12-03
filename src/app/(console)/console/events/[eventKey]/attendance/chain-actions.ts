'use server';

import { revalidatePath } from 'next/cache';
import { dismissChainGuest, importChainGuests } from '@/server/a-qi/talent-chain';
import { fail, isObjectId, ok, text, type ActionState } from '@/server/tbx/action';
import { getEventByKey } from '@/server/tbx/events';
import { requireLeader } from '@/server/tbx/viewer';

/** Leaders only: the talent chain of this meeting's date → its guests (PRD-009 R5, TC-005). */

async function leaderAndEvent(formData: FormData) {
  const viewer = await requireLeader();
  const event = await getEventByKey(text(formData, 'eventKey'));
  if (!event) throw new Error('找不到這場活動。');
  return { viewer, event };
}

function refresh(weekId: string) {
  revalidatePath(`/console/events/${weekId}`, 'layout');
  revalidatePath(`/e/${weekId}`, 'layout');
  revalidatePath(`/chain/${weekId}`);
  revalidatePath('/chain');
}

export async function importChainAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const { viewer, event } = await leaderAndEvent(formData);
    const noteId = text(formData, 'noteId');
    const result = await importChainGuests({
      eventKey: event.weekId,
      noteIds: isObjectId(noteId) ? [noteId] : undefined,
      actorName: viewer.leaderName ?? viewer.member?.displayName ?? '幹部',
    });
    refresh(event.weekId);
    const parts = [
      result.created.length > 0 ? `匯入 ${result.created.length} 位` : null,
      result.linked.length > 0 ? `${result.linked.length} 位已在來賓名單，已對上` : null,
      result.skipped.length > 0 ? `${result.skipped.length} 位待確認沒匯入` : null,
    ].filter(Boolean);
    return ok(parts.length > 0 ? parts.join('，') : '沒有要匯入的來賓');
  } catch (error) {
    return fail(error);
  }
}

export async function dismissChainAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const { viewer, event } = await leaderAndEvent(formData);
    const noteId = text(formData, 'noteId');
    if (!isObjectId(noteId)) throw new Error('接龍來賓編號不正確。');
    await dismissChainGuest({ eventKey: event.weekId, noteId, actorName: viewer.leaderName ?? viewer.member?.displayName ?? '幹部' });
    refresh(event.weekId);
    return ok('已標成不採用');
  } catch (error) {
    return fail(error);
  }
}
