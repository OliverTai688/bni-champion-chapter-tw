/**
 * LINE's in-app browser (which also hosts LIFF pages) puts `Line/<version>` in its user agent.
 * Google refuses OAuth inside embedded browsers, so pages hide Google sign-in there.
 */
export function isLineInAppBrowser(userAgent: string | null | undefined) {
  return Boolean(userAgent && /\bLine\/\d/i.test(userAgent));
}

/** Set at build time; empty means LIFF auto-login is off. */
export const LIFF_ID = process.env.NEXT_PUBLIC_LIFF_ID ?? '';

/** 阿麒's add-friend link (basic ID @354afrmf). The 1:1 chat has the rich menu with LIFF check-in. */
export const A_QI_ADD_FRIEND_URL = 'https://line.me/R/ti/p/@354afrmf';
