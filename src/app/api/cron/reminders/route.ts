import { timingSafeEqual } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { deliverDueReminders } from '@/server/reminders/deliver';
import { deliverSeatingQuestions } from '@/server/a-qi/seating-questions';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

function authorized(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(request.headers.get('authorization') ?? '');
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Vercel Cron, every 10 minutes: private messages for reminders that are due (PRD-008 R3, ARC-011 §6), and the seating run's questions. */
export async function GET(request: NextRequest) {
  if (!authorized(request)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const result = await deliverDueReminders(request.nextUrl.origin);
  // Questions from the Wednesday seating run to the partner who confirms the seat map (weekly-seating skill).
  const seatingQuestions = await deliverSeatingQuestions().catch((error: unknown) => {
    console.error('[cron] seating questions failed', error instanceof Error ? error.message : 'unknown');
    return null;
  });
  return NextResponse.json({ ...result, seatingQuestions });
}
