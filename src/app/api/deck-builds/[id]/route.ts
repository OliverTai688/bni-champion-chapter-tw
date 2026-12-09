import { isActiveStatus } from '@/lib/a-qi/deck-recipe';
import { canSeeDeckBuild, syncDeckBuild } from '@/server/deck/builds';
import { prisma } from '@/server/db/prisma';
import { getViewer } from '@/server/tbx/viewer';

// The progress page polls this (PRD-007 R10). A stage whose callback was lost is picked up here, so it
// may run 阿麒's next step inside this request.
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 300;

export async function GET(_request: Request, context: RouteContext<'/api/deck-builds/[id]'>) {
  const { id } = await context.params;
  if (!/^[a-f0-9]{24}$/.test(id)) return Response.json({ error: 'not_found' }, { status: 404 });
  const found = await prisma.deckBuild.findUnique({ where: { id }, select: { chatId: true, requestedById: true, reviewerMemberId: true } });
  if (!found || !(await canSeeDeckBuild(found, await getViewer()))) return Response.json({ error: 'not_found' }, { status: 404 });
  const build = await syncDeckBuild(id);
  if (!build) return Response.json({ error: 'not_found' }, { status: 404 });
  return Response.json({ status: build.status, active: isActiveStatus(build.status), updatedAt: build.updatedAt.toISOString() });
}
