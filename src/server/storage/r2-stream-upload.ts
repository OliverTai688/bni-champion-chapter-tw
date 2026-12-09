import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  PutObjectCommand,
  UploadPartCommand,
  type CompletedPart,
} from '@aws-sdk/client-s3';

/**
 * Streams a download into R2 without holding the whole file in memory (PLN-010 DK-004).
 * Weekly-deck submissions reach 135 MB and the base deck 330 MB, too big to buffer in a function.
 *
 * R2 needs every part except the last to be the same size (at least 5 MiB), so the stream is cut
 * into exact PART_BYTES pieces. A file that fits in one part is sent with a plain PutObject.
 *
 * No `server-only` here: the module holds no secrets (the caller passes the client), and
 * scripts/test-r2-stream-upload.mjs loads it directly.
 */

export const PART_BYTES = 8 * 1024 * 1024;

/** The part of S3Client this needs, so tests can pass a fake. */
export interface S3Sender {
  send(command: unknown): Promise<unknown>;
}

export interface StreamUploadInput {
  client: S3Sender;
  bucket: string;
  key: string;
  contentType: string;
  body: ReadableStream<Uint8Array>;
  /** Stop and remove what was uploaded once the stream passes this many bytes. */
  maxBytes: number;
  partBytes?: number;
}

export type StreamUploadResult = { stored: true; size: number } | { stored: false; tooLarge: true; size: number };

export async function uploadStreamToR2(input: StreamUploadInput): Promise<StreamUploadResult> {
  const { client, bucket, key, contentType, body, maxBytes } = input;
  const partBytes = input.partBytes ?? PART_BYTES;
  const reader = body.getReader();

  let pending: Buffer[] = [];
  let pendingBytes = 0;
  let total = 0;
  let uploadId: string | null = null;
  const parts: CompletedPart[] = [];

  const abort = async () => {
    if (!uploadId) return;
    const id = uploadId;
    uploadId = null;
    await client.send(new AbortMultipartUploadCommand({ Bucket: bucket, Key: key, UploadId: id })).catch(() => undefined);
  };

  const sendPart = async (data: Buffer) => {
    if (!uploadId) {
      const created = (await client.send(
        new CreateMultipartUploadCommand({ Bucket: bucket, Key: key, ContentType: contentType }),
      )) as { UploadId?: string };
      if (!created.UploadId) throw new Error('R2 did not return an upload id');
      uploadId = created.UploadId;
    }
    const PartNumber = parts.length + 1;
    const uploaded = (await client.send(
      new UploadPartCommand({ Bucket: bucket, Key: key, UploadId: uploadId, PartNumber, Body: data, ContentLength: data.byteLength }),
    )) as { ETag?: string };
    parts.push({ PartNumber, ETag: uploaded.ETag });
  };

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        await abort();
        return { stored: false, tooLarge: true, size: total };
      }
      pending.push(Buffer.from(value.buffer, value.byteOffset, value.byteLength));
      pendingBytes += value.byteLength;
      // Keep one full part back until more data arrives, so the last part is never empty.
      while (pendingBytes > partBytes) {
        const joined = Buffer.concat(pending, pendingBytes);
        await sendPart(joined.subarray(0, partBytes));
        const rest = joined.subarray(partBytes);
        pending = [rest];
        pendingBytes = rest.byteLength;
      }
    }

    const last = Buffer.concat(pending, pendingBytes);
    if (!uploadId) {
      await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: last, ContentType: contentType }));
      return { stored: true, size: total };
    }
    await sendPart(last);
    await client.send(
      new CompleteMultipartUploadCommand({ Bucket: bucket, Key: key, UploadId: uploadId, MultipartUpload: { Parts: parts } }),
    );
    uploadId = null;
    return { stored: true, size: total };
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    await abort();
    throw error;
  }
}
