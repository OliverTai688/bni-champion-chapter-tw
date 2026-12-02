import type { AiSeat } from '@/server/ai/seating-service';

/** Read-only view of a seat map draft (阿麒工作室). Columns are benches 一排 to 四排, row 0 at the front. */

const BENCHES = ['一排', '二排', '三排', '四排'];

const TYPE_LABEL: Record<string, { label: string; chip: string } | undefined> = {
  guest: { label: '來賓', chip: 'tb-chip-guest' },
  host: { label: '執事', chip: 'tb-chip-gold' },
  proxy: { label: '代理', chip: 'tb-chip-substitute' },
  sound: { label: '音控', chip: 'tb-chip-plain' },
  duty: { label: '值日', chip: 'tb-chip-plain' },
  photo: { label: '攝影', chip: 'tb-chip-plain' },
};

function SeatCell({ seat }: { seat: AiSeat | null }) {
  if (!seat) return <div className="min-h-12 rounded-md border border-dashed border-tb-line" aria-label="空位" />;
  const type = TYPE_LABEL[seat.type];
  const tag = seat.type === 'guest' ? seat.guestNumber : seat.type === 'host' && seat.hostFor ? `執 ${seat.hostFor}` : type?.label;
  return (
    <div className={`flex min-h-12 flex-col justify-center gap-0.5 rounded-md border px-2 py-1 ${seat.type === 'guest' ? 'border-tb-gold bg-tb-surf2' : 'border-tb-line'}`}>
      <span className="truncate text-sm font-semibold">{seat.name}</span>
      {tag ? <span className={`tb-chip ${type?.chip ?? 'tb-chip-plain'} self-start`}>{tag}</span> : null}
    </div>
  );
}

export function SeatDraftGrid({
  topRoles,
  rows,
  heroes,
}: {
  topRoles: Array<{ role: string; name: string }>;
  rows: Array<Array<AiSeat | null>>;
  heroes: string[];
}) {
  return (
    <div className="flex flex-col gap-4">
      <div>
        <div className="tb-eyebrow mb-1">主持團</div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {topRoles.map((role) => (
            <div key={role.role} className="rounded-md border border-tb-line px-2 py-1">
              <div className="text-xs text-tb-muted">{role.role}</div>
              <div className="text-sm font-semibold">{role.name || '（未填）'}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] border-separate border-spacing-1">
          <thead>
            <tr>
              <th className="w-10 text-xs font-normal text-tb-faint" scope="col">
                列
              </th>
              {BENCHES.map((bench, column) => (
                <th key={bench} className="text-xs font-normal text-tb-muted" scope="col">
                  欄 {column}・{bench}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rowIndex) => (
              <tr key={rowIndex}>
                <th scope="row" className="tb-num text-xs font-normal text-tb-faint">
                  {rowIndex}
                </th>
                {row.map((seat, column) => (
                  <td key={column} className="align-top">
                    <SeatCell seat={seat} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-1 text-xs text-tb-faint">列 0 在最前面（和檢查結果的「列・欄」相同）。一排、二排隔長桌 A 面對面，三排、四排隔長桌 B；二排和三排靠中間走道。</p>
      </div>

      {heroes.length > 0 ? (
        <p className="text-sm">
          <span className="text-tb-muted">英雄榜：</span>
          {heroes.join(' 👉 ')}
        </p>
      ) : null}
    </div>
  );
}
