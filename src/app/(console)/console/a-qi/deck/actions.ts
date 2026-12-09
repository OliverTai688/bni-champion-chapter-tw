'use server';

import { revalidatePath } from 'next/cache';
import { deckBaseCandidates, setDeckBase } from '@/server/deck/builds';
import { prisma } from '@/server/db/prisma';
import { fail, isObjectId, ok, text, type ActionState } from '@/server/tbx/action';
import { requireLeader } from '@/server/tbx/viewer';

/** A leader picks a finished deck posted in the 資訊組 group as the base (PRD-007 Q7, DK-008). */
export async function setDeckBaseFromLineAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const viewer = await requireLeader();
    const messageId = text(formData, 'messageId');
    const eventKey = text(formData, 'eventKey');
    if (!isObjectId(messageId)) throw new Error('找不到這個檔案。');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(eventKey)) throw new Error('請選這份簡報是哪一場例會的。');
    const candidate = (await deckBaseCandidates()).find((message) => message.id === messageId);
    if (!candidate?.assetId) throw new Error('這個檔案不能當母版。');
    const asset = await prisma.asset.findUnique({ where: { id: candidate.assetId } });
    if (!asset) throw new Error('找不到存檔。');
    await setDeckBase({
      eventKey,
      key: asset.key,
      fileName: candidate.fileName ?? '成品.pptx',
      bytes: asset.byteSize ?? candidate.fileSize ?? null,
      source: 'line',
      createdBy: viewer.leaderName ?? '領導團隊',
    });
    revalidatePath('/console/a-qi/deck');
    return ok('已設成母版，下一次組裝會用這份。');
  } catch (error) {
    return fail(error);
  }
}
