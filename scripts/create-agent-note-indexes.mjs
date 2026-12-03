// Creates the indexes of the AgentNote collection (PRD-009, ARC-012 §2) without a full `prisma db push`.
// Only touches AgentNote; existing collections are not changed. MongoDB creates the collection with the first index.
// Usage: node scripts/create-agent-note-indexes.mjs (--dry-run | --write)
import { PrismaClient } from '@prisma/client';

const write = process.argv.includes('--write');
if (!write && !process.argv.includes('--dry-run')) {
  console.error('Pass --dry-run or --write.');
  process.exit(1);
}

const INDEXES = [
  {
    collection: 'AgentNote',
    indexes: [
      { key: { kind: 1, eventKey: 1, status: 1 }, name: 'AgentNote_kind_eventKey_status_idx' },
      { key: { subjectKey: 1 }, name: 'AgentNote_subjectKey_idx' },
      { key: { sessionId: 1 }, name: 'AgentNote_sessionId_idx' },
      { key: { sourceMessageIds: 1 }, name: 'AgentNote_sourceMessageIds_idx' },
    ],
  },
];

const prisma = new PrismaClient();
try {
  for (const { collection, indexes } of INDEXES) {
    console.log(`${collection}: ${indexes.map((index) => index.name).join(', ')}`);
    if (write) {
      const result = await prisma.$runCommandRaw({ createIndexes: collection, indexes });
      console.log(`  ok=${result.ok} before=${result.numIndexesBefore ?? '-'} after=${result.numIndexesAfter ?? '-'}`);
    }
  }
  if (!write) console.log('Dry run: nothing written.');
} finally {
  await prisma.$disconnect();
}
