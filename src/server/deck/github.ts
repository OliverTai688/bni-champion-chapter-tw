import 'server-only';

import { createPublicKey, verify, type JsonWebKey } from 'node:crypto';

/**
 * The weekly deck runs on GitHub Actions (.github/workflows/weekly-deck.yml, PLN-010 DK-005).
 * The site starts a stage with workflow_dispatch; the runner reports back with a GitHub OIDC token,
 * so the callback needs no shared secret.
 */

const DEFAULT_REPO = 'OliverTai688/bni-champion-chapter-tw';
const WORKFLOW_FILE = 'weekly-deck.yml';
const WORKFLOW_REF = 'main';
const ISSUER = 'https://token.actions.githubusercontent.com';
export const CALLBACK_AUDIENCE = 'take-seat-weekly-deck';

export type DeckStage = 'inventory' | 'assemble';

function repo() {
  return process.env.GITHUB_DECK_REPO?.trim() || DEFAULT_REPO;
}

function dispatchToken() {
  return process.env.GITHUB_DECK_TOKEN?.trim() || null;
}

export function isDeckRunnerConfigured() {
  return Boolean(dispatchToken());
}

export function actionsPageUrl() {
  return `https://github.com/${repo()}/actions/workflows/${WORKFLOW_FILE}`;
}

/** Starts one stage. The token (fine-grained, Actions: write on this repo only) never leaves the server. */
export async function dispatchDeckStage(buildId: string, stage: DeckStage) {
  const token = dispatchToken();
  if (!token) throw new Error('網站還沒設定 GITHUB_DECK_TOKEN，沒辦法啟動組裝。');
  const response = await fetch(`https://api.github.com/repos/${repo()}/actions/workflows/${WORKFLOW_FILE}/dispatches`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ ref: WORKFLOW_REF, inputs: { build_id: buildId, stage } }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    // The body names the problem (bad token, workflow not on main); it never contains the token.
    const detail = (await response.text().catch(() => '')).slice(0, 200);
    throw new Error(`GitHub 沒有接受組裝請求（${response.status}）${detail ? `：${detail}` : ''}`);
  }
}

let jwksCache: { keys: Array<JsonWebKey & { kid?: string }>; at: number } | null = null;

async function signingKey(kid: string) {
  const fresh = jwksCache && Date.now() - jwksCache.at < 60 * 60 * 1000;
  if (!fresh || !jwksCache?.keys.some((key) => key.kid === kid)) {
    const response = await fetch(`${ISSUER}/.well-known/jwks`, { signal: AbortSignal.timeout(10_000) });
    if (!response.ok) throw new Error('cannot load GitHub signing keys');
    const body = (await response.json()) as { keys?: Array<JsonWebKey & { kid?: string }> };
    jwksCache = { keys: body.keys ?? [], at: Date.now() };
  }
  const jwk = jwksCache?.keys.find((key) => key.kid === kid);
  return jwk ? createPublicKey({ key: jwk, format: 'jwk' }) : null;
}

function decodePart(part: string) {
  return JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as Record<string, unknown>;
}

/**
 * True when the token is a GitHub Actions OIDC token for this repository's weekly-deck workflow on main,
 * minted for our audience and not expired.
 */
export async function verifyRunnerToken(token: string | null) {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  try {
    const header = decodePart(parts[0]);
    const claims = decodePart(parts[1]);
    if (header.alg !== 'RS256' || typeof header.kid !== 'string') return false;
    const key = await signingKey(header.kid);
    if (!key) return false;
    const signed = verify('RSA-SHA256', Buffer.from(`${parts[0]}.${parts[1]}`), key, Buffer.from(parts[2], 'base64url'));
    if (!signed) return false;
    const now = Math.floor(Date.now() / 1000);
    const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    return (
      claims.iss === ISSUER &&
      audience.includes(CALLBACK_AUDIENCE) &&
      typeof claims.exp === 'number' &&
      claims.exp > now - 60 &&
      (typeof claims.nbf !== 'number' || claims.nbf <= now + 60) &&
      claims.repository === repo() &&
      claims.ref === `refs/heads/${WORKFLOW_REF}` &&
      claims.workflow_ref === `${repo()}/.github/workflows/${WORKFLOW_FILE}@refs/heads/${WORKFLOW_REF}`
    );
  } catch {
    return false;
  }
}
