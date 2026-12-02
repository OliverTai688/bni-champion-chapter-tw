import 'server-only';

import { cache } from 'react';
import { cookies } from 'next/headers';
import { ADMIN_ACCESS_COOKIE, verifyAdminAccessToken } from '@/server/admin/admin-access';
import {
  findMemberByEmail,
  findMemberByLine,
  getGoogleIdentity,
  getLineIdentity,
  hasActiveLeadershipTerm,
  type LeaderAccess,
} from '@/server/auth/access';
import { isAllowlistedLeaderEmail } from '@/server/auth/allowlist';

/**
 * Access to partner profiles and the one-to-one workbench (ARC-010 §4, owner's choice 2026-12-02).
 * Stricter than getLeaderAccess(): an open Google sign-in is not enough. Accepted:
 * the admin password, an allowlisted Google e-mail, or a member (Google e-mail or bound LINE)
 * with a current leadership term, 品牌顧問 included.
 */
export const getProfileAccess = cache(async (): Promise<LeaderAccess | null> => {
  const google = await getGoogleIdentity();
  if (google) {
    if (isAllowlistedLeaderEmail(google.email)) return { via: 'google', name: google.name ?? google.email, email: google.email };
    const member = await findMemberByEmail(google.email);
    if (member && (await hasActiveLeadershipTerm(member.id))) {
      return { via: 'google', name: member.displayName, email: google.email };
    }
  }
  const line = await getLineIdentity();
  if (line) {
    const member = await findMemberByLine(line.subject);
    if (member && (await hasActiveLeadershipTerm(member.id))) return { via: 'line', name: member.displayName, email: null };
  }
  const cookieStore = await cookies();
  if (verifyAdminAccessToken(cookieStore.get(ADMIN_ACCESS_COOKIE)?.value)) {
    return { via: 'password', name: '領導團隊', email: null };
  }
  return null;
});

/** For Server Actions and route handlers that read or write profiles. */
export async function requireProfileAccess() {
  const access = await getProfileAccess();
  if (!access) throw new Error('夥伴知識檔只開放給在任的領導團隊。');
  return access;
}
