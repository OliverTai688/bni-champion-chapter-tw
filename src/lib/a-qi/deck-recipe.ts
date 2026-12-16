/**
 * The weekly deck's 組裝清單 (PRD-007, PLN-010 DK-006), checked the same way tools/weekly-deck/run_job.py
 * checks it before assembling: every source is "base" or a file code of this build, every page exists.
 * No server-only import, so scripts/test-deck-recipe.mjs can load it.
 */

export const DECK_STATUSES = ['queued', 'inventory', 'recipe', 'assemble', 'review', 'done', 'failed', 'needs_human'] as const;
export type DeckStatus = (typeof DECK_STATUSES)[number];

/** The steps the progress page shows, in order (PRD-007 R10). The runner does assemble, compress, check and preview in one go. */
export const DECK_STEPS: Array<{ status: DeckStatus; label: string; detail: string }> = [
  { status: 'queued', label: '排隊中', detail: '等 GitHub 開始' },
  { status: 'inventory', label: '盤點檔案', detail: '讀每份檔案的頁數和文字' },
  { status: 'recipe', label: '寫組裝清單', detail: '阿麒決定每一頁從哪裡來' },
  { status: 'assemble', label: '組裝', detail: '合併、壓縮、結構檢查、產生預覽' },
  { status: 'review', label: '內容檢查', detail: '阿麒核對來賓、日期、殘留字樣' },
  { status: 'done', label: '完成', detail: '' },
];

export const ACTIVE_STATUSES: DeckStatus[] = ['queued', 'inventory', 'recipe', 'assemble', 'review'];

export function isActiveStatus(status: string) {
  return (ACTIVE_STATUSES as string[]).includes(status);
}

export interface DeckInventory {
  base: { kind: 'pptx'; slides: number; hidden: number[] };
  files: Record<string, { kind: 'pptx'; slides: number; hidden: number[] } | { kind: 'pdf'; pages: number } | { kind: 'image' } | { kind: 'video' } | { kind: 'other' }>;
}

/** [source, pages, note, replace?]: replace is [[old, new], ...], applied to those slides and their speaker notes. */
export type RecipeRow = [string, string, string] | [string, string, string, Array<[string, string]>];

export interface DeckRecipe {
  slides: RecipeRow[];
  pdf_layout: [string, number] | null;
}

const RANGE_RE = /^(all|[0-9]+(-[0-9]+)?(,[0-9]+(-[0-9]+)?)*)$/;

export function checkRange(spec: unknown, total: number) {
  if (typeof spec !== 'string' || !RANGE_RE.test(spec)) return false;
  if (spec === 'all') return total > 0;
  return spec.split(',').every((part) => {
    const [a, b] = part.split('-');
    const lo = Number(a);
    const hi = Number(b ?? a);
    return lo >= 1 && hi >= lo && hi <= total;
  });
}

/** Pages a range picks, in order ("all" = every page). Call after checkRange. */
export function pagesOf(spec: string, total: number) {
  if (spec === 'all') return Array.from({ length: total }, (_, index) => index + 1);
  return spec.split(',').flatMap((part) => {
    const [a, b] = part.split('-');
    const lo = Number(a);
    const hi = Number(b ?? a);
    return Array.from({ length: hi - lo + 1 }, (_, index) => lo + index);
  });
}

function sourcePages(source: string, inventory: DeckInventory) {
  if (source === 'base') return { kind: 'pptx' as const, total: inventory.base.slides };
  // A video is one slide of its own; its page spec is "1".
  if (source.startsWith('video:')) return inventory.files[source.slice(6)]?.kind === 'video' ? { kind: 'video' as const, total: 1 } : null;
  if (source.startsWith('pdf:')) {
    const entry = inventory.files[source.slice(4)];
    return entry?.kind === 'pdf' ? { kind: 'pdf' as const, total: entry.pages } : null;
  }
  const entry = inventory.files[source];
  return entry?.kind === 'pptx' ? { kind: 'pptx' as const, total: entry.slides } : null;
}

/** Errors name rows and codes only, the same rule as the runner's public log. */
export function validateRecipe(recipe: DeckRecipe, inventory: DeckInventory) {
  const errors: string[] = [];
  if (!Array.isArray(recipe.slides) || recipe.slides.length === 0) return ['組裝清單是空的'];
  let usesPdf = false;
  recipe.slides.forEach((row, index) => {
    const [source, spec] = row;
    const found = sourcePages(source, inventory);
    const replace = row[3];
    if (replace && replace.length > 0) {
      const shapeOk =
        replace.length <= 10 &&
        replace.every((pair) => Array.isArray(pair) && pair.length === 2 && typeof pair[0] === 'string' && typeof pair[1] === 'string' && pair[0].length >= 1 && pair[0].length <= 100 && pair[1].length <= 100);
      if (!shapeOk) errors.push(`第 ${index + 1} 列：取代文字要是 [[原文, 新字], ...]，最多 10 組`);
      else if (found && found.kind !== 'pptx') errors.push(`第 ${index + 1} 列：只有 pptx 的頁面能取代文字`);
    }
    if (!found) {
      errors.push(`第 ${index + 1} 列：${JSON.stringify(source)} 不是母版、本週的 pptx、pdf:代號或 video:代號`);
    } else if (!checkRange(spec, found.total)) {
      errors.push(`第 ${index + 1} 列：${source} 只有 ${found.total} 頁，${JSON.stringify(spec)} 不對`);
    } else if (found.kind === 'pdf') {
      usesPdf = true;
    }
  });
  if (usesPdf) {
    const layout = recipe.pdf_layout;
    const target = layout ? sourcePages(layout[0], inventory) : null;
    // The runner only opens decks the slides use, so the layout page must come from the base or one of them.
    const opened = layout && (layout[0] === 'base' || recipe.slides.some((row) => row[0] === layout[0]));
    if (!layout || !target || !opened || target.kind !== 'pptx' || !Number.isInteger(layout[1]) || layout[1] < 1 || layout[1] > target.total) {
      errors.push('有 PDF 時，pdf_layout 要指向母版（或清單裡用到的 pptx）存在的一頁');
    }
  }
  return errors;
}

/**
 * Which pages of the finished deck each row became (the 成品頁碼對照 of skill step 7). Next week this
 * deck is the base, so its sections are found by these numbers instead of by guessing from text.
 */
export function outputPageMap(recipe: DeckRecipe, inventory: DeckInventory) {
  let next = 1;
  return recipe.slides.map(([source, spec, note]) => {
    const found = sourcePages(source, inventory);
    const count = found && checkRange(spec, found.total) ? pagesOf(spec, found.total).length : 0;
    const first = next;
    next += count;
    return { note, pages: count === 0 ? '' : count === 1 ? `${first}` : `${first}-${first + count - 1}` };
  });
}

/** The model writes rows as objects (structured output); the runner reads [source, pages, note]. */
export function recipeFromModel(output: unknown): DeckRecipe | null {
  if (!output || typeof output !== 'object') return null;
  const value = output as { slides?: unknown; pdfLayout?: unknown };
  if (!Array.isArray(value.slides)) return null;
  const slides: RecipeRow[] = [];
  for (const row of value.slides) {
    if (!row || typeof row !== 'object') return null;
    const { source, pages, note, replace } = row as Record<string, unknown>;
    if (typeof source !== 'string' || typeof pages !== 'string') return null;
    const pairs = Array.isArray(replace)
      ? replace
          .map((item) => (item && typeof item === 'object' ? (item as { from?: unknown; to?: unknown }) : {}))
          .filter((item): item is { from: string; to: string } => typeof item.from === 'string' && item.from.length > 0 && typeof item.to === 'string')
          .map((item): [string, string] => [item.from, item.to])
      : [];
    const base: [string, string, string] = [source.trim(), pages.replace(/\s+/g, ''), typeof note === 'string' ? note.slice(0, 80) : ''];
    slides.push(pairs.length > 0 ? [...base, pairs] : base);
  }
  const layout = value.pdfLayout as { source?: unknown; page?: unknown } | null | undefined;
  const pdfLayout: [string, number] | null =
    layout && typeof layout.source === 'string' && layout.source && typeof layout.page === 'number' && layout.page > 0
      ? [layout.source, layout.page]
      : null;
  return { slides, pdf_layout: pdfLayout };
}

/** "第24屆20261217.pptx", the name the chapter uses for the finished deck. */
export function finishedDeckName(eventKey: string, term = 24) {
  return `第${term}屆${eventKey.replace(/-/g, '')}.pptx`;
}
