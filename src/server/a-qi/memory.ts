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
