// Tests for src/server/storage/r2-stream-upload.ts (PLN-010 DK-004). LINE files up to 200 MB stream
// into R2 in parts; R2 rejects uploads whose parts (except the last) differ in size, so the fake
// client below checks that rule and puts the parts back together to compare bytes.
// Run: pnpm run test:r2-stream-upload (Node 24 strips the TypeScript types).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { uploadStreamToR2 } from '../src/server/storage/r2-stream-upload.ts';

const PART = 1024; // small parts keep the test fast; the code uses 8 MiB in production

function fakeR2() {
  const calls = [];
  const uploads = new Map();
  const objects = new Map();
  let nextId = 1;
  return {
    calls,
    objects,
    uploads,
    async send(command) {
      const name = command.constructor.name;
      const input = command.input;
      calls.push(name);
      if (name === 'PutObjectCommand') {
        objects.set(input.Key, Buffer.from(input.Body));
        return {};
      }
      if (name === 'CreateMultipartUploadCommand') {
        const id = `u${nextId++}`;
        uploads.set(id, { key: input.Key, parts: new Map(), aborted: false });
        return { UploadId: id };
      }
      if (name === 'UploadPartCommand') {
        const upload = uploads.get(input.UploadId);
        assert.ok(upload && !upload.aborted, 'part sent to a live upload');
        assert.equal(input.ContentLength, input.Body.byteLength);
        upload.parts.set(input.PartNumber, Buffer.from(input.Body));
        return { ETag: `"e${input.PartNumber}"` };
      }
      if (name === 'CompleteMultipartUploadCommand') {
        const upload = uploads.get(input.UploadId);
        const listed = input.MultipartUpload.Parts;
        const bodies = listed.map((part, index) => {
          assert.equal(part.PartNumber, index + 1);
          assert.equal(part.ETag, `"e${part.PartNumber}"`);
          return upload.parts.get(part.PartNumber);
        });
        const size = bodies[0].byteLength;
        bodies.slice(0, -1).forEach((body) => assert.equal(body.byteLength, size, 'R2: all parts but the last are the same size'));
        assert.ok(bodies.at(-1).byteLength > 0, 'last part is not empty');
        objects.set(upload.key, Buffer.concat(bodies));
        uploads.delete(input.UploadId);
        return {};
      }
      if (name === 'AbortMultipartUploadCommand') {
        uploads.get(input.UploadId).aborted = true;
        return {};
      }
      throw new Error(`unexpected ${name}`);
    },
  };
}

function bytes(length, seed = 7) {
  const out = Buffer.alloc(length);
  for (let i = 0; i < length; i += 1) out[i] = (i * 31 + seed) % 251;
  return out;
}

/** A stream that hands out `data` in uneven chunks, like a network download. */
function streamOf(data, chunkSizes = [300, 1500, 77, 4096, 1]) {
  let offset = 0;
  let turn = 0;
  return new ReadableStream({
    pull(controller) {
      if (offset >= data.length) return controller.close();
      const size = chunkSizes[turn++ % chunkSizes.length];
      controller.enqueue(new Uint8Array(data.subarray(offset, offset + size)));
      offset += size;
    },
  });
}

async function upload(client, data, extra = {}) {
  return uploadStreamToR2({
    client,
    bucket: 'b',
    key: 'k',
    contentType: 'application/octet-stream',
    body: streamOf(data),
    maxBytes: 100 * PART,
    partBytes: PART,
    ...extra,
  });
}

test('a file that fits in one part is a single PutObject', async () => {
  const client = fakeR2();
  const data = bytes(PART);
  assert.deepEqual(await upload(client, data), { stored: true, size: PART });
  assert.deepEqual(client.calls, ['PutObjectCommand']);
  assert.ok(client.objects.get('k').equals(data));
});

test('an empty file is stored as an empty object', async () => {
  const client = fakeR2();
  assert.deepEqual(await upload(client, Buffer.alloc(0)), { stored: true, size: 0 });
  assert.equal(client.objects.get('k').byteLength, 0);
});

for (const length of [PART + 1, 2 * PART, 2 * PART + 1, 7 * PART + 333, 10 * PART]) {
  test(`${length} bytes go up in equal parts and come back identical`, async () => {
    const client = fakeR2();
    const data = bytes(length, length);
    assert.deepEqual(await upload(client, data), { stored: true, size: length });
    assert.equal(client.calls[0], 'CreateMultipartUploadCommand');
    assert.equal(client.calls.at(-1), 'CompleteMultipartUploadCommand');
    assert.equal(client.calls.filter((name) => name === 'UploadPartCommand').length, Math.ceil(length / PART));
    assert.ok(client.objects.get('k').equals(data));
  });
}

test('a file over the limit is stopped and the parts already sent are aborted', async () => {
  const client = fakeR2();
  const result = await upload(client, bytes(5 * PART), { maxBytes: 3 * PART });
  assert.equal(result.stored, false);
  assert.equal(result.tooLarge, true);
  assert.ok(result.size > 3 * PART);
  assert.ok(client.calls.includes('AbortMultipartUploadCommand'));
  assert.ok(!client.calls.includes('CompleteMultipartUploadCommand'));
  assert.equal(client.objects.size, 0);
});

test('a download that breaks halfway aborts the upload and throws', async () => {
  const client = fakeR2();
  let sent = 0;
  const body = new ReadableStream({
    pull(controller) {
      if (sent >= 3 * PART) return controller.error(new Error('connection reset'));
      controller.enqueue(new Uint8Array(bytes(PART / 2)));
      sent += PART / 2;
    },
  });
  await assert.rejects(upload(client, Buffer.alloc(0), { body }), /connection reset/);
  assert.ok(client.calls.includes('AbortMultipartUploadCommand'));
  assert.equal(client.objects.size, 0);
});

test('the default part size meets R2’s 5 MiB minimum', async () => {
  const { PART_BYTES } = await import('../src/server/storage/r2-stream-upload.ts');
  assert.ok(PART_BYTES >= 5 * 1024 * 1024);
});
