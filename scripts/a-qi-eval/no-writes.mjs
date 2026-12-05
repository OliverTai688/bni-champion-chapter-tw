// Replaces every Prisma write with an in-memory fake, so the eval can run the real tools against the
// database in .env without changing it. Raw commands and transactions throw. Call before any tool runs.
import { randomBytes } from 'node:crypto';

const WRITE_METHODS = ['create', 'createMany', 'createManyAndReturn', 'update', 'updateMany', 'updateManyAndReturn', 'upsert', 'delete', 'deleteMany'];

export function blockWrites(prisma, modelNames) {
  const log = [];
  for (const model of modelNames) {
    const key = model[0].toLowerCase() + model.slice(1);
    const delegate = prisma[key];
    for (const method of WRITE_METHODS) {
      delegate[method] = async (args = {}) => {
        log.push({ model: key, method, args });
        if (method === 'create' || method === 'upsert') {
          const now = new Date();
          return { id: randomBytes(12).toString('hex'), createdAt: now, updatedAt: now, ...(args.data ?? args.create ?? {}) };
        }
        if (method === 'update') return { id: args.where?.id ?? null, ...(args.data ?? {}) };
        if (method === 'delete') return { id: args.where?.id ?? null };
        return { count: 1 };
      };
    }
    if (prisma[key][WRITE_METHODS[0]] !== delegate[WRITE_METHODS[0]]) throw new Error(`could not block writes on ${key}`);
  }
  for (const method of ['$transaction', '$executeRaw', '$executeRawUnsafe', '$runCommandRaw']) {
    prisma[method] = async () => {
      throw new Error(`${method} is blocked in the eval`);
    };
  }
  return log;
}
