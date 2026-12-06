import 'server-only';

import { prisma } from '@/server/db/prisma';

/**
 * 請代理的會員姓名 → 實際到場的代理人，讀自該場的代理登記（Participation
 * status = substitute）。座位格寫的是會員本人，這份對照讓座位卡補上代理人。
 */
export async function loadProxyNameByMember(weekId: string) {
  const rows = await prisma.participation.findMany({
    where: { kind: 'member', status: 'substitute', session: { weekId } },
    select: { displayName: true, substituteName: true },
  });
  const map = new Map<string, string>();
  for (const row of rows) {
    const proxy = row.substituteName?.trim();
    if (proxy) map.set(row.displayName.trim(), proxy);
  }
  return map;
}
