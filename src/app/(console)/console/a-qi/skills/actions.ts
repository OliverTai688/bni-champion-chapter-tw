'use server';

import { revalidatePath } from 'next/cache';
import { prisma } from '@/server/db/prisma';
import { getSkill, isSkillId } from '@/server/a-qi/skills';
import { fail, isObjectId, ok, text, type ActionState } from '@/server/tbx/action';
import { logOperation } from '@/server/tbx/log';
import { requireLeader } from '@/server/tbx/viewer';

/** Turns one of 阿麒's skills on or off in one group. Reminders keep using the group's reminders switch. */
export async function setGroupSkillAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const viewer = await requireLeader();
    const chatId = text(formData, 'chatId');
    const skillId = text(formData, 'skill');
    const enable = text(formData, 'enable') === 'true';
    if (!isObjectId(chatId)) throw new Error('找不到這個群組。');
    if (!isSkillId(skillId)) throw new Error('找不到這項技能。');
    const skill = getSkill(skillId);
    if (skill.control === 'fixed' || !skill.places.includes('group')) throw new Error('這項技能不能逐群組開關。');

    const chat = await prisma.lineChat.findUnique({ where: { id: chatId } });
    if (!chat || (chat.kind !== 'group' && chat.kind !== 'room')) throw new Error('找不到這個群組。');

    if (skill.control === 'reminders') {
      await prisma.lineChat.update({ where: { id: chat.id }, data: { remindersEnabled: enable } });
    } else {
      const current = new Set(chat.disabledSkills ?? []);
      if (enable) current.delete(skillId);
      else current.add(skillId);
      await prisma.lineChat.update({ where: { id: chat.id }, data: { disabledSkills: [...current].sort() } });
    }
    await logOperation({
      actorRole: 'admin',
      actorName: viewer.leaderName,
      action: enable ? 'a_qi_skill_enabled' : 'a_qi_skill_disabled',
      targetType: 'LineChat',
      targetId: chat.id,
      metadata: { skill: skillId },
    });
    revalidatePath('/console/a-qi/skills');
    revalidatePath('/console/reminders');
    return ok(`${chat.name ?? '這個群組'}：已${enable ? '開啟' : '關閉'}「${skill.name}」。`);
  } catch (error) {
    return fail(error);
  }
}
