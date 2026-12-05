import 'server-only';

import {
  LIGHT_LABEL,
  METRIC_INFO,
  cheapestImprovement,
  formatScoreNumber,
  maxScoreOf,
  nextLightTarget,
  type Light,
  type MetricResult,
} from '@/lib/tbx/scoring';
import { liffLink } from '@/server/reminders/flex';
import { getMemberScorecard, getPalmsFreshness, getScorecardOverview, type PalmsFreshness, type TrendPoint } from '@/server/tbx/scorecard';
import { objectSchema, type AgentTool } from '@/server/agent/tools';

/**
 * 燈號（PALMS scorecard）for 阿麒. Two tools with different reach (ARC-009 §7.1):
 * - `get_scorecard`: 阿麒工作室 only. Leaders see the whole chapter, the same as /console/scorecard.
 * - `get_my_scorecard`: a LINE private chat only. The member comes from MemberIdentity (context.memberId),
 *   never from the model, and only that member's own numbers come back, the same as /me/scorecard.
 * No LINE group gets either: everyone in a group would read the answer.
 */

function asObject(input: unknown): Record<string, unknown> {
  return input && typeof input === 'object' && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
}

function light(value: Light | null) {
  return value ? LIGHT_LABEL[value] : null;
}

function metricForAQi(metric: MetricResult) {
  const info = METRIC_INFO[metric.key];
  return {
    metric: info.label,
    windowTotal: `${formatScoreNumber(metric.raw)} ${info.unit}`,
    perWeek: metric.basis === 'perWeek' ? formatScoreNumber(metric.value, 2) : null,
    points: `${formatScoreNumber(metric.points)} / ${metric.max}`,
    nextStep: metric.next ? `再 ${metric.next.need} ${info.unit}可以 +${formatScoreNumber(metric.next.gain)} 分` : metric.points >= metric.max ? '已經滿分' : null,
  };
}

function trendForAQi(trend: TrendPoint[]) {
  return trend.slice(-6).map((point) => ({ period: point.short, light: LIGHT_LABEL[point.light], score: formatScoreNumber(point.score) }));
}

function key(value: string) {
  return value.normalize('NFKC').replace(/\s+/g, '').toLowerCase();
}

const RULE_NOTE = '燈號是近 6 期 PALMS 的滾動計分（綠、黃、紅、灰）。規則還是預設示意版時要提醒幹部到燈號頁調整。';

/**
 * How old the numbers are (owner, 2026-12-05): the lights only change when a leader uploads PALMS, so every
 * answer says what date the data runs to, and warns when it is old.
 */
function freshnessForAQi(freshness: PalmsFreshness | null, audience: 'leader' | 'member') {
  if (!freshness) return null;
  const who = audience === 'leader' ? '請到燈號頁從 BNI Connect 匯出最新的 PALMS 上傳' : '可以提醒幹部更新 PALMS';
  return {
    dataUpTo: freshness.dataUntil,
    daysOld: freshness.daysOld,
    newestPeriod: `${freshness.label}${freshness.isPartial ? '（期中匯出）' : ''}`,
    warning: freshness.stale
      ? `PALMS 資料只到 ${freshness.dataUntil}，已經 ${freshness.daysOld} 天沒有更新，燈號可能和現在不一樣，${who}。`
      : freshness.isPartial
        ? `最新一期是期中匯出的數字（到 ${freshness.dataUntil}），月底後重新匯出才完整。`
        : null,
  };
}

const FRESHNESS_NOTE = '回答燈號時，先說資料到哪一天（freshness.dataUpTo）。freshness.warning 不是空的，一定要照著提醒。';

const chapterScorecardTool: AgentTool = {
  name: 'get_scorecard',
  description:
    '查分會的燈號（PALMS 計分）：member 給空字串時列出全分會每位夥伴的燈號、分數、和上一期比較；給姓名時列出這位夥伴各項指標（出席、引薦、來賓、一對一、CEU）、差多少升燈、近幾期走勢。只在阿麒工作室給幹部用，結果不要貼到 LINE 群組。',
  inputSchema: objectSchema({ member: { type: 'string', description: '夥伴姓名；全分會就給空字串' } }),
  async run(input) {
    const overview = await getScorecardOverview();
    if (!overview) return JSON.stringify({ data: false, note: '還沒有確認過的 PALMS 資料，請幹部到燈號頁匯入並確認。' });
    const raw = asObject(input);
    const name = typeof raw.member === 'string' ? raw.member.trim().slice(0, 40) : '';
    const header = {
      freshness: freshnessForAQi(await getPalmsFreshness(), 'leader'),
      rule: overview.rule.name,
      rulePlaceholder: overview.rule.isPlaceholder,
      period: overview.selected.label,
      window: `${overview.window.firstLabel} 到 ${overview.window.lastLabel}（${overview.window.periodsUsed}/${overview.window.size} 期，${overview.window.weeks} 週）`,
      previousPeriod: overview.previousLabel,
      note: `${RULE_NOTE} ${FRESHNESS_NOTE}`,
    };
    if (!name) {
      const members = [...overview.members].sort((a, b) => b.score - a.score);
      return JSON.stringify({
        ...header,
        distribution: Object.fromEntries(Object.entries(overview.distribution).map(([k, count]) => [LIGHT_LABEL[k as Light], count])),
        members: members.map((member) => ({
          name: member.name,
          light: LIGHT_LABEL[member.light],
          score: formatScoreNumber(member.score),
          previousLight: light(member.previousLight),
          dropped: member.dropped,
        })),
        unmatchedRows: overview.unmatchedCount,
      });
    }
    const wanted = key(name);
    const matches = overview.members.filter((member) => key(member.name) === wanted);
    const found = matches.length === 1 ? matches : overview.members.filter((member) => key(member.name).includes(wanted));
    if (found.length !== 1) {
      return JSON.stringify({ found: false, candidates: found.map((member) => member.name).slice(0, 8), note: '這一期的 PALMS 沒有這位夥伴，或名字不只一位符合。' });
    }
    const member = found[0];
    const result = { score: member.score, light: member.light, maxScore: maxScoreOf(overview.rule.config), metrics: member.metrics };
    const target = nextLightTarget(overview.rule.config, member.score);
    const cheapest = cheapestImprovement(result);
    return JSON.stringify({
      ...header,
      name: member.name,
      light: LIGHT_LABEL[member.light],
      score: formatScoreNumber(member.score),
      previousLight: light(member.previousLight),
      dropped: member.dropped,
      nextLight: target ? `再 ${formatScoreNumber(target.need)} 分升到${LIGHT_LABEL[target.light]}` : null,
      easiestStep: cheapest ? `${METRIC_INFO[cheapest.key].label}：再 ${cheapest.next.need} ${METRIC_INFO[cheapest.key].unit}` : null,
      metrics: member.metrics.map(metricForAQi),
      trend: trendForAQi(member.trend),
    });
  },
};

const myScorecardTool: AgentTool = {
  name: 'get_my_scorecard',
  description:
    '查正在跟你私訊的這位夥伴自己的燈號：燈號、分數、各項指標、差多少升燈、近幾期走勢。只能查他自己，查不到別人的燈號。',
  inputSchema: objectSchema(),
  async run(_input, context) {
    // Only the bound member of this private chat; the tool takes no name on purpose.
    if (!context.memberId) throw new Error('要先綁定會員身分，才能查自己的燈號。');
    const card = await getMemberScorecard(context.memberId);
    // LINE links open in LIFF; on the website (no origin) the page path is enough.
    const page = context.origin ? liffLink(context.origin, '/me/scorecard') : '/me/scorecard';
    if (card.state === 'no-data') return JSON.stringify({ data: false, note: '分會還沒有確認過的 PALMS 資料。', page });
    if (card.state === 'no-rows') return JSON.stringify({ data: false, note: `最新一期（${card.latestLabel}）的 PALMS 裡沒有你的資料，可以請幹部確認。`, page });
    return JSON.stringify({
      name: context.memberName ?? null,
      freshness: freshnessForAQi(await getPalmsFreshness(), 'member'),
      period: card.period.label,
      isLatest: card.isLatest,
      latestPeriod: card.latestLabel,
      light: LIGHT_LABEL[card.result.light],
      score: formatScoreNumber(card.result.score),
      previousLight: light(card.previousLight),
      nextLight: card.nextTarget ? `再 ${formatScoreNumber(card.nextTarget.need)} 分升到${LIGHT_LABEL[card.nextTarget.light]}` : null,
      easiestStep: card.cheapest ? `${METRIC_INFO[card.cheapest.key].label}：再 ${card.cheapest.next.need} ${METRIC_INFO[card.cheapest.key].unit}` : null,
      metrics: card.result.metrics.map(metricForAQi),
      trend: trendForAQi(card.trend),
      window: `近 ${card.periodsWithData}/${card.windowSize} 期，${card.weeks} 週`,
      page,
      note: `${RULE_NOTE} ${FRESHNESS_NOTE} 回答時附上 page，讓他看完整的燈號頁。`,
    });
  },
};

export const STUDIO_SCORECARD_TOOLS: AgentTool[] = [chapterScorecardTool];
export const DIRECT_SCORECARD_TOOLS: AgentTool[] = [myScorecardTool];
