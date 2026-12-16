import type { ChainGroupLabel } from '@/server/chains/store';

/** 產業鏈大組 colours, the same as the printed seat map's chain tags (seating-print.tsx). */
export const CHAIN_GROUP_COLOR: Record<string, string> = { A: '#ef4444', B: '#f59e0b', C: '#10b981', D: '#0ea5e9' };

export function chainGroupColor(code: string) {
  return CHAIN_GROUP_COLOR[code] ?? '#6b7280';
}

export function ChainGroupChip({ code }: { code: string }) {
  return (
    <span className="rounded px-1 text-[10px] font-bold leading-4 text-white" style={{ background: chainGroupColor(code) }}>
      {code}組
    </span>
  );
}

/** One line naming the groups on a seat map. Keep it outside any sideways scroll so it wraps on phones. */
export function ChainGroupLegend({ groups }: { groups: ReadonlyArray<ChainGroupLabel> }) {
  if (groups.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-tb-muted">
      <span>產業鏈</span>
      {groups.map((group) => (
        <span key={group.code} className="flex items-center gap-1">
          <ChainGroupChip code={group.code} />
          {group.name}
        </span>
      ))}
    </div>
  );
}
