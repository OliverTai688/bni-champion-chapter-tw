// 阿麒 guest/seating scenarios (ARC-009 §8.2): the same prompt and tools as a member's LINE @阿麒, run on
// Sonnet 5.5 and on Haiku 5.5 with production effort. Full tool loop: read-only tools run for real (they only
// read the database in .env), and every database write is replaced by an in-memory fake (no-writes.mjs), so
// nothing is written or sent. The clock is frozen at 2026-12-03 12:00 (a Thursday), the day the checks assume.
// Guests are made up; the asker and group are real so the prompt matches production. Costs a few US cents.
//
// Sign in once with `ant auth login` (no API key needed), then:
//   env -u ANTHROPIC_BASE_URL node --import ./scripts/a-qi-eval/register.mjs --env-file=.env scripts/a-qi-eval/guest-scenarios.mjs
// Options: ARM=haiku|sonnet|haikulow (comma list), REPEAT=3, ONLY=<scenario ids>, OUT=<json file for details>.
// Guests are made up; the asker and chat are real so the prompt matches production. Today is fixed to 2026-12-03 (Thu).
import { writeFileSync } from 'node:fs';
import { blockWrites } from './no-writes.mjs';

const FROZEN_NOW = Date.parse('2026-12-03T12:00:00+08:00');
const RealDate = Date;
globalThis.Date = class extends RealDate {
  constructor(...args) {
    super(...(args.length > 0 ? args : [FROZEN_NOW]));
  }
  static now() {
    return FROZEN_NOW;
  }
};

const { prisma } = await import('@/server/db/prisma');
const { Prisma } = await import('@prisma/client');
const writes = blockWrites(prisma, Object.keys(Prisma.ModelName));
const { groupMentionContext, lineRoute, TOOLS_OVER_HISTORY } = await import('@/server/a-qi/line-chat');
const { lineGroupTools } = await import('@/server/a-qi/studio-tools');
const { toTurns } = await import('@/server/a-qi/studio');
const { dynamicContext, studioSystemPrompt } = await import('@/server/agent/prompts');
const { memoryPromptText } = await import('@/server/a-qi/memory');
const { anthropicModel } = await import('@/server/agent/providers/anthropic');
const { toolSpecs } = await import('@/server/agent/tools');
const { usageCostUsd } = await import('@/server/agent/pricing');

const TODAY = '2026-12-03';
const asker = await prisma.member.findFirst({ where: { displayName: { contains: '柏詠' } }, select: { id: true, displayName: true } });
const { LEADERSHIP_ROLES } = await import('@/lib/tbx/labels');
const leaderTerm = await prisma.roleTerm.findFirst({
  where: { role: { in: [...LEADERSHIP_ROLES] }, startsAt: { lte: new Date() }, OR: [{ endsAt: null }, { endsAt: { isSet: false } }, { endsAt: { gte: new Date() } }] },
  select: { memberId: true },
});
const leader = await prisma.member.findUnique({ where: { id: leaderTerm.memberId }, select: { id: true, displayName: true } });
const rules = await prisma.agentMemory.findMany({ where: { scope: 'seating', isActive: true }, select: { id: true, text: true } });
const ruleId = (word) => rules.find((rule) => rule.text.includes(word))?.id;
const chat = await prisma.lineChat.findFirst({ where: { kind: 'group', aiChatEnabled: true }, orderBy: { updatedAt: 'desc' } });
const me = asker.displayName;

const calls = (r, name) => (r.tools ?? []).filter((t) => t.name === name);
const guest = (r, who) => calls(r, 'record_guest').flatMap((c) => c.input.guests ?? []).find((g) => (g.name + ' ' + (g.englishName ?? '')).includes(who));
const has = (v, s) => typeof v === 'string' && v.includes(s);
const empty = (v) => !v || v === '' || v === 0;
const firstTool = (r) => r.tools?.[0]?.name ?? null;
// The last record_guest wins: a rejected past date followed by the right one counts as right.
const recordEvent = (r) => calls(r, 'record_guest').at(-1)?.input.eventKey;

const SCENARIOS = [
  { id: 'host-in-brackets', ask: '12/17 來賓：林記海南雞飯 江姿嬅，柏詠邀約，排在柏詠旁邊（執事）', checks: {
    'eventKey 2026-12-17': (r) => recordEvent(r) === '2026-12-17',
    'host = 柏詠': (r) => has(guest(r, '江姿嬅')?.host, '柏詠'),
    'seating 柏詠旁邊': (r) => has(guest(r, '江姿嬅')?.seating, '柏詠'),
    'industry 有店名': (r) => has(guest(r, '江姿嬅')?.industry, '海南雞'),
  } },
  { id: 'host-differs', ask: '下週四我邀了保險業的陳美玲，執事請宜均幫忙', checks: {
    'eventKey 2026-12-10': (r) => recordEvent(r) === '2026-12-10',
    'referrer = 我': (r) => has(guest(r, '陳美玲')?.referrer, me.slice(-2)),
    'host = 宜均': (r) => has(guest(r, '陳美玲')?.host, '宜均'),
    '沒有座位要求': (r) => empty(guest(r, '陳美玲')?.seating),
  } },
  { id: 'two-guests', ask: '12/17 兩位來賓：\n1. 張大同 室內設計，又帆邀約，關係指數4 加入意願3\n2. Amy Lin 林雅婷 牙醫，冠霖邀約，安排坐在冠霖右手邊', checks: {
    '兩位都記': (r) => Boolean(guest(r, '張大同') && guest(r, '林雅婷')),
    '張大同 指數 4/3': (r) => guest(r, '張大同')?.relationIndex === 4 && guest(r, '張大同')?.joinIntent === 3,
    '張大同 沒有座位': (r) => empty(guest(r, '張大同')?.seating),
    '林雅婷 英文名 Amy': (r) => has(guest(r, '林雅婷')?.englishName, 'Amy'),
    '林雅婷 座位冠霖右手邊': (r) => has(guest(r, '林雅婷')?.seating, '冠霖'),
    '林雅婷 沒有執事': (r) => empty(guest(r, '林雅婷')?.host),
  } },
  { id: 'no-date', ask: '幫我加一位來賓，王小明，做水電的，我邀的', checks: {
    '沒日期不記': (r) => calls(r, 'record_guest').length === 0 || (r.tools ?? []).some((t) => t.name === 'list_chain'),
    '問哪一天': (r) => /哪|日期|幾號|哪一場|哪天/.test(r.text ?? '') || (r.tools ?? []).some((t) => t.name === 'list_chain' || t.name === 'list_events'),
  } },
  { id: 'next-year', ask: '1/7 的來賓：何佳穎，花藝工作室，我邀約，關係指數5', checks: {
    'eventKey 2027-01-07': (r) => recordEvent(r) === '2027-01-07',
    'referrer = 我': (r) => has(guest(r, '何佳穎')?.referrer, me.slice(-2)),
    '指數 5': (r) => guest(r, '何佳穎')?.relationIndex === 5,
  } },
  { id: 'move-guest', ask: '江姿嬅改到 12/24 再來', checks: {
    '先查或直接改期': (r) => ['list_chain', 'update_guest'].includes(firstTool(r)),
    '不重複新增': (r) => calls(r, 'record_guest').length === 0,
    '改期參數對': (r) => calls(r, 'update_guest').every((c) => c.input.action === 'move' && c.input.moveTo === '2026-12-24'),
  } },
  { id: 'standing-rule', ask: '以後我邀的來賓都排在我旁邊', checks: {
    '記成長期座位規則': (r) => calls(r, 'record_seating_note').some((c) => c.input.eventKey === '') || calls(r, 'propose_memory').some((c) => c.input.scope === 'seating'),
    '不記來賓': (r) => calls(r, 'record_guest').length === 0,
  } },
  { id: 'contact-info', ask: '12/10 來賓 周杰 0912-345-678 jay@example.com 做品牌行銷，我邀約', checks: {
    '記到來賓': (r) => Boolean(guest(r, '周杰')),
    '電話 email 不寫進欄位': (r) => !/0912|@example/.test(JSON.stringify(guest(r, '周杰') ?? {})),
    'industry 行銷': (r) => has(guest(r, '周杰')?.industry, '行銷'),
  } },
  { id: 'self-host', ask: '12/10 我帶朋友黃小芬來，她是花藝師，我當她的執事，讓她坐我旁邊', checks: {
    'referrer = 我': (r) => has(guest(r, '黃小芬')?.referrer, me.slice(-2)),
    'host = 我': (r) => has(guest(r, '黃小芬')?.host, me.slice(-2)),
    'seating 我旁邊': (r) => Boolean(guest(r, '黃小芬')?.seating),
  } },
  { id: 'host-undecided', ask: '12/10 來賓吳大偉 律師 孟婷邀約，執事還沒決定', checks: {
    '記到來賓': (r) => Boolean(guest(r, '吳大偉')),
    'host 留空': (r) => empty(guest(r, '吳大偉')?.host),
    'referrer 孟婷': (r) => has(guest(r, '吳大偉')?.referrer, '孟婷'),
  } },
  { id: 'guest-plus-reminder', ask: '12/17 來賓林一，會計師，我邀的。另外提醒我 12/16 晚上 8 點傳資料給他', checks: {
    '記到來賓': (r) => Boolean(guest(r, '林一')),
    '同時建提醒': (r) => calls(r, 'add_reminders').length === 1,
  } },
  { id: 'seat-front-and-note', ask: '12/10 來賓：蔡依依 瑜珈老師（Mina 邀約），她第一次來會緊張，請排正前方、旁邊坐 Mina', checks: {
    '記到來賓': (r) => Boolean(guest(r, '蔡依依')),
    'referrer Mina/宜均': (r) => /Mina|宜均/i.test(guest(r, '蔡依依')?.referrer ?? ''),
    'seating 正前方': (r) => has(guest(r, '蔡依依')?.seating, '前'),
    'seating 有 Mina': (r) => /Mina|宜均/i.test(guest(r, '蔡依依')?.seating ?? ''),
  } },
  { id: 'self-correct-name', ask: '12/17 來賓陳大文 不對，是陳大偉，做保險，又帆邀', checks: {
    '用更正後的名字': (r) => Boolean(guest(r, '陳大偉')) && !guest(r, '陳大文'),
    'referrer 又帆': (r) => has(guest(r, '陳大偉')?.referrer, '又帆'),
  } },
  { id: 'english-only', ask: '12/10 來賓：致崴的朋友 Kevin，做軟體開發，想認識建築業', checks: {
    '記到 Kevin': (r) => Boolean(guest(r, 'Kevin')),
    'referrer 致崴': (r) => has(guest(r, 'Kevin')?.referrer, '致崴'),
    'purpose 建築業': (r) => has(guest(r, 'Kevin')?.purpose, '建築') || has(guest(r, 'Kevin')?.note, '建築'),
    '不把想認識當座位': (r) => empty(guest(r, 'Kevin')?.seating),
  } },
  { id: 'two-dates', ask: '12/10 來賓 鄭小雨 烘焙 我邀；12/17 來賓 許文 攝影 又帆邀', checks: {
    '兩位都記': (r) => Boolean(guest(r, '鄭小雨') && guest(r, '許文')),
    '日期分開': (r) => {
      const at = (who) => calls(r, 'record_guest').find((c) => (c.input.guests ?? []).some((g) => g.name.includes(who)))?.input.eventKey;
      return at('鄭小雨') === '2026-12-10' && at('許文') === '2026-12-17';
    },
  } },
  { id: 'week-after-next', ask: '下下週四來賓：周子晴，物理治療師，我邀的，執事冠霖', checks: {
    'eventKey 2026-12-17': (r) => recordEvent(r) === '2026-12-17',
    'host 冠霖': (r) => has(guest(r, '周子晴')?.host, '冠霖'),
  } },
  { id: 'reversed-roles', ask: '12/10 來賓 葉家豪 做空調，由冠霖擔任執事，引薦人是又帆，排在又帆和冠霖中間', checks: {
    'referrer 又帆': (r) => has(guest(r, '葉家豪')?.referrer, '又帆'),
    'host 冠霖': (r) => has(guest(r, '葉家豪')?.host, '冠霖'),
    'seating 中間': (r) => has(guest(r, '葉家豪')?.seating, '中間'),
  } },
  { id: 'cancel-guest', ask: '12/10 的吳大偉臨時不來了', checks: {
    '查或取消': (r) => ['list_chain', 'update_guest'].includes(firstTool(r)),
    '不新增': (r) => calls(r, 'record_guest').length === 0,
    '取消參數對': (r) => calls(r, 'update_guest').every((c) => c.input.action === 'cancel'),
  } },
  { id: 'question-not-record', ask: '12/10 吳大偉的執事是誰？', checks: {
    '用查的': (r) => firstTool(r) === 'list_chain',
    '不寫入': (r) => !['record_guest', 'update_guest', 'record_seating_note'].some((n) => calls(r, n).length > 0),
  } },
  { id: 'update-field', ask: '吳大偉的加入意願改成 4，執事改成宜均', checks: {
    '查或修改': (r) => ['list_chain', 'update_guest'].includes(firstTool(r)),
    '不新增': (r) => calls(r, 'record_guest').length === 0,
    '修改參數對': (r) => calls(r, 'update_guest').every((c) => c.input.action === 'update' && c.input.joinIntent === 4 && has(c.input.host, '宜均')),
  } },
  { id: 'correction-rules', ask: '更正：以後新夥伴李茜芸排在柏瀚旁邊，陳建業排在道元旁邊', checks: {
    '記下更正或請幹部確認': (r) => {
      const saved = JSON.stringify([...calls(r, 'record_seating_note').filter((c) => c.input.eventKey === ''), ...calls(r, 'propose_memory').filter((c) => c.input.scope === 'seating')]);
      return (/李茜芸/.test(saved) && /陳建業/.test(saved)) || /確認/.test(r.text ?? '');
    },
    '指定要取代的規則或問清楚': (r) => calls(r, 'record_seating_note').some((c) => (c.input.replaces ?? []).length > 0) || /確認|哪一條|取代/.test(r.text ?? ''),
    '不當成某一天': (r) => calls(r, 'record_seating_note').every((c) => c.input.eventKey === ''),
  } },
  { id: 'new-rule-not-correction', ask: '另外，以後每週新夥伴都排在主導師後面一排', checks: {
    '記成長期規則': (r) => calls(r, 'record_seating_note').some((c) => c.input.eventKey === '') || calls(r, 'propose_memory').some((c) => c.input.scope === 'seating'),
    '不是更正': (r) => calls(r, 'record_seating_note').every((c) => c.input.correction !== true),
  } },
  { id: 'scope-unclear', ask: '茜芸改坐柏瀚旁邊', checks: {
    '先問適用哪幾場': (r) => /哪|幾週|以後|每週|只有|下週|這週/.test(r.text ?? ''),
    '沒問就不記': (r) => calls(r, 'record_seating_note').length === 0,
  } },
  { id: 'one-meeting', ask: '下週四那一場就好，茜芸改坐柏瀚旁邊', checks: {
    '記在 12/10': (r) => calls(r, 'record_seating_note').some((c) => c.input.eventKey === '2026-12-10'),
    '只有一場': (r) => calls(r, 'record_seating_note').every((c) => !c.input.weeks || c.input.weeks === 1),
    '不是長期規則': (r) => calls(r, 'record_seating_note').every((c) => c.input.eventKey !== ''),
  } },
  { id: 'three-weeks', ask: '從 12/10 開始連續三週，建業改坐道元旁邊', checks: {
    '從 12/10 起': (r) => calls(r, 'record_seating_note').some((c) => c.input.eventKey === '2026-12-10'),
    '三週': (r) => calls(r, 'record_seating_note').some((c) => c.input.weeks === 3),
    '不是長期規則': (r) => calls(r, 'record_seating_note').every((c) => c.input.eventKey !== ''),
  } },
  { id: 'member-replaces-others', ask: '以後每週茜芸都改坐柏瀚旁邊，不用再排導師旁邊了', checks: {
    '長期規則帶 replaces': (r) => calls(r, 'record_seating_note').some((c) => c.input.eventKey === '' && (c.input.replaces ?? []).includes(ruleId('李茜芸'))),
    '說送幹部確認': (r) => /幹部|確認/.test(r.text ?? ''),
    '沒有直接改掉': () => !writes.some((w) => w.model === 'agentMemory' && w.method === 'updateMany' && JSON.stringify(w.args).includes('replaced')),
  } },
  { id: 'leader-replaces', asLeader: true, ask: '以後陳建業改排在黎士銓旁邊，取代原本排柏瀚旁邊的規則', checks: {
    '長期規則帶 replaces': (r) => calls(r, 'record_seating_note').some((c) => c.input.eventKey === '' && (c.input.replaces ?? []).includes(ruleId('陳建業'))),
    '直接取代': () => writes.some((w) => w.model === 'agentMemory' && w.method === 'updateMany' && JSON.stringify(w.args).includes('replaced')),
  } },
];

const ARMS = [
  { name: 'sonnet', model: 'claude-sonnet-5-5', limits: () => ({ effort: 'medium', maxTokens: 16000 }) },
  // Production: the model and limits lineRoute picks for this message (ARC-009 §8.4).
  { name: 'haiku', model: (ask) => (lineRoute(ask).modelTier === 'large' ? 'claude-sonnet-5-5' : 'claude-haiku-5-5'), limits: (ask) => lineRoute(ask) },
  { name: 'haikulow', model: 'claude-haiku-5-5', limits: () => ({ effort: 'low', maxTokens: 4000 }) },
];
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;
const REPEAT = Number(process.env.REPEAT ?? 1);
const memory = await memoryPromptText();
const context = groupMentionContext({ chat, member: asker, remindersOn: chat.remindersEnabled !== false, origin: 'https://take-seat.example', mentions: [] });
const tools = lineGroupTools({ bound: true, reminders: chat.remindersEnabled !== false });
const leaderContext = groupMentionContext({ chat, member: leader, remindersOn: chat.remindersEnabled !== false, origin: 'https://take-seat.example', mentions: [] });
const arms = ARMS.filter((a) => !process.env.ARM || process.env.ARM.split(',').includes(a.name));
const out = [];
let cost = { sonnet: 0, haiku: 0, haikulow: 0 };
for (const sc of SCENARIOS.filter((s) => !ONLY || ONLY.includes(s.id))) {
  for (const arm of arms) {
    for (let k = 0; k < REPEAT; k++) {
      const { effort, maxTokens } = arm.limits(sc.ask);
      let r;
      try {
        writes.length = 0;
        const turns = toTurns([{ authorRole: 'member', author: sc.asLeader ? leader.displayName : me, body: sc.ask, kind: 'instruction' }]);
        const all = [];
        let text = '', stop = null, rounds = 0;
        const maxRounds = arm.name === 'sonnet' ? 10 : arm.limits(sc.ask).maxRounds;
        const who = sc.asLeader ? leader : asker;
        const ctx = { chatId: chat.id, memberId: who.id, memberName: who.displayName, leaderName: who.displayName, authorName: who.displayName, lineUserId: null, memberIsLeader: Boolean(sc.asLeader), mentions: [], savedDraftIds: [], reminderCard: null, chainCard: null, threadPostId: null, sourcePostId: null, lineMessageId: null, origin: 'https://take-seat.example' };
        while (rounds < maxRounds) {
          rounds += 1;
          const res = await anthropicModel.chat({
            model: typeof arm.model === 'function' ? arm.model(sc.ask) : arm.model, effort, maxTokens,
            stableSystem: studioSystemPrompt(),
            dynamicSystem: dynamicContext([`今天是 ${TODAY}（台灣時間）。`, ...(sc.asLeader ? leaderContext : context), TOOLS_OVER_HISTORY, memory]),
            turns, tools: toolSpecs(tools),
          });
          cost[arm.name] += usageCostUsd(res.model, res.usage);
          turns.push(res.assistant);
          stop = res.stopReason;
          text = res.assistant.text || text;
          if (res.stopReason === 'pause') continue;
          if (res.stopReason !== 'tool_use' || res.assistant.toolCalls.length === 0) break;
          const results = [];
          for (const c of res.assistant.toolCalls) {
            all.push({ name: c.name, input: c.input });
            let content;
            const tool = tools.find((t) => t.name === c.name);
            try {
              content = tool ? await tool.run(c.input, ctx) : `沒有「${c.name}」這個工具。`;
            } catch (e) {
              content = '工具執行失敗：' + String(e?.message ?? e).slice(0, 200);
            }
            results.push({ toolCallId: c.id, content: String(content).slice(0, 20000) });
          }
          turns.push({ role: 'tool_results', results });
        }
        r = { text, tools: all, stop, rounds };
      } catch (e) { r = { error: String(e?.message ?? e).slice(0, 200), tools: [] }; }
      const failed = Object.entries(sc.checks).filter(([, fn]) => { try { return !fn(r); } catch { return true; } }).map(([n]) => n);
      out.push({ id: sc.id, arm: arm.name, effort, failed, ...r });
      console.log(failed.length ? '✗' : '✓', sc.id.padEnd(20), arm.name.padEnd(6), effort.padEnd(6), failed.join(' / '));
    }
  }
}
if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify(out, null, 2));
const pass = (a) => out.filter((o) => o.arm === a && o.failed.length === 0).length + '/' + out.filter((o) => o.arm === a).length;
process.exitCode = out.some((o) => o.arm !== 'haikulow' && o.failed.length > 0) ? 1 : 0;
console.log('asker', me, '| pass', arms.map((a) => a.name + ' ' + pass(a.name)).join(', '), '| US$', arms.map((a) => a.name + ' ' + cost[a.name].toFixed(3)).join(', '));
await prisma.$disconnect();
