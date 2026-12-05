// Shared by the server views and the interactive client views. No hooks, no server-only imports.

const GROUP_TONE: Record<string, string> = {
  A: 'var(--tb-gold)',
  B: '#c2410c',
  C: '#7c3aed',
  D: '#0f766e',
};

export function tone(group: string) {
  return GROUP_TONE[group] ?? 'var(--tb-faint)';
}

export function initials(name: string) {
  return name.length >= 3 ? name.slice(-2) : name;
}

export type PhotoMap = Record<string, string>;

/** Round photo, or the last two characters of the name. Photos come from the signed-in photo route. */
export function Avatar({ name, photos, size = 32, group }: { name: string; photos: PhotoMap; size?: number; group?: string }) {
  const asset = photos[name];
  const style = { width: size, height: size, borderColor: group ? tone(group) : 'var(--tb-line)' };
  return asset ? (
    // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URLs from our own route
    <img src={`/api/member-photos/${asset}`} alt={name} title={name} loading="lazy" className="shrink-0 rounded-full border-2 object-cover" style={style} />
  ) : (
    <span
      title={name}
      className="inline-flex shrink-0 items-center justify-center rounded-full border-2 bg-tb-surf2 text-[11px] font-bold text-tb-muted"
      style={style}
    >
      {initials(name)}
    </span>
  );
}

