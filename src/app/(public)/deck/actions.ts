'use server';

import { revalidatePath } from 'next/cache';
import { canSeeDeckBuild, deckBuildPath, retryDeckBuild, reviewDeckBuild } from '@/server/deck/builds';
import { prisma } from '@/server/db/prisma';
import { fail, isObjectId, ok, text, type ActionState } from '@/server/tbx/action';
import { getViewer } from '@/server/tbx/viewer';

/** Who may answer or retry: the same people who may see the build (PRD-007 Q6). */
async function allowedBuild(formData: FormData) {
  const id = text(formData, 'buildId');
  if (!isObjectId(id)) throw new Error('找不到這次組裝。');
  const viewer = await getViewer();
  const build = await prisma.deckBuild.findUnique({ where: { id }, select: { id: true, chatId: true, requestedById: true, reviewerMemberId: true } });
  if (!build || !(await canSeeDeckBuild(build, viewer))) throw new Error('找不到這次組裝。');
  return { id, name: viewer.member?.displayName ?? viewer.leaderName ?? '資訊組' };
}

export async function reviewDeckAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const { id, name } = await allowedBuild(formData);
    const approve = text(formData, 'decision') === 'ok';
    const note = text(formData, 'note');
    if (!approve && !note) throw new Error('請寫下要修改的地方。');
    await reviewDeckBuild(id, { ok: approve, note, reviewerName: name });
    revalidatePath(deckBuildPath(id));
    return ok(approve ? '已確認，這份會當下週的母版。' : '已記下要修改的地方。');
  } catch (error) {
    return fail(error);
  }
}

export async function retryDeckAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const { id, name } = await allowedBuild(formData);
    await retryDeckBuild(id, name);
    revalidatePath(deckBuildPath(id));
    return ok('已重新開始。');
  } catch (error) {
    return fail(error);
  }
}
