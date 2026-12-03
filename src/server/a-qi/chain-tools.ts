import 'server-only';

import { stripContacts, type ChainEntry } from '@/lib/a-qi/talent-chain';
import { taipeiDateKey } from '@/lib/tbx/labels';
import { objectSchema, type AgentTool, type AgentToolContext } from '@/server/agent/tools';
import {
  chainForDate,
  upcomingChains,
  recordGuests,
  recordSeatingNote,
  seatingNotesFor,
  updateGuest,
  type ChainSource,
  type GuestFieldChanges,
} from '@/server/a-qi/talent-chain';

/**
 * Talent chain tools for an @阿麒 (PRD-009 R2, R4; ARC-012 §4). Anyone in a group that leaders opened for
 * AI may use them, bound or not (Q4): they only write 阿麒's own notes and the seating memory. Who is
 * talking comes from the server context, never from the model. Schemas are not strict, like the reminder
 * tools: the tools check their input themselves.
 */

function asObject(input: unknown): Record<string, unknown> {
  return input && typeof input === 'object' && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
}

function str(value: unknown, max = 120) {
  return typeof value === 'string' ? stripContacts(value).slice(0, max) : '';
}

function score(value: unknown) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 5 ? value : null;
}

function dateKey(value: unknown) {
  const key = str(value, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(key) ? key : null;
}

function sourceOf(context: AgentToolContext): ChainSource {
  return {
    chatId: context.chatId ?? null,
    messageId: context.lineMessageId ?? null,
    authorName: context.authorName ?? context.memberName ?? context.leaderName ?? null,
    authorMemberId: context.memberId ?? null,
  };
}

const guestProperties = {
  name: { type: 'string', description: '來賓姓名（中文名）。只有英文名就寫英文名' },
  englishName: { type: 'string', description: '英文名，例如 Amy；沒有就空字串' },
  industry: { type: 'string', description: '專業別；有店名或公司就一起寫，例如「餐飲（某某海南雞飯）」；沒說就空字串' },
  referrer: { type: 'string', description: '引薦人／邀約人，照原文（例如「柏詠」）；說「我邀的」就寫說話的人；沒說就空字串' },
  host: { type: 'string', description: '執事，照原文；沒說就空字串' },
  relationIndex: { type: 'integer', description: '關係指數 1–5；沒說給 0' },
  joinIntent: { type: 'integer', description: '加入意願 1–5；沒說給 0' },
  purpose: { type: 'string', description: '來訪目的或尋求合作；沒說就空字串' },
  note: { type: 'string', description: '其他要記的一句話（例如「排在柏詠旁邊」）；沒有就空字串' },
};

function entryOf(row: Record<string, unknown>): ChainEntry | null {
  const guestName = str(row.name, 30);
  if (!guestName) return null;
  const note = str(row.note, 80);
  return {
    line: 0,
    raw: '',
    number: null,
    guestName,
    englishName: str(row.englishName, 30) || null,
    industry: str(row.industry, 60) || null,
    referrer: str(row.referrer, 30) || null,
    relationIndex: score(row.relationIndex),
    joinIntent: score(row.joinIntent),
    purpose: str(row.purpose, 80) || null,
    host: str(row.host, 30) || null,
    notes: note ? [note] : [],
  };
}

const CARD_NOTE = '系統會送出一張接龍卡片，列出來賓；你的回覆會放在卡片標題下，只寫一句（30 字內），不要再列一次名單。';

/**
 * Owner, 2026-12-03: record first with blanks, ask once politely, never chase. The card marks the blanks
 * 「待補」 and they can be filled later through @阿麒 or by posting the guest's line in the chain.
 */
const MISSING_NOTE =
  '有 missing 的來賓已經照樣記下，缺的欄位留空。你那一句（60 字內）禮貌地問一次缺的欄位有沒有確定的資料，例如「還缺關係指數和執事，有確定的再跟我說，不確定也沒關係」。只問這一次：對方沒回、說不確定或不知道，就保持空白，之後不要再追問、提醒或催。對方之後補上時用 update_guest。';

const recordGuestTool: AgentTool = {
  name: 'record_guest',
  description:
    '有人 @阿麒 用自己的話交代來賓時用（例如「幫我接龍 12/17 來賓：某某餐廳 王小美，柏詠邀約，排在柏詠旁邊當執事」）。把來賓寫進那天的人才接龍。例會還沒建立也可以。同一位來賓已經在接龍裡，會更新而不是重複加。照「人才接龍」格式貼的整份接龍，系統已經自動收了，不用再用這個工具；要確認就用 list_chain。',
  strict: false,
  inputSchema: objectSchema({
    eventKey: { type: 'string', description: '例會日期 YYYY-MM-DD。沒寫年份用今天之後最近的那一天；沒說日期就問，不要猜。' },
    guests: { type: 'array', description: '來賓，一位一筆', items: objectSchema(guestProperties) },
  }),
  async run(input, context) {
    const raw = asObject(input);
    const eventKey = dateKey(raw.eventKey);
    if (!eventKey) throw new Error('eventKey 要是 YYYY-MM-DD。');
    if (eventKey < taipeiDateKey()) throw new Error('這一天已經過了，不能再加來賓。');
    const entries = (Array.isArray(raw.guests) ? raw.guests : []).map((row) => entryOf(asObject(row))).filter((entry): entry is ChainEntry => entry !== null).slice(0, 20);
    if (entries.length === 0) throw new Error('沒有來賓姓名。');
    const result = await recordGuests({ eventKey, entries, source: sourceOf(context) });
    const view = await chainForDate(eventKey);
    context.chainCard = { kind: 'added', eventKey, ids: result.noteIds };
    const touched = view.guests.filter((guest) => result.noteIds.includes(guest.id));
    return JSON.stringify({
      eventKey,
      added: result.added,
      updated: result.updated,
      unchanged: result.unchanged,
      referrerConflicts: result.conflicts,
      guests: touched.map((guest) => ({
        number: guest.number,
        name: guest.guestName,
        referrer: guest.referrerMemberName ?? guest.referrer,
        host: guest.hostMemberName ?? guest.host,
        missing: guest.missing,
      })),
      total: view.guests.length,
      meetingCreated: view.hasMeeting,
      note: [
        CARD_NOTE,
        touched.some((guest) => guest.missing.length > 0) ? MISSING_NOTE : null,
        result.conflicts > 0 ? 'referrerConflicts 大於 0 表示這位來賓之前登記的引薦人不同，請在那一句裡問是哪一位。' : null,
      ]
        .filter(Boolean)
        .join(''),
    });
  },
};

const listChainTool: AgentTool = {
  name: 'list_chain',
  description:
    '讀人才接龍：來賓（姓名、專業別、引薦人、執事、關係指數、加入意願、目的）、待確認的、注意事項、這天的座位交代。eventKey 給空字串會列出今天以後所有日期的接龍（今天以前的不列）。有人要看接龍、問「12/10 有幾位來賓」、或你要改來賓前先用它。show: true 會在回覆後送出接龍卡片。',
  strict: false,
  inputSchema: objectSchema({
    eventKey: { type: 'string', description: '例會日期 YYYY-MM-DD；要看今天以後全部的就給空字串' },
    show: { type: 'boolean', description: '對方想看接龍名單時給 true' },
  }),
  async run(input, context) {
    const raw = asObject(input);
    if (!str(raw.eventKey, 10)) {
      const views = await upcomingChains();
      if (raw.show === true) context.chainCard = { kind: 'upcoming' };
      return JSON.stringify({
        from: taipeiDateKey(),
        dates: views.map((view) => ({
          eventKey: view.eventKey,
          meetingCreated: view.hasMeeting,
          guests: view.guests.map((guest) => ({
            number: guest.number,
            name: guest.englishName ? `${guest.guestName} ${guest.englishName}` : guest.guestName,
            industry: guest.industry,
            referrer: guest.referrerMemberName ?? guest.referrer,
            host: guest.hostMemberName ?? guest.host,
            pending: guest.pending,
          })),
        })),
        note: raw.show === true ? CARD_NOTE : '這些是資料；回答時不要整份貼出來，名單請用 show: true 的卡片。',
      });
    }
    const eventKey = dateKey(raw.eventKey);
    if (!eventKey) throw new Error('eventKey 要是 YYYY-MM-DD，或給空字串看今天以後全部。');
    const [view, seating] = await Promise.all([chainForDate(eventKey), seatingNotesFor(eventKey)]);
    if (raw.show === true) context.chainCard = { kind: 'list', eventKey, ids: [] };
    return JSON.stringify({
      eventKey,
      meetingCreated: view.hasMeeting,
      guests: view.guests.map((guest) => ({
        number: guest.number,
        name: guest.englishName ? `${guest.guestName} ${guest.englishName}` : guest.guestName,
        industry: guest.industry,
        referrer: guest.referrerMemberName ?? guest.referrer,
        host: guest.hostMemberName ?? guest.host,
        relationIndex: guest.relationIndex,
        joinIntent: guest.joinIntent,
        purpose: guest.purpose,
        notes: guest.notes,
        pending: guest.pending,
        conflicts: guest.conflicts,
      })),
      notices: view.chain?.footer ?? [],
      seatingNotes: seating.map((note) => ({ text: note.text, by: note.by })),
      note: raw.show === true ? CARD_NOTE : '這些是資料；回答時不要整份貼出來，名單請用 show: true 的卡片。',
    });
  },
};

const updateGuestTool: AgentTool = {
  name: 'update_guest',
  description:
    '修改接龍裡的一位來賓：補或改欄位（update）、改到另一天（move）、取消（cancel）。先用 list_chain 確認是哪一位。只說工具結果裡真的做到的事；ok 是 false 就照 reason 說明。',
  strict: false,
  inputSchema: objectSchema({
    eventKey: { type: 'string', description: '來賓目前在哪一天的接龍 YYYY-MM-DD' },
    guestName: { type: 'string', description: '來賓姓名' },
    action: { type: 'string', enum: ['update', 'move', 'cancel'] },
    moveTo: { type: 'string', description: 'move 時的新日期 YYYY-MM-DD；其他給空字串' },
    ...guestProperties,
    name: { type: 'string', description: '不用填，給空字串' },
  }),
  async run(input, context) {
    const raw = asObject(input);
    const eventKey = dateKey(raw.eventKey);
    if (!eventKey) throw new Error('eventKey 要是 YYYY-MM-DD。');
    const action = raw.action === 'move' || raw.action === 'cancel' ? raw.action : 'update';
    const changes: GuestFieldChanges = {
      industry: str(raw.industry, 60) || undefined,
      referrer: str(raw.referrer, 30) || undefined,
      host: str(raw.host, 30) || undefined,
      purpose: str(raw.purpose, 80) || undefined,
      englishName: str(raw.englishName, 30) || undefined,
      relationIndex: score(raw.relationIndex) ?? undefined,
      joinIntent: score(raw.joinIntent) ?? undefined,
      note: str(raw.note, 80) || null,
    };
    const result = await updateGuest({ eventKey, guestName: str(raw.guestName, 30), action, changes, moveTo: dateKey(raw.moveTo), source: sourceOf(context) });
    if (result.ok) context.chainCard = action === 'cancel' ? { kind: 'list', eventKey, ids: [] } : { kind: 'added', eventKey: result.eventKey, ids: [result.noteId] };
    return JSON.stringify({ ...result, note: result.ok ? CARD_NOTE : '沒有改到任何東西，照 reason 跟對方說。' });
  },
};

const recordSeatingNoteTool: AgentTool = {
  name: 'record_seating_note',
  description:
    '有人交代座位安排時用。只限某一天的（「12/17 王小美排在柏詠旁邊」「來賓五另一邊安排致崴」）給 eventKey；「接下來每週」「以後」這類長期規則，eventKey 給空字串，會記成每週排座位都讀的規則。沒綁定的人交代的也照樣記（擁有者決定）。對方說「更正」時 correction 給 true，會取代他上一條同類的交代。',
  strict: false,
  inputSchema: objectSchema({
    eventKey: { type: 'string', description: '只限某一天就給 YYYY-MM-DD；長期規則給空字串' },
    text: { type: 'string', description: '要記的安排，一句話，寫全名，例如「新夥伴陳建業每週排在邱柏瀚旁邊」' },
    subjects: { type: 'array', items: { type: 'string' }, description: '這條安排提到的人（會員或來賓）' },
    correction: { type: 'boolean', description: '對方在更正自己剛才的交代時給 true' },
  }),
  async run(input, context) {
    const raw = asObject(input);
    const eventKeyText = str(raw.eventKey, 10);
    const eventKey = eventKeyText ? dateKey(eventKeyText) : null;
    if (eventKeyText && !eventKey) throw new Error('eventKey 要是 YYYY-MM-DD，長期規則給空字串。');
    const subjects = Array.isArray(raw.subjects) ? raw.subjects.map((item) => str(item, 30)).filter(Boolean).slice(0, 8) : [];
    const result = await recordSeatingNote({
      eventKey,
      text: str(raw.text, 200),
      subjects,
      correction: raw.correction === true,
      source: sourceOf(context),
      threadPostId: context.threadPostId ?? context.sourcePostId ?? null,
    });
    const unbound = Boolean(context.lineUserId) && !context.memberId;
    if (result.saved && unbound) context.bindingHint = true;
    return JSON.stringify({
      ...result,
      note: [
        result.kind === 'standing' ? '長期規則：之後每週排座位都會照做，幹部可以到記憶頁修改或刪除。' : '這一天的座位安排，排那天的草稿時會讀到。',
        '回覆一兩句說你記了什麼；replaced 有值就說取代了哪一條。',
        unbound ? '對方還沒綁定姓名：系統會在你的回覆最後自動附上綁定連結，你不用寫。' : null,
      ]
        .filter(Boolean)
        .join(''),
    });
  },
};

export const CHAIN_TOOLS: AgentTool[] = [recordGuestTool, listChainTool, updateGuestTool, recordSeatingNoteTool];
