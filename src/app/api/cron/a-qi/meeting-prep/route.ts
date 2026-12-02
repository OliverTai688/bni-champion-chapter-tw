import { timingSafeEqual } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { getOpenSeatDraft } from '@/server/a-qi/drafts';
import { runMeetingPrep, tomorrowsMeeting } from '@/server/a-qi/meeting-prep';

// 阿麒 drafts the seat map within the request (Claude sign-in needs a live request's OIDC token).
export const maxDuration = 300;
export const dynamic = 'force-dynamic';

function authorized(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(request.headers.get('authorization') ?? '');
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Vercel Cron, daily 10:00 UTC (18:00 Taipei): draft tomorrow's seat map (ARC-009 §5.2, §5.4). */
export async function GET(request: NextRequest) {
  if (!authorized(request)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const meeting = await tomorrowsMeeting();
  if (!meeting) return NextResponse.json({ skipped: 'no meeting tomorrow' });
  // A leader may already have asked for a draft today; do not redo it.
  const open = await getOpenSeatDraft(meeting.id);
  if (open && Date.now() - open.createdAt.getTime() < 12 * 60 * 60 * 1000) {
    return NextResponse.json({ skipped: 'recent draft exists', eventKey: meeting.weekId, version: open.version });
  }
  const result = await runMeetingPrep({ eventKey: meeting.weekId, trigger: 'cron' });
  return NextResponse.json({ eventKey: meeting.weekId, status: result.status });
}
