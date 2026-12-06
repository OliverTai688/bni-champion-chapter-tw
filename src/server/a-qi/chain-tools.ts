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
  host: {
    type: 'string',
    description:
      '執事：已經指定陪這位來賓的夥伴，照原文寫名字。「排在柏詠旁邊（執事）」「柏詠當執事」「執事：柏詠」「柏詠執事」都表示柏詠是執事，填「柏詠」。這欄是已經決定的人，不是「還需要安排執事」；沒說就空字串',
  },
  relationIndex: { type: 'integer', description: '關係指數 1–5；沒說給 0' },
  joinIntent: { type: 'integer', description: '加入意願 1–5；沒說給 0' },
  purpose: { type: 'string', description: '來訪目的或尋求合作；沒說就空字串' },
  note: { type: 'string', description: '其他要記的一句話；座位要求寫在 seating，不寫在這裡；沒有就空字串' },
};

/** Only for record_guest: the server turns it into that day's seating note, so no second tool call is needed. */
const seatingProperty = {
  seating: {
    type: 'string',
    description: '這位來賓的座位要求，照原文寫成一句，例如「排在柏詠旁邊」「坐正前方」；系統會自動記成這天的座位交代，不用再呼叫 record_seating_note。沒說就空字串',
  },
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

/**
 * A guest's seating request becomes that day's seating note on the server, so it reaches the seat draft
 * whichever model wrote the guest (ARC-009 §8.2: Haiku tended to leave it in the guest's note).
 */
async function recordGuestSeating(eventKey: string, rows: Record<string, unknown>[], context: AgentToolContext) {
  const saved: string[] = [];
  const existing = new Set((await seatingNotesFor(eventKey)).map((note) => note.text));
  for (const row of rows) {
    const guestName = str(row.name, 30);
    const seating = str(row.seating, 120);
    if (!guestName || !seating) continue;
    const text = `來賓${guestName}：${seating}`;
    // Saying the same guest again (to add a field) must not add the same seating note twice.
    if (existing.has(text)) continue;
    const people = [guestName, str(row.host, 30), str(row.referrer, 30)].filter(Boolean);
    const result = await recordSeatingNote({
      eventKey,
      text,
      subjects: [...new Set(people)],
      correction: false,
      source: sourceOf(context),
      threadPostId: context.threadPostId ?? context.sourcePostId ?? null,
    });
    if (result.saved) {
      saved.push(text);
      existing.add(text);
    }
  }
  return saved;
}

/** A date without a year that already passed this year usually means next year; say so, so the model retries. */
function pastDateMessage(eventKey: string) {
  const nextYear = `${Number(eventKey.slice(0, 4)) + 1}${eventKey.slice(4)}`;
  return nextYear > taipeiDateKey()
    ? `${eventKey} 已經過了。對方沒寫年份的話，指的是明年的 ${nextYear}，請用 ${nextYear} 再記一次；對方真的說這一天的話，就說這天已經過了，不能再加來賓。`
    : `${eventKey} 已經過了，不能再加來賓。`;
}

const recordGuestTool: AgentTool = {
  name: 'record_guest',
  description:
    '有人 @阿麒 用自己的話交代來賓時用（例如「幫我接龍 12/17 來賓：某某餐廳 王小美，柏詠邀約，排在柏詠旁邊當執事」）。把來賓寫進那天的人才接龍。例會還沒建立也可以。訊息裡的座位要求寫在那位來賓的 seating，系統會記成座位交代。同一位來賓已經在接龍裡，會更新而不是重複加。照「人才接龍」格式貼的整份接龍，系統已經自動收了，不用再用這個工具；要確認就用 list_chain。',
  strict: false,
  inputSchema: objectSchema({
    eventKey: {
      type: 'string',
      description:
        '例會日期 YYYY-MM-DD。沒寫年份時用今天之後最近的那一天：月日已經過了就是明年（今天 12 月、說「1/7」就是明年 1 月 7 日）。沒說日期就問，不要猜。',
    },
    guests: { type: 'array', description: '來賓，一位一筆', items: objectSchema({ ...guestProperties, ...seatingProperty }) },
  }),
  async run(input, context) {
    const raw = asObject(input);
    const eventKey = dateKey(raw.eventKey);
    if (!eventKey) throw new Error('eventKey 要是 YYYY-MM-DD。');
    if (eventKey < taipeiDateKey()) throw new Error(pastDateMessage(eventKey));
    const rows = (Array.isArray(raw.guests) ? raw.guests : []).map(asObject).slice(0, 20);
    const entries = rows.map(entryOf).filter((entry): entry is ChainEntry => entry !== null);
    if (entries.length === 0) throw new Error('沒有來賓姓名。');
    const result = await recordGuests({ eventKey, entries, source: sourceOf(context) });
    const seatingSaved = await recordGuestSeating(eventKey, rows, context);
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
      seatingNotes: seatingSaved,
      note: [
        CARD_NOTE,
        touched.some((guest) => guest.missing.length > 0) ? MISSING_NOTE : null,
        seatingSaved.length > 0 ? 'seatingNotes 是已經記成這天座位交代的座位要求，可以在那一句裡順帶說。' : null,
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
    '有人交代座位安排時用，長期座位規則也只用這個工具記（不用 propose_memory）。先分清楚適用哪幾場：' +
      '說了某一場（「12/17 王小美排在柏詠旁邊」「這週茜芸改坐柏瀚旁邊」）給那天的 eventKey；說了連續幾週（「接下來三週」「12/10 起兩週」）給第一場的 eventKey 和 weeks；' +
      '明說「以後」「每週」「之後都」才是長期規則，eventKey 給空字串。沒說適用哪幾場（只說「茜芸改坐柏瀚旁邊」），先問一句「只有下週（日期）、連續幾週，還是以後每週都這樣？」，不要自己猜。' +
      '某一場或幾週的交代任何人說都直接生效，那幾場排座位以它為準。沒綁定的人交代的也照樣記（擁有者決定）。' +
      '長期規則跟現有規則講到同一個人時，系統會先不存、回傳 conflicts（含 id）：對方明說要更正或取代時，用 replaces 帶那些 id 再呼叫一次；沒說清楚就問一句要取代原本哪一條，還是兩條都留（keepBoth）。夥伴要長期取代別人定的規則，會送幹部確認。',
  strict: false,
  inputSchema: objectSchema({
    eventKey: { type: 'string', description: '某一場或連續幾週的第一場給 YYYY-MM-DD；長期規則給空字串' },
    weeks: { type: 'integer', description: '從 eventKey 那場起連續幾週（1–8）；只有一場給 1；長期規則給 0' },
    text: { type: 'string', description: '要記的安排，一句話，寫全名，例如「新夥伴陳建業每週排在邱柏瀚旁邊」' },
    subjects: { type: 'array', items: { type: 'string' }, description: '這條安排提到的人（會員或來賓）' },
    replaces: {
      type: 'array',
      items: { type: 'string' },
      description: '只用在長期規則：要取代的現有規則 id，從上一次結果的 conflicts 或 list_memories 拿；不取代就給空陣列',
    },
    keepBoth: { type: 'boolean', description: '只用在長期規則：對方說新舊規則都要留時給 true' },
    correction: {
      type: 'boolean',
      description:
        '只用在某一天的交代：這一則訊息明說要更正自己之前的交代（「更正」「改成」「剛剛說錯」「不對」）才給 true，會取代他那天上一條交代。長期規則用 replaces，不用這個。',
    },
  }),
  async run(input, context) {
    const raw = asObject(input);
    const eventKeyText = str(raw.eventKey, 10);
    const eventKey = eventKeyText ? dateKey(eventKeyText) : null;
    if (eventKeyText && !eventKey) throw new Error('eventKey 要是 YYYY-MM-DD，長期規則給空字串。');
    const subjects = Array.isArray(raw.subjects) ? raw.subjects.map((item) => str(item, 30)).filter(Boolean).slice(0, 8) : [];
    const replaces = Array.isArray(raw.replaces) ? raw.replaces.filter((id): id is string => typeof id === 'string' && /^[a-f0-9]{24}$/.test(id)).slice(0, 8) : [];
    const result = await recordSeatingNote({
      eventKey,
      text: str(raw.text, 200),
      subjects,
      correction: raw.correction === true,
      source: sourceOf(context),
      threadPostId: context.threadPostId ?? context.sourcePostId ?? null,
      replaces,
      keepBoth: raw.keepBoth === true,
      weeks: typeof raw.weeks === 'number' && raw.weeks >= 1 ? raw.weeks : 1,
      // In LINE only people with a current leadership term; 交流區 (no chat) is leaders only.
      actorIsLeader: context.chatId ? context.memberIsLeader === true : Boolean(context.leaderName),
    });
    const unbound = Boolean(context.lineUserId) && !context.memberId;
    if (result.saved && unbound) context.bindingHint = true;
    return JSON.stringify({
      ...result,
      note: [
        result.conflicts
          ? '還沒存：conflicts 是講到同一個人的現有規則。對方這則訊息明說更正或取代，就用 replaces 帶要取代的 id 再呼叫一次；不清楚就用一句話列出原本的規則，問要取代它，還是兩條都留。'
          : result.pending
            ? '這條要長期取代別人定的規則，已經送給幹部確認；確認前原本的規則照常有效。回覆一句說已經送幹部確認，並問他要不要先讓最近幾場照新的排（要的話用 eventKey 和 weeks 再記一次）。'
            : result.kind === 'standing'
              ? '長期規則：之後每週排座位都會照做，幹部可以到記憶頁修改或刪除。'
              : 'dates 這幾場的座位交代，排那幾場的草稿時以它為準。回覆時說清楚是哪幾場。',
        result.conflicts ? null : '回覆一兩句說你記了什麼；replaced 有值就說取代了哪一條。',
        unbound ? '對方還沒綁定姓名：系統會在你的回覆最後自動附上綁定連結，你不用寫。' : null,
      ]
        .filter(Boolean)
        .join(''),
    });
  },
};

export const CHAIN_TOOLS: AgentTool[] = [recordGuestTool, listChainTool, updateGuestTool, recordSeatingNoteTool];
