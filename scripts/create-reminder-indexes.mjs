// Creates the indexes of the two reminder collections (PRD-008, ARC-011 §2) without a full `prisma db push`.
// Only touches Reminder and ReminderDelivery; existing collections are not changed.
// Usage: node scripts/create-reminder-indexes.mjs (--dry-run | --write)
import { PrismaClient } from '@prisma/client';

const write = process.argv.includes('--write');
if (!write && !process.argv.includes('--dry-run')) {
  console.error('Pass --dry-run or --write.');
  process.exit(1);
}

const INDEXES = [
  {
    collection: 'Reminder',
    indexes: [
      { key: { chatId: 1, status: 1 }, name: 'Reminder_chatId_status_idx' },
      { key: { status: 1, nextRemindAt: 1 }, name: 'Reminder_status_nextRemindAt_idx' },
      { key: { assigneeMemberIds: 1 }, name: 'Reminder_assigneeMemberIds_idx' },
      { key: { batchId: 1 }, name: 'Reminder_batchId_idx' },
    ],
  },
  {
    collection: 'ReminderDelivery',
    indexes: [
      { key: { recipient: 1, slotKey: 1 }, name: 'ReminderDelivery_recipient_slotKey_key', unique: true },
      { key: { createdAt: 1 }, name: 'ReminderDelivery_createdAt_idx' },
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
