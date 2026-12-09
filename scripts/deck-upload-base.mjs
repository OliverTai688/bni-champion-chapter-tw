// Uploads a finished weekly deck from this computer to R2 and makes it the base of the next assembly
// (PLN-010 DK-008). For the first week, or when the final deck is larger than LINE files 阿麒 stores.
// Usage: node --env-file=.env scripts/deck-upload-base.mjs <deck.pptx> --event YYYY-MM-DD (--dry-run | --write)
// Writes one R2 object under deck-bases/ and one DeckBase row in the database DATABASE_URL points at.
import { createReadStream, statSync } from 'node:fs';
import { basename } from 'node:path';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { S3Client } from '@aws-sdk/client-s3';
import { PrismaClient } from '@prisma/client';
import { uploadStreamToR2 } from '../src/server/storage/r2-stream-upload.ts';

const args = process.argv.slice(2);
const file = args.find((arg) => !arg.startsWith('--') && arg !== args[args.indexOf('--event') + 1]);
const eventKey = args[args.indexOf('--event') + 1];
const write = args.includes('--write');
if (!file || !/^\d{4}-\d{2}-\d{2}$/.test(eventKey ?? '') || (!write && !args.includes('--dry-run'))) {
  console.error('Usage: node --env-file=.env scripts/deck-upload-base.mjs <deck.pptx> --event YYYY-MM-DD (--dry-run | --write)');
  process.exit(1);
}
if (!file.toLowerCase().endsWith('.pptx')) {
  console.error('The base must be a .pptx file.');
  process.exit(1);
}

const size = statSync(file).size;
const bucket = process.env.R2_BUCKET_NAME;
const key = `deck-bases/${eventKey}/${randomUUID()}.pptx`;
console.log(`${basename(file)}: ${(size / 1024 / 1024).toFixed(1)} MB → ${bucket}/${key} (meeting ${eventKey})`);
if (!write) {
  console.log('Dry run: nothing uploaded. Pass --write to upload and set it as the base.');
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

const prisma = new PrismaClient();
try {
  await prisma.deckBase.updateMany({ where: { isCurrent: true }, data: { isCurrent: false } });
  const base = await prisma.deckBase.create({
    data: { eventKey, bucket, key, fileName: basename(file), bytes: uploaded.size, source: 'upload', buildId: null, isCurrent: true, createdBy: 'scripts/deck-upload-base' },
  });
  console.log(`DeckBase ${base.id} is now the base.`);
} finally {
  await prisma.$disconnect();
}
