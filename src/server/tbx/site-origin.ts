import 'server-only';

import { headers } from 'next/headers';

/** This request's site origin (e.g. https://example.com), for absolute links in answers read on the website. */
export async function requestOrigin() {
  const list = await headers();
  const host = list.get('x-forwarded-host') ?? list.get('host');
  if (!host) return null;
  const proto = list.get('x-forwarded-proto') ?? (host.startsWith('localhost') || host.startsWith('127.0.0.1') ? 'http' : 'https');
  return `${proto.split(',')[0].trim()}://${host.split(',')[0].trim()}`;
}
