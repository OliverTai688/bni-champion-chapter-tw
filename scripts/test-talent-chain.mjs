// Tests for src/lib/a-qi/talent-chain.ts (PRD-009, ARC-012 §3). The repo has no test framework; the
// chain is written many ways and the webhook will record it silently from this parser, so it gets a
// small node:test file. The samples copy the shape of real chains (2026-12-02, 12-03) with made-up names.
// Run: pnpm run test:talent-chain (Node 24 strips the TypeScript types).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  dateInTitle,
  formatChain,
  guestKey,
  looksLikeTalentChain,
  mergeChainEntries,
  nextMeetingDate,
  parseTalentChains,
} from '../src/lib/a-qi/talent-chain.ts';
import { parseDutyPost, parseHeroPost } from '../src/lib/a-qi/meeting-roles.ts';

const TODAY = '2026-12-03'; // a Thursday

// Leaders' version: column list ends in 執事, last cell is "目的：執事", some lines have no number,
// brackets hold notes, and a duty table and 英雄榜 follow.
const LEADERS_CHAIN = `@阿麒 請排 12/03 的座位表
情境如下

“”“
2026.12.3人才接龍🔥
來賓/專業別/引薦人/關係指數/加入意願/執事

1.王一明/律師+會計師/又帆/2/1/聽簡報（已和律師告知）：廷軒

周二華 /ICF 國際認證教練/茜芸/2/2/了解BNI(已和mina告知)：士銓
高三美/韓國服飾/謦蓉/4/2/人脈交流：孟婷
俞四方/聲波科技/陳宜均/4/2/人脈交流：子茵
蕭五德/水土保持技師/陳軾/5/5/了解BNI,認識人脈：志誠（另一側安排致崴）

6.周六甄/日本甜點 負責人/又帆/5/1/品牌落地尋找資源合作：柏詠

林七紘/車體精緻塗裝總監/mecco/1/3/認識BNI和長冠軍人脈：小樹

8.古八文/AI視覺團隊/孟婷/1/3/認識bni：叢導

來賓五再麻煩另一邊安排致崴！！

日期   值日生   音控   攝影
12/3   子郁  振綱   政諺

1203英雄榜
家均👉柏詠👉冠霖👉謦蓉

代理人幫我帶入系統有填寫的代理人
“”“`;

// Public-group version: column list ends in 尋求合作, "2，", full-width ／, English names,
// then notices and a form link.
const PUBLIC_CHAIN = `@阿麒 2026.12.10 人才接龍🔥
姓名/專業別/引薦人/關係指數/加入意願/尋求合作

1. 艾小蓉Eliza/Balance Project 身心靈健康產業發展平台/Mecco/1/3/認識BNI與人脈交流

2，顏小佩Penny／汽車添加劑，機器設備／子宜／3／3／認識長冠軍
3.陳小中／木工／志誠／4／2／聽簡報，認識工程組

太重要‼️請注意⚠️
1。請給來賓填寫以下問卷填寫，填完之後請回覆副主席，感謝
2。前一天請給來賓行前通知（在記事本裡面）

https://forms.gle/example123

在這邊，幫我整理成簡易了解的版本`;

test('leaders version: 8 guests, purpose and host split, notes kept', () => {
  const [chain, ...rest] = parseTalentChains(LEADERS_CHAIN, { today: TODAY });
  assert.equal(rest.length, 0);
  assert.equal(chain.eventKey, '2026-12-03');
  assert.equal(chain.dateSource, 'header');
  assert.equal(chain.columnsSource, 'header');
  assert.equal(chain.entries.length, 8);
  assert.deepEqual(
    chain.entries.map((entry) => entry.number),
    [1, null, null, null, null, 6, null, 8],
  );

  const first = chain.entries[0];
  assert.equal(first.guestName, '王一明');
  assert.equal(first.industry, '律師+會計師');
  assert.equal(first.referrer, '又帆');
  assert.equal(first.relationIndex, 2);
  assert.equal(first.joinIntent, 1);
  assert.equal(first.purpose, '聽簡報');
  assert.equal(first.host, '廷軒');
  assert.deepEqual(first.notes, ['已和律師告知']);

  const second = chain.entries[1];
  assert.equal(second.guestName, '周二華');
  assert.equal(second.purpose, '了解BNI');
  assert.equal(second.host, '士銓');
  assert.deepEqual(second.notes, ['已和mina告知']);

  const fifth = chain.entries[4];
  assert.equal(fifth.purpose, '了解BNI,認識人脈');
  assert.equal(fifth.host, '志誠');
  assert.deepEqual(fifth.notes, ['另一側安排致崴']);

  assert.equal(chain.entries[6].referrer, 'mecco');
  assert.equal(chain.entries[7].host, '叢導');
  assert.ok(chain.footer.includes('來賓五再麻煩另一邊安排致崴！！'));
  assert.ok(chain.footer.some((line) => line.includes('👉')));
});

test('public version: 3 guests, English names, notices and link go to the footer', () => {
  const [chain] = parseTalentChains(PUBLIC_CHAIN, { today: TODAY });
  assert.equal(chain.eventKey, '2026-12-10');
  assert.equal(chain.title, '2026.12.10 人才接龍🔥');
  assert.equal(chain.entries.length, 3);

  const [a, b, c] = chain.entries;
  assert.equal(a.guestName, '艾小蓉');
  assert.equal(a.englishName, 'Eliza');
  assert.equal(a.industry, 'Balance Project 身心靈健康產業發展平台');
  assert.equal(a.purpose, '認識BNI與人脈交流');
  assert.equal(a.host, null);

  assert.equal(b.number, 2);
  assert.equal(b.guestName, '顏小佩');
  assert.equal(b.englishName, 'Penny');
  assert.equal(b.industry, '汽車添加劑，機器設備');
  assert.equal(b.referrer, '子宜');
  assert.deepEqual([b.relationIndex, b.joinIntent], [3, 3]);

  assert.equal(c.guestName, '陳小中');
  assert.equal(c.purpose, '聽簡報，認識工程組');

  assert.deepEqual(chain.links, ['https://forms.gle/example123']);
  assert.ok(chain.footer.some((line) => line.includes('行前通知')));
  assert.ok(!chain.footer.some((line) => line.includes('forms.gle')));
});

test('a guest added after the notices still counts', () => {
  const [chain] = parseTalentChains(`${PUBLIC_CHAIN}\n4. 丁小四/花藝/小樹/3/4/認識設計業`, { today: TODAY });
  assert.deepEqual(
    chain.entries.map((entry) => entry.guestName),
    ['艾小蓉', '顏小佩', '陳小中', '丁小四'],
  );
  assert.ok(chain.footer.some((line) => line.includes('行前通知')));
});

test('two dates in one message become two chains', () => {
  const text = `12/10 人才接龍
1. 甲小一/木工/志誠/4/2/聽簡報

12/17 來賓接龍
1. 乙小二/餐飲/柏詠/5/3/認識BNI：柏詠
2. 丙小三/保險/子宜/2/2/人脈交流`;
  const chains = parseTalentChains(text, { today: TODAY });
  assert.deepEqual(
    chains.map((chain) => [chain.eventKey, chain.entries.length, chain.columnsSource]),
    [
      ['2026-12-10', 1, 'default'],
      ['2026-12-17', 2, 'default'],
    ],
  );
  assert.equal(chains[1].entries[0].host, '柏詠');
});

test('dates: written without a year, missing, across the new year', () => {
  assert.equal(dateInTitle('1/7 人才接龍', '2026-12-30'), '2027-01-07');
  assert.equal(dateInTitle('12/31 人才接龍', '2026-12-30'), '2026-12-31');
  assert.equal(dateInTitle('11/26 人才接龍', '2026-12-03'), '2026-11-26');
  assert.equal(dateInTitle('2026.12.3人才接龍', TODAY), '2026-12-03');
  assert.equal(dateInTitle('12月17日 人才接龍', TODAY), '2026-12-17');
  assert.equal(dateInTitle('人才接龍', TODAY), null);
  assert.equal(nextMeetingDate('2026-12-02'), '2026-12-03'); // Wednesday night → tomorrow
  assert.equal(nextMeetingDate('2026-12-03'), '2026-12-10'); // Thursday → next week
  assert.equal(nextMeetingDate('2026-12-31'), '2027-01-07');

  const [chain] = parseTalentChains('人才接龍🔥\n1. 甲小一/木工/志誠/4/2/聽簡報', { today: '2026-12-04' });
  assert.equal(chain.eventKey, '2026-12-10');
  assert.equal(chain.dateSource, 'default');
});

test('not a talent chain: gift chain, chatter, one-line guest, a URL', () => {
  assert.equal(looksLikeTalentChain('禮品贊助接龍\n1. 睿紳 x紅酒 1瓶\n2. 又帆 x禮盒'), false);
  assert.equal(looksLikeTalentChain('12/10的來賓在此，可否依照這個格式，幫我貼好12/10及12/17的接龍串呢？'), false);
  assert.equal(looksLikeTalentChain('@阿麒 你可以幫我接龍12/17 來賓嗎？\n某某海南雞飯 王小美 柏詠邀約'), false);
  assert.equal(looksLikeTalentChain('來賓資料 https://example.com/a/b/c'), false);
  assert.equal(looksLikeTalentChain(''), false);
  assert.equal(looksLikeTalentChain(PUBLIC_CHAIN), true);
  assert.equal(looksLikeTalentChain(LEADERS_CHAIN), true);
});

test('a chain with only a column line and no title still counts', () => {
  const text = '姓名/專業別/引薦人/關係指數/加入意願/尋求合作\n1. 甲小一/木工/志誠/4/2/聽簡報';
  assert.equal(looksLikeTalentChain(text), true);
  const [chain] = parseTalentChains(text, { today: TODAY });
  assert.equal(chain.dateSource, 'default');
  assert.equal(chain.columnsSource, 'header');
});

test('phone numbers and e-mail addresses are not kept', () => {
  const text = `12/10 人才接龍
1. 甲小一/木工 0912-345-678/志誠/4/2/聽簡報 a.b@example.com`;
  const [chain] = parseTalentChains(text, { today: TODAY });
  const entry = chain.entries[0];
  assert.equal(entry.industry, '木工');
  assert.equal(entry.purpose, '聽簡報');
  assert.ok(!entry.raw.includes('0912'));
  assert.ok(!entry.raw.includes('@example.com'));
});

test('a score that is not 1–5 goes to the notes', () => {
  const [chain] = parseTalentChains('12/10 人才接龍\n1. 甲小一/木工/志誠/高/?/聽簡報', { today: TODAY });
  const entry = chain.entries[0];
  assert.equal(entry.relationIndex, null);
  assert.equal(entry.joinIntent, null);
  assert.deepEqual(entry.notes, ['關係指數：高', '加入意願：?']);
});

test('guest key ignores spaces, English names and full-width letters', () => {
  assert.equal(guestKey({ guestName: '艾小蓉', englishName: 'Eliza' }), '艾小蓉');
  assert.equal(guestKey({ guestName: '艾 小蓉', englishName: null }), '艾小蓉');
  assert.equal(guestKey({ guestName: 'Ｅｌｉｚａ', englishName: null }), 'eliza');
});

test('merge: a repost with one more line adds one guest', () => {
  const [before] = parseTalentChains(PUBLIC_CHAIN, { today: TODAY });
  const repost = `${PUBLIC_CHAIN.split('\n\n太重要')[0]}\n4. 丁小四/花藝/冠霖/3/4/認識設計業`;
  const [after] = parseTalentChains(repost, { today: TODAY });
  const merged = mergeChainEntries(before.entries, after.entries);
  assert.deepEqual(merged.added.map((entry) => entry.guestName), ['丁小四']);
  assert.equal(merged.unchanged.length, 3);
  assert.equal(merged.updated.length, 0);
  assert.equal(merged.conflicts.length, 0);
});

test('merge: blanks keep old values, new values update, a different referrer is a conflict', () => {
  const [old] = parseTalentChains('12/10 人才接龍\n1. 甲小一/木工/志誠/4/2/聽簡報', { today: TODAY });
  const [next] = parseTalentChains('12/10 人才接龍\n1. 甲小一//子宜//3/聽簡報：建豐（帶作品集）', { today: TODAY });
  const merged = mergeChainEntries(old.entries, next.entries);
  assert.equal(merged.updated.length, 1);
  const { after, changes } = merged.updated[0];
  assert.equal(after.industry, '木工');
  assert.equal(after.referrer, '志誠');
  assert.equal(after.relationIndex, 4);
  assert.equal(after.joinIntent, 3);
  assert.equal(after.host, '建豐');
  assert.deepEqual(after.notes, ['帶作品集']);
  assert.deepEqual(changes, ['joinIntent', 'host', 'notes']);
  assert.deepEqual(merged.conflicts, [{ key: '甲小一', reason: 'referrer', existing: '志誠', incoming: '子宜' }]);
});

test('merge: the same guest twice in one post is flagged', () => {
  const [chain] = parseTalentChains('12/10 人才接龍\n1. 甲小一/木工/志誠/4/2/聽簡報\n2. 甲小一/木工/志誠/4/2/聽簡報', { today: TODAY });
  const merged = mergeChainEntries([], chain.entries);
  assert.equal(merged.added.length, 1);
  assert.equal(merged.conflicts[0].reason, 'duplicate');
});

test('formatChain: numbered from 1, and parses back to the same guests', () => {
  const [chain] = parseTalentChains(LEADERS_CHAIN, { today: TODAY });
  const text = formatChain(chain);
  const lines = text.split('\n');
  assert.equal(lines[0], '2026.12.3 人才接龍🔥');
  assert.equal(lines[1], '姓名/專業別/引薦人/關係指數/加入意願/尋求合作');
  assert.equal(lines[3], '1. 王一明/律師+會計師/又帆/2/1/聽簡報：廷軒（已和律師告知）');
  assert.ok(lines[7].startsWith('5. 蕭五德/'));

  const [again] = parseTalentChains(text, { today: TODAY });
  const fields = (entry) => [
    entry.guestName,
    entry.englishName,
    entry.industry,
    entry.referrer,
    entry.relationIndex,
    entry.joinIntent,
    entry.purpose,
    entry.host,
    entry.notes,
  ];
  assert.equal(again.eventKey, chain.eventKey);
  assert.deepEqual(again.entries.map(fields), chain.entries.map(fields));
});

const { matchMemberName } = await import('../src/lib/a-qi/member-names.ts');
const ROSTER = [
  { id: 'a', displayName: '古又帆', aliases: [] },
  { id: 'b', displayName: '張媁淇', aliases: [] },
  { id: 'c', displayName: '陳志誠', aliases: [] },
  { id: 'd', displayName: '蘇冠霖', aliases: [] },
  { id: 'e', displayName: '林道元', aliases: [] },
  { id: 'f', displayName: '黃子宜', aliases: [] },
  { id: 'g', displayName: '王子宜', aliases: [] },
  { id: 'h', displayName: '陳軾', aliases: ['軾哥'] },
];
const who = (text) => matchMemberName(text, ROSTER)?.displayName ?? null;

test('member names: full, given, nickname, honorific, LINE display name', () => {
  assert.equal(who('古又帆'), '古又帆');
  assert.equal(who('又帆'), '古又帆');
  assert.equal(who('Mecco'), '張媁淇');
  assert.equal(who('mecco'), '張媁淇');
  assert.equal(who('小樹'), '蘇冠霖');
  assert.equal(who('志誠哥'), '陳志誠');
  assert.equal(who('林道元主導師'), '林道元');
  assert.equal(who('@kevin陳志誠'), '陳志誠');
  assert.equal(who('陳軾'), '陳軾');
  assert.equal(who('軾哥'), '陳軾');
});

test('member names: two possible members or no member stays unmatched', () => {
  assert.equal(who('子宜'), null); // 黃子宜 and 王子宜
  assert.equal(who('叢導'), null);
  assert.equal(who(''), null);
  assert.equal(who(null), null);
});

const { chainRequest } = await import('../src/lib/a-qi/talent-chain.ts');

test('chain request: every upcoming date, or one date', () => {
  for (const text of ['@阿麒 人才接龍', '@阿麒 接龍', '@阿麒 人才接龍🔥', '@阿麒 看人才接龍', '@阿麒 目前的人才接龍？', '@阿麒 接龍名單', '@阿麒 人才接龍有哪些']) {
    assert.deepEqual(chainRequest(text, TODAY), { eventKey: null }, text);
  }
  assert.deepEqual(chainRequest('@阿麒 12/10 接龍', TODAY), { eventKey: '2026-12-10' });
  assert.deepEqual(chainRequest('@阿麒 12/17的人才接龍', TODAY), { eventKey: '2026-12-17' });
  assert.deepEqual(chainRequest('@阿麒 1/7 人才接龍', '2026-12-30'), { eventKey: '2027-01-07' });
});

test('chain request: guests, chains and other questions are not requests to look', () => {
  for (const text of [
    '@阿麒 你可以幫我接龍12/17 來賓嗎？',
    '@阿麒 幫我接龍12/17 來賓 某某海南雞飯 王小美 柏詠邀約',
    '@阿麒 2026.12.10 人才接龍🔥\n1. 甲小一/木工/志誠/4/2/聽簡報',
    '@阿麒 下一次有人接龍幫我接上去',
    '@阿麒 座位',
    '@阿麒 13/40 接龍',
  ]) {
    assert.equal(chainRequest(text, TODAY), undefined, text);
  }
});

test('copy text: the group template with notices and the form link, no line written to 阿麒', () => {
  const [chain] = parseTalentChains(PUBLIC_CHAIN, { today: TODAY });
  assert.ok(!chain.footer.some((line) => line.includes('幫我整理')));
  assert.equal(
    formatChain({ eventKey: chain.eventKey, entries: chain.entries, notices: chain.footer, links: chain.links }),
    [
      '2026.12.10 人才接龍🔥',
      '姓名/專業別/引薦人/關係指數/加入意願/尋求合作',
      '',
      '1. 艾小蓉Eliza/Balance Project 身心靈健康產業發展平台/Mecco/1/3/認識BNI與人脈交流',
      '2. 顏小佩Penny/汽車添加劑，機器設備/子宜/3/3/認識長冠軍',
      '3. 陳小中/木工/志誠/4/2/聽簡報，認識工程組',
      '',
      '太重要‼️請注意⚠️',
      '1。請給來賓填寫以下問卷填寫，填完之後請回覆副主席，感謝',
      '2。前一天請給來賓行前通知（在記事本裡面）',
      '',
      'https://forms.gle/example123',
    ].join('\n'),
  );
});

test('copy text parses back to the same guests, notices and link', () => {
  const [chain] = parseTalentChains(PUBLIC_CHAIN, { today: TODAY });
  const text = formatChain({ eventKey: chain.eventKey, entries: chain.entries, notices: chain.footer, links: chain.links });
  const [again] = parseTalentChains(text, { today: TODAY });
  assert.deepEqual(again.entries.map((entry) => entry.guestName), chain.entries.map((entry) => entry.guestName));
  assert.deepEqual(again.footer, chain.footer);
  assert.deepEqual(again.links, chain.links);
});

test('copy text: a chain with no notices of its own ends with the usual notices and form', () => {
  const [chain] = parseTalentChains(PUBLIC_CHAIN, { today: TODAY });
  const text = formatChain({ eventKey: '2026-12-17', entries: chain.entries.slice(0, 1) });
  assert.ok(text.endsWith(
    ['', '太重要‼️請注意⚠️', '1。請給來賓填寫以下問卷填寫，填完之後請回覆副主席，感謝', '2。前一天請給來賓行前通知（在記事本裡面）', '', 'https://forms.gle/4Q72NPfVdeVX7QQC8'].join('\n'),
  ));
  const [again] = parseTalentChains(text, { today: TODAY });
  assert.equal(again.entries.length, 1);
  assert.deepEqual(again.links, ['https://forms.gle/4Q72NPfVdeVX7QQC8']);
  assert.ok(!formatChain({ eventKey: '2026-12-17', entries: chain.entries, footer: false }).includes('forms.gle'));
});

// 2026-12-04: one post held 12/10's chain, its notices, then "12/17" and that date's guests.
const TWO_DATES = `2026.12.10 人才接龍🔥
姓名/專業別/引薦人/關係指數/加入意願/尋求合作

1. 艾小蓉Eliza/Balance Project 身心靈健康產業發展平台/Mecco/1/3/認識BNI與人脈交流

2，顏小佩Penny / 汽車添加劑，機器設備 / 子宜 / 3 / 3 / 認識長冠軍
3.陳小中 / 木工 / 志誠 / 4 / 2 / 聽簡報，認識工程組
4.陳小生 / 油漆 / 志誠 / 4 / 2 / 聽簡報，認識工程組

太重要‼️請注意⚠️
1。請給來賓填寫以下問卷填寫，填完之後請回覆副主席，感謝
2。前一天請給來賓行前通知（在記事本裡面）

12/17
1. 江小嬅/林記海南雞飯/身心靈健康產業發展平台/王柏詠/3/3/認識BNI與人脈交流
2.王小方/建築師/古又帆/2/2/認識BNI、尋求合作機會
3.劉小綾/親子藝術創作老師/5/1/認識BNI、尋求合作機會`;

test('a bare date line starts the next date\'s chain', () => {
  const chains = parseTalentChains(TWO_DATES, { today: TODAY });
  assert.deepEqual(chains.map((chain) => [chain.eventKey, chain.entries.length]), [['2026-12-10', 4], ['2026-12-17', 3]]);
  assert.equal(chains[0].footer.length, 3);
  assert.deepEqual(chains[1].footer, []);
  assert.equal(chains[1].columnsSource, 'header');
  assert.equal(chains[1].dateSource, 'header');
});

test('an extra cell before the scores goes to 專業別, a missing one is 引薦人', () => {
  const [, chain] = parseTalentChains(TWO_DATES, { today: TODAY });
  const [first, , third] = chain.entries;
  assert.equal(first.industry, '林記海南雞飯，身心靈健康產業發展平台');
  assert.equal(first.referrer, '王柏詠');
  assert.equal(first.relationIndex, 3);
  assert.equal(first.joinIntent, 3);
  assert.equal(first.purpose, '認識BNI與人脈交流');
  // One cell short: 引薦人 is the one missing, left blank for someone to fill in.
  assert.equal(third.guestName, '劉小綾');
  assert.equal(third.industry, '親子藝術創作老師');
  assert.equal(third.referrer, null);
  assert.equal(third.relationIndex, 5);
  assert.equal(third.joinIntent, 1);
  assert.equal(third.purpose, '認識BNI、尋求合作機會');
});

test('a purpose with a slash stays in the purpose', () => {
  const [chain] = parseTalentChains('2026.12.10 人才接龍\n1. 甲小一/木工/志誠/4/2/聽簡報/認識工程組', { today: TODAY });
  assert.equal(chain.entries[0].industry, '木工');
  assert.equal(chain.entries[0].purpose, '聽簡報/認識工程組');
});

test('copy across dates: every date first (later ones under a bare date line), notices and form once at the end', async () => {
  const { formatChains } = await import('../src/lib/a-qi/talent-chain.ts');
  const [d10, d17] = parseTalentChains(TWO_DATES, { today: TODAY });
  const text = formatChains([
    { eventKey: d10.eventKey, entries: d10.entries, notices: d10.footer, links: d10.links },
    { eventKey: d17.eventKey, entries: d17.entries },
  ]);
  const lines = text.split('\n');
  assert.equal(lines[0], '2026.12.10 人才接龍🔥');
  assert.equal(lines.filter((line) => line.includes('人才接龍')).length, 1);
  assert.ok(lines.includes('12/17'));
  assert.equal(lines.filter((line) => line.startsWith('太重要')).length, 1);
  assert.ok(lines.indexOf('12/17') < lines.findIndex((line) => line.startsWith('太重要')));
  assert.equal(lines.at(-1), 'https://forms.gle/4Q72NPfVdeVX7QQC8');
  assert.equal(lines[lines.indexOf('12/17') - 1], '');
  const again = parseTalentChains(text, { today: TODAY });
  assert.deepEqual(again.map((chain) => [chain.eventKey, chain.entries.map((entry) => entry.guestName)]), [
    ['2026-12-10', d10.entries.map((entry) => entry.guestName)],
    ['2026-12-17', d17.entries.map((entry) => entry.guestName)],
  ]);
  assert.deepEqual(again[1].links, ['https://forms.gle/4Q72NPfVdeVX7QQC8']);
  assert.equal(formatChains([]), '');
});

test('notices kept, lines to 阿麒 dropped (older stored notes too)', async () => {
  const { chainNotices } = await import('../src/lib/a-qi/talent-chain.ts');
  assert.deepEqual(
    chainNotices(['太重要‼️請注意⚠️', '1。請給來賓填寫以下問卷', '在這邊，幫我整理成簡易了解的版本', '@阿麒 謝謝', '']),
    ['太重要‼️請注意⚠️', '1。請給來賓填寫以下問卷'],
  );
});

const { guestListRequest } = await import('../src/lib/a-qi/talent-chain.ts');

test('guest list request: tomorrow, this week, a date', () => {
  const WED = '2026-12-09';
  assert.deepEqual(guestListRequest('@阿麒 明天來賓', WED), { eventKey: '2026-12-10' });
  assert.deepEqual(guestListRequest('@阿麒 明天的來賓和執事', WED), { eventKey: '2026-12-10' });
  assert.deepEqual(guestListRequest('@阿麒 來賓名單', WED), { eventKey: '2026-12-10' });
  assert.deepEqual(guestListRequest('@阿麒 這週來賓有誰？', WED), { eventKey: '2026-12-10' });
  assert.deepEqual(guestListRequest('@阿麒 執事', WED), { eventKey: '2026-12-10' });
  assert.deepEqual(guestListRequest('@阿麒 今天來賓', '2026-12-10'), { eventKey: '2026-12-10' });
  assert.deepEqual(guestListRequest('@阿麒 來賓', '2026-12-10'), { eventKey: '2026-12-10' });
  assert.deepEqual(guestListRequest('@阿麒 下週來賓', WED), { eventKey: '2026-12-17' });
  assert.deepEqual(guestListRequest('@阿麒 12/17 來賓', WED), { eventKey: '2026-12-17' });
});

test('guest list request: the chain, adding a guest and other questions are not it', () => {
  for (const text of ['@阿麒 來賓接龍', '@阿麒 人才接龍', '@阿麒 幫我接龍12/17 來賓 某某海南雞飯 王小美', '@阿麒 來賓要填問卷嗎', '@阿麒 座位']) {
    assert.equal(guestListRequest(text, '2026-12-09'), undefined, text);
  }
});

test('執事 column: a purpose alone is not a host, a name alone is', () => {
  const text = '2026.12.3人才接龍🔥\n來賓/專業別/引薦人/關係指數/加入意願/執事\n1.甲小一/木工/小樹/4/2/聽簡報\n2.乙小二/保險/又帆/3/3/廷軒\n3.丙小三/餐飲/柏詠/5/3/認識BNI\n4.丁小四/花藝/子宜/2/2/Mecco';
  const [chain] = parseTalentChains(text, { today: TODAY });
  assert.deepEqual(
    chain.entries.map((entry) => [entry.purpose, entry.host]),
    [
      ['聽簡報', null],
      [null, '廷軒'],
      ['認識BNI', null],
      [null, 'Mecco'],
    ],
  );
});

// 2026-12-09: "❌1. 艾小蓉Eliza/…（生病改約下一次）" was recorded as a new guest named "❌1. 艾小蓉Eliza".
test('❌ in front of a line cancels that guest instead of adding one', () => {
  const before = parseTalentChains(
    '2026.12.10 人才接龍🔥\n姓名/專業別/引薦人/關係指數/加入意願/尋求合作\n1. 艾小蓉Eliza/身心靈平台/Mecco/1/3/認識BNI\n2.陳小中／木工／志誠／4／2／聽簡報',
    { today: '2026-12-04' },
  )[0];
  const after = parseTalentChains(
    '2026.12.10 人才接龍🔥\n姓名/專業別/引薦人/關係指數/加入意願/尋求合作\n❌1. 艾小蓉Eliza/身心靈平台/Mecco/1/3/認識BNI （生病改約下一次）\n2.陳小中／木工／志誠／4／2／聽簡報\n3.✖️林小芸/花藝/子宜/2/2/認識BNI',
    { today: '2026-12-09' },
  )[0];

  const [eliza, chen, lin] = after.entries;
  assert.equal(eliza.guestName, '艾小蓉');
  assert.equal(eliza.englishName, 'Eliza');
  assert.equal(eliza.number, 1);
  assert.equal(eliza.cancelled, true);
  assert.equal(chen.cancelled, undefined);
  assert.equal(lin.guestName, '林小芸');
  assert.equal(lin.cancelled, true);

  const merged = mergeChainEntries(before.entries, after.entries);
  assert.deepEqual(merged.cancelled.map((entry) => entry.guestName), ['艾小蓉']);
  assert.deepEqual(merged.added, []); // 林小芸 was never recorded: nothing to cancel, nothing to add
  assert.deepEqual(merged.unchanged.map((entry) => entry.guestName), ['陳小中']);
});

// Duty roster and 英雄榜 posts (資訊組, 公開討論區), shapes from 2026-12-04 and 12-09 with made-up names.
test('duty post: date on its own line, one role per line, mentions', () => {
  const text = '12/10\n值日生 @Johnson🌾 \n音控 @! chris 吳小綱 \n攝影 @風來のＫＩＲＩＮー小尚 \n再麻煩各位唷';
  assert.deepEqual(parseDutyPost(text, '2026-12-10'), { duty: ['Johnson🌾'], sound: ['! chris 吳小綱'], photo: ['風來のＫＩＲＩＮー小尚'] });
  assert.equal(parseDutyPost(text, '2026-12-17'), null);
});

test('duty post: one line, and the table after a chain', () => {
  assert.deepEqual(parseDutyPost('12/10 值日生 @Amy 聲控 @Max 攝影 @Ken 再麻煩各位唷', '2026-12-10'), { duty: ['Amy'], sound: ['Max'], photo: ['Ken'] });
  const table = '日期   值日生   音控   攝影\n12/3   子小  振小   政小\n12/10   甲一  乙二   丙三';
  assert.deepEqual(parseDutyPost(table, '2026-12-10'), { duty: ['甲一'], sound: ['乙二'], photo: ['丙三'] });
});

test('duty post: a guest working in 婚禮攝影 is not the photographer', () => {
  assert.equal(parseDutyPost('2026.12.10 人才接龍🔥\n姓名/專業別/引薦人\n1.王小明/婚禮攝影/又帆/3/3/認識BNI', '2026-12-10'), null);
});

test('英雄榜: dated title, several arrow lines, in order; an undated copy is skipped', () => {
  const text = '12/10英雄榜\n家小👉宇小👉孟小\n睿小👉建小\n提醒於30秒簡報前\n依順序列隊';
  assert.deepEqual(parseHeroPost(text, '2026-12-10'), ['家小', '宇小', '孟小', '睿小', '建小']);
  assert.deepEqual(parseHeroPost('1210英雄榜\n甲一👉乙二', '2026-12-10'), ['甲一', '乙二']);
  assert.equal(parseHeroPost('家小👉宇小\n享受英雄榜的高光時刻', '2026-12-10'), null);
  assert.equal(parseHeroPost('12/3英雄榜\n家小👉柏小', '2026-12-10'), null);
});
