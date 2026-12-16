// Adds another downloadable version of a finished weekly deck to its progress page, e.g. the deck with the
// 1080p original of a video LINE shrank to 720p, or the smaller copy for a build made before shrink.py.
//
// Usage:
//   node --env-file=.env scripts/deck-add-version.mjs <buildId> <deck.pptx> --small (--dry-run | --write)
//   node --env-file=.env scripts/deck-add-version.mjs <buildId> <deck.pptx> --name 1080p --label "1080p 影片版" \
//     --detail "第 58 頁換成影片原檔（1920×1080）" (--dry-run | --write)
//
// --small uploads deck-builds/<id>/output-small.pptx and sets result.smallBytes (the 檔案大小優化 box).
// --name uploads deck-builds/<id>/output-<name>.pptx and adds it to result.extras; the download is named
// 第24屆YYYYMMDD_<name>.pptx. Writes one R2 object and updates one DeckBuild in the database DATABASE_URL points at.
import { createReadStream, statSync } from 'node:fs';
import { basename } from 'node:path';
import { Readable } from 'node:stream';
import { S3Client } from '@aws-sdk/client-s3';
import { PrismaClient } from '@prisma/client';
import { uploadStreamToR2 } from '../src/server/storage/r2-stream-upload.ts';

const args = process.argv.slice(2);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const valued = new Set(['--name', '--label', '--detail'].flatMap((name) => (args.includes(name) ? [args[args.indexOf(name) + 1]] : [])));
const [buildId, file] = args.filter((arg) => !arg.startsWith('--') && !valued.has(arg));
const small = args.includes('--small');
const name = option('--name');
const write = args.includes('--write');
const usage = 'Usage: node --env-file=.env scripts/deck-add-version.mjs <buildId> <deck.pptx> (--small | --name x --label "…" --detail "…") (--dry-run | --write)';
if (!/^[a-f0-9]{24}$/.test(buildId ?? '') || !file?.toLowerCase().endsWith('.pptx') || small === Boolean(name) || (!write && !args.includes('--dry-run'))) {
  console.error(usage);
  process.exit(1);
}
if (name && (!/^[a-z0-9-]{1,30}$/.test(name) || !option('--label'))) {
  console.error('--name is lowercase letters, digits and dashes; --label is required with --name.');
  process.exit(1);
}

const prisma = new PrismaClient();
try {
  const build = await prisma.deckBuild.findUnique({ where: { id: buildId } });
  if (!build || build.status !== 'done') throw new Error('No finished build with that id.');
  const size = statSync(file).size;
  const objectName = small ? 'output-small.pptx' : `output-${name}.pptx`;
  const key = `deck-builds/${build.id}/${objectName}`;
  const bucket = process.env.R2_BUCKET_NAME;
  console.log(`${basename(file)}: ${(size / 1024 / 1024).toFixed(1)} MB → ${bucket}/${key} (build for ${build.eventKey})`);
  if (!write) {
    console.log('Dry run: nothing uploaded. Pass --write to upload and show it on the progress page.');
    process.exit(0);
  }

  const client = new S3Client({
    region: 'auto',
    endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: process.env.R2_ACCESS_KEY_ID, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY },
  });
  const started = Date.now();
  const uploaded = await uploadStreamToR2({
    client,
    bucket,
    key,
    contentType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    body: Readable.toWeb(createReadStream(file)),
    maxBytes: 1024 * 1024 * 1024,
    partBytes: 16 * 1024 * 1024,
  });
  if (!uploaded.stored) throw new Error('upload refused');
  console.log(`Uploaded in ${Math.round((Date.now() - started) / 1000)} s.`);

  const result = { ...(build.result ?? {}) };
  if (small) {
    result.smallBytes = uploaded.size;
  } else {
    const extras = (result.extras ?? []).filter((extra) => extra.file !== objectName);
    extras.push({ file: objectName, label: option('--label').slice(0, 40), detail: (option('--detail') ?? '').slice(0, 200), suffix: name, bytes: uploaded.size });
    result.extras = extras;
  }
  await prisma.deckBuild.update({ where: { id: build.id }, data: { result } });
  console.log(`DeckBuild ${build.id}: ${small ? 'smaller copy' : `version "${option('--label')}"`} added.`);
} finally {
  await prisma.$disconnect();
}
