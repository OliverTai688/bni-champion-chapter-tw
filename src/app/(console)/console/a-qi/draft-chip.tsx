const STATUS: Record<string, { label: string; chip: string }> = {
  draft: { label: '待採用', chip: 'tb-chip-gold' },
  adopting: { label: '採用中', chip: 'tb-chip-gold' },
  adopted: { label: '已採用', chip: 'tb-chip-present' },
  discarded: { label: '不採用', chip: 'tb-chip-absent' },
  superseded: { label: '已被取代', chip: 'tb-chip-plain' },
};

/** Status of 阿麒's latest seat draft for a meeting. */
export function DraftChip({ draft }: { draft: { version: number; status: string } | null }) {
  if (!draft) return <span className="tb-chip tb-chip-plain">還沒有草稿</span>;
  const status = STATUS[draft.status] ?? { label: draft.status, chip: 'tb-chip-plain' };
  return (
    <span className={`tb-chip ${status.chip}`}>
      草稿第 {draft.version} 版・{status.label}
    </span>
  );
}
