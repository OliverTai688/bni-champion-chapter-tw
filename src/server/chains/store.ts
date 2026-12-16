import 'server-only';

import { createHash } from 'node:crypto';
import { cache } from 'react';
import { GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { Prisma } from '@prisma/client';
import { extractDashboardData, normalizeDashboardData, type ChainData } from '@/lib/chains/data';
import { prisma } from '@/server/db/prisma';
import { createR2Client, getR2Config } from '@/server/storage/r2-client';
import { logOperation } from '@/server/tbx/log';

/**
 * 長冠軍產業鏈 knowledge (ARC-013). Imported from the dashboard's HTML by a leader on /console/network/import;
 * each import is a new version and the newest is current. Callers check access: the business level is for
 * members, relationships for in-office leaders (getProfileAccess).
 */

export const PHOTO_PURPOSE = 'member_photo';
const MAX_PHOTO_BYTES = 400_000;

function key(value: string) {
  return value.normalize('NFKC').replace(/\s+/g, '').toLowerCase();
}

function namesIn(data: ChainData) {
  const names = new Set<string>();
  for (const card of data.cards) names.add(card.name);
  for (const sub of data.subs) [sub.leader, ...sub.members].forEach((name) => name && !name.startsWith('出缺') && names.add(name));
  for (const group of data.groups) if (group.leader) names.add(group.leader);
  return [...names];
}

async function uploadPhoto(name: string, dataUri: string) {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(dataUri);
  if (!match) return null;
  const body = Buffer.from(match[2], 'base64');
  if (body.byteLength === 0 || body.byteLength > MAX_PHOTO_BYTES) return null;
  const contentType = match[1];
  const config = getR2Config();
  const digest = createHash('sha256').update(body).digest('hex').slice(0, 16);
  const objectKey = `members/photos/${createHash('sha256').update(name).digest('hex').slice(0, 12)}-${digest}.${contentType.split('/')[1]}`;
  await createR2Client(config).send(new PutObjectCommand({ Bucket: config.bucketName, Key: objectKey, Body: body, ContentType: contentType }));
  const asset = await prisma.asset.upsert({
    where: { bucket_key: { bucket: config.bucketName, key: objectKey } },
    create: { provider: 'r2', bucket: config.bucketName, key: objectKey, contentType, byteSize: body.byteLength, visibility: 'private', purpose: PHOTO_PURPOSE },
    update: { contentType, byteSize: body.byteLength },
  });
  return asset.id;
}

/** Reads the dashboard HTML, stores member photos, and saves a new current version. */
export async function importChainDashboard(input: { html: string; fileName: string; importedBy: string }) {
  const { data, photos } = normalizeDashboardData(extractDashboardData(input.html));

  const roster = await prisma.member.findMany({ select: { displayName: true, aliases: true } });
  const known = new Set(roster.flatMap((member) => [member.displayName, ...member.aliases].map(key)));
  const unmatched = namesIn(data).filter((name) => !known.has(key(name)));

  const photoAssets: Record<string, string> = {};
  for (const [name, dataUri] of Object.entries(photos)) {
    const assetId = await uploadPhoto(name, dataUri);
    if (assetId) photoAssets[name] = assetId;
  }

  const latest = await prisma.chainSnapshot.findFirst({ orderBy: { version: 'desc' }, select: { version: true } });
  const snapshot = await prisma.chainSnapshot.create({
    data: {
      version: (latest?.version ?? 0) + 1,
      source: input.fileName.slice(0, 200),
      data: data as unknown as Prisma.InputJsonValue,
      photoAssets,
      unmatched,
      isCurrent: true,
      importedBy: input.importedBy,
    },
  });
  await prisma.chainSnapshot.updateMany({ where: { id: { not: snapshot.id }, isCurrent: true }, data: { isCurrent: false } });
  await logOperation({
    actorRole: 'admin',
    actorName: input.importedBy,
    action: 'chain_dashboard_imported',
    targetType: 'ChainSnapshot',
    targetId: snapshot.id,
    metadata: { version: snapshot.version, members: data.cards.length, subs: data.subs.length, photos: Object.keys(photoAssets).length, unmatched },
  });
  return { snapshot, data, photos: Object.keys(photoAssets).length, unmatched };
}

export interface CurrentChains {
  id: string;
  version: number;
  source: string;
  importedAt: Date;
  importedBy: string;
  data: ChainData;
  photoAssets: Record<string, string>;
  unmatched: string[];
}

/** The current version, once per request. `null` before the first import. */
export const getCurrentChains = cache(async (): Promise<CurrentChains | null> => {
  const row = await prisma.chainSnapshot.findFirst({ where: { isCurrent: true }, orderBy: { version: 'desc' } });
  if (!row) return null;
  const photoAssets = row.photoAssets && typeof row.photoAssets === 'object' && !Array.isArray(row.photoAssets) ? (row.photoAssets as Record<string, string>) : {};
  return {
    id: row.id,
    version: row.version,
    source: row.source,
    importedAt: row.createdAt,
    importedBy: row.importedBy,
    data: row.data as unknown as ChainData,
    photoAssets,
    unmatched: row.unmatched,
  };
});

export function listChainVersions() {
  return prisma.chainSnapshot.findMany({
    orderBy: { version: 'desc' },
    take: 20,
    select: { id: true, version: true, source: true, isCurrent: true, importedBy: true, createdAt: true, unmatched: true },
  });
}

/** Short-lived link to a member photo. Callers check that the viewer is signed in. */
export async function presignMemberPhoto(assetId: string) {
  const asset = await prisma.asset.findUnique({ where: { id: assetId } });
  if (!asset || asset.purpose !== PHOTO_PURPOSE) return null;
  const config = getR2Config();
  return getSignedUrl(createR2Client(config), new GetObjectCommand({ Bucket: asset.bucket, Key: asset.key }), {
    expiresIn: config.presignedUrlTtlSeconds,
  });
}

/** Sub-chain membership for pairing and seating: { memberName: ['A1 品牌主服務鍊', ...] }. */
export async function chainMembership(): Promise<Map<string, string[]> | null> {
  const current = await getCurrentChains();
  if (!current) return null;
  const byName = new Map<string, string[]>();
  for (const sub of current.data.subs) {
    for (const name of [sub.leader, ...sub.members]) {
      if (!name || name.startsWith('出缺')) continue;
      byName.set(name, [...(byName.get(name) ?? []), `${sub.code} ${sub.title}`]);
    }
  }
  return byName;
}

export interface ChainGroupLabel {
  code: string;
  name: string;
}

/**
 * Each member's own 大組 (A–D) from their business card on the current 產業鏈 page, for seat maps
 * (2026-12-16). Not derived from the sub-chains: their member lists leave out the chain leader, and a
 * member in sub-chains of two groups still belongs to one. Only letters and group names: safe for
 * public pages, unlike the rest of the snapshot.
 */
export const getMemberChainGroups = cache(async () => {
  const current = await getCurrentChains().catch(() => null);
  const groupByName = new Map<string, string>();
  for (const card of current?.data.cards ?? []) {
    const group = (card.group ?? '').trim().slice(0, 1).toUpperCase();
    if (/^[A-Z]$/.test(group) && card.name.trim()) groupByName.set(card.name.trim(), group);
  }
  const groups: ChainGroupLabel[] = (current?.data.groups ?? []).map((group) => ({ code: group.code, name: group.name }));
  return { groupByName, groups };
});
