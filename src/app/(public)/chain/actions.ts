'use server';

import { revalidatePath } from 'next/cache';
import { editChainGuest } from '@/server/a-qi/talent-chain';
import { fail, isObjectId, ok, optionalText, text, type ActionState } from '@/server/tbx/action';
import { getViewer } from '@/server/tbx/viewer';

/**
 * Editing one chain guest from the chain pages (owner, 2026-12-04). Members and leaders only, the same
 * people who can open the page; who is editing comes from the session, never from the form.
 */

function score(formData: FormData, key: string) {
  const value = text(formData, key);
  if (!value) return null;
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1 || number > 5) throw new Error('關係指數和加入意願請填 1 到 5。');
  return number;
}

export async function editChainGuestAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const viewer = await getViewer();
    if (!viewer.leader && !viewer.member) throw new Error('請先用 LINE 登入。');
    const noteId = text(formData, 'noteId');
    const eventKey = text(formData, 'eventKey');
    if (!isObjectId(noteId) || !/^\d{4}-\d{2}-\d{2}$/.test(eventKey)) throw new Error('找不到這位接龍來賓。');
    const field = (key: string, max: number) => {
      const value = optionalText(formData, key);
      if (value && value.length > max) throw new Error('有一格太長了，請精簡一點。');
      return value;
    };
    const { changed } = await editChainGuest({
      eventKey,
      noteId,
      actorName: viewer.member?.displayName ?? viewer.leaderName ?? '幹部',
      edit: {
        guestName: text(formData, 'guestName'),
        englishName: field('englishName', 40),
        industry: field('industry', 80),
        referrer: field('referrer', 30),
        relationIndex: score(formData, 'relationIndex'),
        joinIntent: score(formData, 'joinIntent'),
        purpose: field('purpose', 120),
        host: field('host', 30),
        notes: (field('notes', 200) ?? '').split(/[；;\n]/).map((note) => note.trim()).filter(Boolean),
      },
    });
    revalidatePath('/chain');
    revalidatePath(`/chain/${eventKey}`);
    return ok(changed.length > 0 ? '已更新，接龍文字也跟著改了。' : '沒有變更。');
  } catch (error) {
    return fail(error);
  }
}
