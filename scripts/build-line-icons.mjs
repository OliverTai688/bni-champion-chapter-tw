// Builds the PNG icons and avatar used in 阿麒's LINE cards (PRD-008 RM-006, UIP-003).
// LINE Flex Messages and quick replies only show PNG/JPEG over https, not SVG, so the Lucide icons are
// rendered here and committed under public/line/. Colours come from 阿麒's rich menu.
// Run: node scripts/build-line-icons.mjs
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as Lucide from 'lucide-react';

const require = createRequire(import.meta.url);
// sharp ships with Next.js; it is not a direct dependency.
const sharp = require(require.resolve('sharp', { paths: [path.dirname(require.resolve('next/package.json'))] }));

const OUT = path.join(process.cwd(), 'public', 'line');
mkdirSync(path.join(OUT, 'icons'), { recursive: true });

const COLORS = { terra: '#C46A47', teal: '#6F9894', ochre: '#C9952F', ink: '#45352A', sub: '#88775B', glyph: '#FEFAEF' };

function svg(name, color, size, strokeWidth = 2.25) {
  const Icon = Lucide[name];
  if (!Icon) throw new Error(`Lucide icon not found: ${name}`);
  return renderToStaticMarkup(createElement(Icon, { size, color, strokeWidth }));
}

/** Plain coloured glyph on transparent background, e.g. icons/circle-alert-terra.png. */
async function glyph(name, file, color, size = 96) {
  const markup = svg(name, color, size, 2.25);
  await sharp(Buffer.from(markup)).png().toFile(path.join(OUT, 'icons', `${file}.png`));
}

/** White glyph on a coloured circle with a soft ring, like the rich menu badges. */
async function badge(name, file, background, size = 144) {
  const inner = Math.round(size * 0.5);
  const icon = svg(name, COLORS.glyph, inner, 2.4).replace('<svg ', `<svg x="${(size - inner) / 2}" y="${(size - inner) / 2}" `);
  const markup = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="${background}" opacity="0.28"/>
  <circle cx="${size / 2}" cy="${size / 2}" r="${size / 2 - size * 0.06}" fill="${background}"/>
  ${icon}
</svg>`;
  await sharp(Buffer.from(markup)).png().toFile(path.join(OUT, 'icons', `${file}.png`));
}

await badge('BellRing', 'badge-bell-terra', COLORS.terra);
await badge('ListChecks', 'badge-list-teal', COLORS.teal);
await badge('CircleCheck', 'badge-check-teal', COLORS.teal);
// Talent chain cards (PRD-009, UIP-004).
await badge('UsersRound', 'badge-users-teal', COLORS.teal);
await badge('UserRoundPlus', 'badge-user-plus-ochre', COLORS.ochre);

await glyph('CircleAlert', 'circle-alert-terra', COLORS.terra);
await glyph('CircleCheck', 'circle-check-teal', COLORS.teal);
await glyph('Repeat', 'repeat-teal', COLORS.teal);
await glyph('Clock3', 'clock-terra', COLORS.terra);
await glyph('ListChecks', 'list-checks-glyph', COLORS.glyph);
await glyph('ListChecks', 'list-checks-ink', COLORS.ink);
await glyph('UserRound', 'user-sub', COLORS.sub);
await glyph('Trash2', 'trash-terra', COLORS.terra);
await glyph('PencilLine', 'pencil-sub', COLORS.sub);
await glyph('UserPlus', 'user-plus-ochre', COLORS.ochre);
await glyph('RotateCcw', 'rotate-teal', COLORS.teal);
await glyph('Copy', 'copy-ink', COLORS.ink);

// 阿麒's avatar, cropped to the face and made round (from the character art in PRD-004).
const source = path.join(process.cwd(), 'docs', '01_product-requirements', 'assets', 'a-qi-v1.webp');
const mask = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240"><circle cx="120" cy="120" r="120"/></svg>');
await sharp(source)
  .extract({ left: 330, top: 120, width: 820, height: 820 })
  .resize(240, 240)
  .composite([{ input: mask, blend: 'dest-in' }])
  .png()
  .toFile(path.join(OUT, 'a-qi-avatar.png'));

console.log('Wrote public/line/a-qi-avatar.png and public/line/icons/*.png');
