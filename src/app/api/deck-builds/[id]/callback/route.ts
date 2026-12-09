import { handleStageResult } from '@/server/deck/builds';
import { verifyRunnerToken } from '@/server/deck/github';

// GitHub Actions reports a finished stage here (PLN-010 DK-006). The token is the runner's GitHub OIDC
// token for our audience; nothing else is trusted. 阿麒 writes the 組裝清單 inside this request,
// because signing in to Claude needs a live request.
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 300;

export async function POST(request: Request, context: RouteContext<'/api/deck-builds/[id]/callback'>) {
  const { id } = await context.params;
  const header = request.headers.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : null;
  if (!(await verifyRunnerToken(token))) return Response.json({ error: 'unauthorized' }, { status: 401 });

  const body = (await request.json().catch(() => null)) as { buildId?: unknown; stage?: unknown } | null;
  const stage = body?.stage;
  if (!/^[a-f0-9]{24}$/.test(id) || body?.buildId !== id || (stage !== 'inventory' && stage !== 'assemble')) {
    return Response.json({ error: 'invalid_body' }, { status: 400 });
  }
  const handled = await handleStageResult(id, stage);
  return Response.json({ ok: true, handled });
}
