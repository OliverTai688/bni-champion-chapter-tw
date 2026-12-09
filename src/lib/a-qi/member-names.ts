// Matches how the LINE groups write a partner's name ("又帆", "Mecco", "小樹", "志誠哥", "陳宜均") to a
// chapter member (PRD-009 R1, ARC-012 §3). Pure module, tested by scripts/test-talent-chain.mjs.
// Only a single, unambiguous match counts; anything else stays as the text people wrote.

export interface RosterMember {
  id: string;
  displayName: string;
  aliases: string[];
}

/**
 * Names the groups use that are not in Member.aliases (taken from LINE display names, 2026-12).
 * Keys are lower case. Add here only names the owner or the roster confirms.
 */
export const CHAPTER_NICKNAMES: Record<string, string> = {
  mecco: '張媁淇',
  mina: '陳宜均',
  小樹: '蘇冠霖',
  wade: '王致崴',
  jerry: '邱柏瀚',
  ray: '陳泓睿',
  kevin: '陳志誠',
  teddy: '叢晧日',
  david: '黃子宜',
  esmé: '林家均',
  esme: '林家均',
  yin: '蘇子茵',
  // LINE names in 資訊組's duty posts; the owner confirmed them 2026-12-09.
  johnson: '林子晏',
  max: '韓政諺',
};

/** Words people add after a name: 志誠哥, 孟婷姐, 道元老師. */
const HONORIFICS = /(哥|姐|姊|老師|大哥|大姐|總|導師|副導師|主導師)$/;

function normalize(value: string) {
  return value
    .normalize('NFKC')
    .replace(/^@+/, '')
    .replace(/[\s()（）]/g, '')
    .toLowerCase();
}

/** The given name the groups use for a three-character Chinese name: 古又帆 → 又帆. */
function givenName(displayName: string) {
  return /^[㐀-鿿]{3}$/.test(displayName) ? displayName.slice(1) : null;
}

export function matchMemberName(text: string | null | undefined, roster: RosterMember[]): RosterMember | null {
  if (!text) return null;
  const tries = [normalize(text)];
  const withoutTitle = tries[0].replace(HONORIFICS, '');
  if (withoutTitle !== tries[0] && withoutTitle.length >= 2) tries.push(withoutTitle);

  for (const name of tries) {
    if (!name) continue;
    const exact = roster.filter(
      (member) => normalize(member.displayName) === name || member.aliases.some((alias) => normalize(alias) === name),
    );
    if (exact.length === 1) return exact[0];
    if (exact.length > 1) return null;

    const nickname = CHAPTER_NICKNAMES[name];
    if (nickname) return roster.find((member) => member.displayName === nickname) ?? null;

    const byGiven = roster.filter((member) => givenName(member.displayName) === name);
    if (byGiven.length === 1) return byGiven[0];
    if (byGiven.length > 1) return null;

    // A LINE display name that contains the member's full name: "kevin陳志誠", "一David黃子宜一".
    if (name.length >= 3) {
      const inside = roster.filter((member) => member.displayName.length >= 3 && name.includes(normalize(member.displayName)));
      if (inside.length === 1) return inside[0];
    }
  }
  return null;
}
