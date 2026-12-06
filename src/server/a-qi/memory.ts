import 'server-only';

import { prisma } from '@/server/db/prisma';

/** 阿麒's long-term memory: leaders' preferences and chapter conventions (PRD-005 R4.4). */

export const MEMORY_SCOPES = ['seating', 'group', 'chapter', 'style'] as const;
export type MemoryScope = (typeof MEMORY_SCOPES)[number];

export const MEMORY_SCOPE_LABEL: Record<MemoryScope, string> = {
  seating: '座位',
  group: '群組',
  chapter: '分會慣例',
  style: '說話方式',
};

export function isMemoryScope(value: string): value is MemoryScope {
  return (MEMORY_SCOPES as readonly string[]).includes(value);
}

export const MAX_MEMORY_LENGTH = 300;
const MAX_ACTIVE_MEMORIES = 100;

export function listActiveMemories() {
  return prisma.agentMemory.findMany({
    where: { isActive: true },
    orderBy: [{ scope: 'asc' }, { createdAt: 'asc' }],
    take: MAX_ACTIVE_MEMORIES,
  });
}

/** Memories as prompt text. Order is stable so the text only changes when a memory changes. */
export async function memoryPromptText() {
  const memories = await listActiveMemories();
  if (memories.length === 0) return null;
  return [
    '領導團隊要你記住的事（幹部可以在記憶頁修改或刪除）：',
    ...memories.map((memory) => `- [${isMemoryScope(memory.scope) ? MEMORY_SCOPE_LABEL[memory.scope] : memory.scope}] ${memory.text}`),
  ].join('\n');
}

/*
 * Standing seating rules a member asked to change (ARC-009 §8.3). A pending rule is inactive and names the
 * rules it replaces; a leader adopts or rejects it on the memory page. Replaced rules stay, so they can be
 * restored.
 */

export function listPendingRules() {
  return prisma.agentMemory.findMany({ where: { status: 'pending' }, orderBy: { createdAt: 'asc' }, take: 50 });
}

export function listReplacedRules() {
  return prisma.agentMemory.findMany({ where: { status: 'replaced' }, orderBy: { updatedAt: 'desc' }, take: 20 });
}

/** Rules by id, for showing what a pending rule replaces or what replaced a rule. */
export async function memoryTexts(ids: string[]) {
  if (ids.length === 0) return new Map<string, string>();
  const rows = await prisma.agentMemory.findMany({ where: { id: { in: ids } }, select: { id: true, text: true } });
  return new Map(rows.map((row) => [row.id, row.text]));
}

export async function adoptPendingRule(id: string, leaderName: string) {
  const rule = await prisma.agentMemory.findFirst({ where: { id, status: 'pending' } });
  if (!rule) throw new Error('找不到這項待確認的更動。');
  const now = new Date();
  await prisma.agentMemory.update({ where: { id }, data: { isActive: true, status: null, reviewedBy: leaderName, reviewedAt: now, updatedBy: leaderName } });
  const ids = rule.replaces ?? [];
  if (ids.length > 0) {
    await prisma.agentMemory.updateMany({
      where: { id: { in: ids }, isActive: true },
      data: { isActive: false, status: 'replaced', replacedById: id, updatedBy: leaderName },
    });
  }
  return { replaced: ids.length };
}

export async function rejectPendingRule(id: string, leaderName: string) {
  const { count } = await prisma.agentMemory.updateMany({
    where: { id, status: 'pending' },
    data: { status: 'rejected', reviewedBy: leaderName, reviewedAt: new Date() },
  });
  if (count === 0) throw new Error('找不到這項待確認的更動。');
}

/** Puts a replaced rule back and takes out the rule that replaced it, if that one is still in force. */
export async function restoreReplacedRule(id: string, leaderName: string) {
  const rule = await prisma.agentMemory.findFirst({ where: { id, status: 'replaced' } });
  if (!rule) throw new Error('找不到這條被取代的規則。');
  await prisma.agentMemory.update({ where: { id }, data: { isActive: true, status: null, replacedById: null, updatedBy: leaderName } });
  if (rule.replacedById) {
    await prisma.agentMemory.updateMany({
      where: { id: rule.replacedById, isActive: true },
      data: { isActive: false, status: 'replaced', replacedById: id, updatedBy: leaderName },
    });
  }
}
