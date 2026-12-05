import { NextResponse } from 'next/server';
import { presignMemberPhoto } from '@/server/chains/store';
import { isObjectId } from '@/server/tbx/action';
import { getViewer } from '@/server/tbx/viewer';

/** Member photos (ARC-013): only for signed-in members and leaders, through a short-lived R2 link. */
export async function GET(_request: Request, { params }: { params: Promise<{ assetId: string }> }) {
  const viewer = await getViewer();
  if (!viewer.member && !viewer.leader) return new NextResponse(null, { status: 401 });
  const { assetId } = await params;
  if (!isObjectId(assetId)) return new NextResponse(null, { status: 404 });
  const url = await presignMemberPhoto(assetId);
  if (!url) return new NextResponse(null, { status: 404 });
  return NextResponse.redirect(url, { status: 302, headers: { 'Cache-Control': 'private, max-age=600' } });
}
