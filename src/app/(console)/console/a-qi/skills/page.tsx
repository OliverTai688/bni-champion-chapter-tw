import { Download, FileJson } from 'lucide-react';
import Link from 'next/link';
import { ActionForm, SubmitButton } from '@/components/tbx/client';
import { LeaderOnlyNotice } from '@/components/tbx/members/leader-only';
import { Card, PageHeader, Stat } from '@/components/tbx/ui';
import { formatDateTime } from '@/lib/tbx/labels';
import { prisma } from '@/server/db/prisma';
import {
  A_QI_SKILLS,
  SKILL_PLACE_LABEL,
  STUDIO_PLACE,
  WEBSITE_PLACE,
  TRACKING_START,
  isSkillOn,
  loadSkillUsage,
  reviewPeriods,
  toolsWithoutSkill,
  type AQiSkill,
  type PlaceRequests,
  type ReviewPeriod,
  type SkillUsage,
} from '@/server/a-qi/skills';
import { ALL_A_QI_TOOLS } from '@/server/a-qi/studio-tools';
import { isLeader } from '@/server/tbx/viewer';
import { setGroupSkillAction } from './actions';

// 阿麒會的技能、在哪些群組用過，以及逐群組開關（幹部）。

const DIRECT_PLACE = 'direct';
const NO_USAGE: SkillUsage = { calls: 0, estimated: 0, records: 0, lastUsedAt: null };
const NO_REQUESTS: PlaceRequests = { total: 0, noSkill: 0, estimated: 0 };
const ALL_PERIODS = 'all';

type SearchParams = Promise<{ period?: string | string[] }>;

type Chat = {
  id: string;
  kind: string;
  name: string | null;
  leftAt: Date | null;
  aiChatEnabled: boolean | null;
  remindersEnabled: boolean | null;
  disabledSkills: string[];
};

function addUsage(a: SkillUsage, b: SkillUsage): SkillUsage {
  const lastUsedAt = !a.lastUsedAt ? b.lastUsedAt : !b.lastUsedAt ? a.lastUsedAt : a.lastUsedAt > b.lastUsedAt ? a.lastUsedAt : b.lastUsedAt;
  return { calls: a.calls + b.calls, estimated: a.estimated + b.estimated, records: a.records + b.records, lastUsedAt };
}

function addRequests(a: PlaceRequests, b: PlaceRequests): PlaceRequests {
  return { total: a.total + b.total, noSkill: a.noSkill + b.noSkill, estimated: a.estimated + b.estimated };
}

/** A count; `*` marks counts that include estimates from before tracking started. */
function Count({ value, estimated }: { value: number; estimated?: number }) {
  if (!value) return <>—</>;
  return (
    <>
      {value}
      {estimated ? (
        <span className="text-tb-faint" title={`其中 ${estimated} 次是推估`}>
          *
        </span>
      ) : null}
    </>
  );
}

function UsageCells({ usage }: { usage: SkillUsage }) {
  return (
    <>
      <td className="tb-num">
        <Count value={usage.calls} estimated={usage.estimated} />
      </td>
      <td className="tb-num">{usage.records || '—'}</td>
      <td className="text-xs text-tb-muted">{usage.lastUsedAt ? formatDateTime(usage.lastUsedAt) : '—'}</td>
    </>
  );
}

function SkillCard({ skill, chats, byPlace }: { skill: AQiSkill; chats: Chat[]; byPlace: Map<string, SkillUsage> }) {
  const inGroups = skill.places.includes('group');
  const groups = inGroups
    ? chats.filter((chat) => (chat.kind === 'group' || chat.kind === 'room') && (!chat.leftAt || byPlace.has(chat.id)))
    : [];
  const direct = byPlace.get(DIRECT_PLACE) ?? NO_USAGE;
  const extraRows = [
    skill.places.includes('studio') ? { key: STUDIO_PLACE, label: SKILL_PLACE_LABEL.studio, usage: byPlace.get(STUDIO_PLACE) ?? NO_USAGE } : null,
    skill.places.includes('direct') ? { key: DIRECT_PLACE, label: '私訊（所有夥伴合計）', usage: direct } : null,
    skill.places.includes('website') ? { key: WEBSITE_PLACE, label: '我的 AI（所有夥伴合計）', usage: byPlace.get(WEBSITE_PLACE) ?? NO_USAGE } : null,
  ].filter((row): row is NonNullable<typeof row> => Boolean(row));
  const usedIn = groups.filter((chat) => byPlace.has(chat.id)).length;

  return (
    <Card
      title={skill.name}
      aside={
        <>
          {skill.places.map((place) => (
            <span key={place} className="tb-chip tb-chip-plain">
              {SKILL_PLACE_LABEL[place]}
            </span>
          ))}
          {inGroups ? <span>{usedIn} 個群組用過</span> : null}
        </>
      }
      bodyClassName="p-0"
    >
      <div className="flex flex-col gap-2 px-4 pt-3 pb-3 text-sm">
        <p>{skill.summary}</p>
        {skill.needs ? <p className="text-xs text-tb-muted">誰能用：{skill.needs}</p> : null}
        {skill.passive ? <p className="text-xs text-tb-muted">不用 @阿麒 也會做：{skill.passive}</p> : null}
        <p className="flex flex-wrap gap-1 text-xs text-tb-faint">
          工具：
          {skill.tools.map((tool) => (
            <code key={tool} className="rounded bg-tb-bg px-1">
              {tool}
            </code>
          ))}
        </p>
        <p className="text-xs">
          <a href={`/console/a-qi/skills/export?skill=${skill.id}`} target="_blank" rel="noreferrer" className="text-tb-gold underline">
            看這項技能的 SKILL.md
          </a>
        </p>
        {skill.control === 'fixed' ? (
          <p className="text-xs text-tb-faint">{inGroups ? '基本能力，在開啟 AI 對話的群組都會有，不能單獨關閉。' : '只在阿麒工作室使用，不會出現在 LINE 群組。'}</p>
        ) : null}
        {skill.control === 'reminders' ? <p className="text-xs text-tb-faint">這裡的開關和「提醒」頁的群組提醒開關是同一個。</p> : null}
      </div>
      <div className="tb-table-wrap border-t border-tb-line">
        <table className="tb-table">
          <thead>
            <tr>
              <th>在哪裡</th>
              <th>狀態</th>
              <th>使用次數</th>
              <th>留下的紀錄</th>
              <th>最近一次</th>
              {skill.control !== 'fixed' && inGroups ? <th aria-label="開關" /> : null}
            </tr>
          </thead>
          <tbody>
            {groups.map((chat) => {
              const on = isSkillOn(chat, skill.id);
              const aiOff = chat.aiChatEnabled !== true;
              return (
                <tr key={chat.id}>
                  <td>
                    <Link href={`/console/a-qi/groups/${chat.id}`} className="font-semibold">
                      {chat.name ?? (chat.kind === 'room' ? '多人聊天室' : '未命名群組')}
                    </Link>
                  </td>
                  <td className="text-xs">
                    {chat.leftAt ? (
                      <span className="tb-chip">已離開</span>
                    ) : on ? (
                      <span className="tb-chip tb-chip-present">開啟</span>
                    ) : (
                      <span className="tb-chip tb-chip-plain">關閉</span>
                    )}
                    {!chat.leftAt && on && aiOff ? <div className="mt-1 text-tb-faint">AI 對話已關，@阿麒 不會用到</div> : null}
                  </td>
                  <UsageCells usage={byPlace.get(chat.id) ?? NO_USAGE} />
                  {skill.control !== 'fixed' ? (
                    <td>
                      {chat.leftAt ? null : (
                        <ActionForm action={setGroupSkillAction} quietSuccess>
                          <input type="hidden" name="chatId" value={chat.id} />
                          <input type="hidden" name="skill" value={skill.id} />
                          <input type="hidden" name="enable" value={on ? 'false' : 'true'} />
                          <SubmitButton plain className="tb-btn-sm" pendingText="…">
                            {on ? '關閉' : '開啟'}
                          </SubmitButton>
                        </ActionForm>
                      )}
                    </td>
                  ) : null}
                </tr>
              );
            })}
            {extraRows.map((row) => (
              <tr key={row.key}>
                <td className="font-semibold">{row.label}</td>
                <td className="text-xs">
                  <span className="tb-chip tb-chip-present">開啟</span>
                </td>
                <UsageCells usage={row.usage} />
                {skill.control !== 'fixed' && inGroups ? <td /> : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

type Place = { key: string; label: string; href?: string; left?: boolean };

/** Rows: groups, 阿麒工作室, private chats. Columns: requests, each skill, requests with no skill. */
function UsageMatrix({
  places,
  usage,
  requests,
}: {
  places: Place[];
  usage: Map<string, Map<string, SkillUsage>>;
  requests: Map<string, PlaceRequests>;
}) {
  const total = places.reduce((sum, place) => addRequests(sum, requests.get(place.key) ?? NO_REQUESTS), NO_REQUESTS);
  const skillTotal = (skillId: string) =>
    places.reduce((sum, place) => addUsage(sum, usage.get(skillId)?.get(place.key) ?? NO_USAGE), NO_USAGE);
  return (
    <div className="tb-table-wrap">
      <table className="tb-table">
        <thead>
          <tr>
            <th>在哪裡</th>
            <th>請求阿麒</th>
            {A_QI_SKILLS.map((skill) => (
              <th key={skill.id}>{skill.name}</th>
            ))}
            <th>沒用到技能</th>
          </tr>
        </thead>
        <tbody>
          {places.map((place) => {
            const row = requests.get(place.key) ?? NO_REQUESTS;
            return (
              <tr key={place.key}>
                <td>
                  {place.href ? (
                    <Link href={place.href} className="font-semibold">
                      {place.label}
                    </Link>
                  ) : (
                    <span className="font-semibold">{place.label}</span>
                  )}
                  {place.left ? <span className="ml-1 text-xs text-tb-faint">已離開</span> : null}
                </td>
                <td className="tb-num">
                  <Count value={row.total} estimated={row.estimated} />
                </td>
                {A_QI_SKILLS.map((skill) => {
                  const cell = usage.get(skill.id)?.get(place.key) ?? NO_USAGE;
                  return (
                    <td key={skill.id} className="tb-num">
                      <Count value={cell.calls} estimated={cell.estimated} />
                    </td>
                  );
                })}
                <td className="tb-num">{row.noSkill || '—'}</td>
              </tr>
            );
          })}
          <tr>
            <td className="font-semibold">合計</td>
            <td className="tb-num font-semibold">
              <Count value={total.total} estimated={total.estimated} />
            </td>
            {A_QI_SKILLS.map((skill) => {
              const cell = skillTotal(skill.id);
              return (
                <td key={skill.id} className="tb-num font-semibold">
                  <Count value={cell.calls} estimated={cell.estimated} />
                </td>
              );
            })}
            <td className="tb-num font-semibold">{total.noSkill || '—'}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/** Folds every private chat into one `direct` place, so the page shows 私訊 as one row. */
function foldDirect<T>(byPlace: Map<string, T>, directIds: Set<string>, add: (a: T, b: T) => T, empty: T) {
  const out = new Map<string, T>();
  let direct = empty;
  for (const [place, value] of byPlace) {
    if (directIds.has(place)) direct = add(direct, value);
    else out.set(place, value);
  }
  if (direct !== empty) out.set(DIRECT_PLACE, direct);
  return out;
}

function first(value: string | string[] | undefined) {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? '';
}

export default async function AQiSkillsPage({ searchParams }: { searchParams: SearchParams }) {
  if (!(await isLeader())) return <LeaderOnlyNotice />;
  const periods = reviewPeriods();
  const wanted = first((await searchParams).period);
  const period: ReviewPeriod | null = wanted === ALL_PERIODS ? null : (periods.find((item) => item.key === wanted) ?? periods[0] ?? null);
  const previous = period ? (periods[periods.indexOf(period) + 1] ?? null) : null;

  const [current, before, chats] = await Promise.all([
    loadSkillUsage({ since: period?.since ?? null, until: period?.until ?? null }),
    previous ? loadSkillUsage({ since: previous.since, until: previous.until }) : Promise.resolve(null),
    prisma.lineChat.findMany({
      orderBy: { joinedAt: 'asc' },
      select: { id: true, kind: true, name: true, leftAt: true, aiChatEnabled: true, remindersEnabled: true, disabledSkills: true },
    }),
  ]);
  const { seenTools } = current;
  const directIds = new Set(chats.filter((chat) => chat.kind === 'user').map((chat) => chat.id));
  const usage = new Map([...current.usage].map(([skill, byPlace]) => [skill, foldDirect(byPlace, directIds, addUsage, NO_USAGE)]));
  const requests = foldDirect(current.requests, directIds, addRequests, NO_REQUESTS);
  const totalRequests = [...requests.values()].reduce((sum, row) => sum + row.total, 0);
  const previousRequests = before ? [...before.requests.values()].reduce((sum, row) => sum + row.total, 0) : null;

  const unfiled = toolsWithoutSkill(ALL_A_QI_TOOLS.map((tool) => tool.name).concat([...seenTools]));
  const groupIds = new Set(chats.filter((chat) => chat.kind === 'group' || chat.kind === 'room').map((chat) => chat.id));
  const activeGroups = chats.filter((chat) => groupIds.has(chat.id) && !chat.leftAt).length;
  const groupsWithUsage = [...requests.keys()].filter((place) => groupIds.has(place)).length;
  const turnedOff = chats.filter((chat) => groupIds.has(chat.id) && !chat.leftAt).reduce((total, chat) => total + (chat.disabledSkills ?? []).length + (chat.remindersEnabled === false ? 1 : 0), 0);
  const places: Place[] = [
    ...chats
      .filter((chat) => groupIds.has(chat.id) && (!chat.leftAt || requests.has(chat.id)))
      .map((chat) => ({
        key: chat.id,
        label: chat.name ?? (chat.kind === 'room' ? '多人聊天室' : '未命名群組'),
        href: `/console/a-qi/groups/${chat.id}`,
        left: Boolean(chat.leftAt),
      })),
    { key: STUDIO_PLACE, label: SKILL_PLACE_LABEL.studio },
    { key: DIRECT_PLACE, label: '私訊（所有夥伴合計）' },
    { key: WEBSITE_PLACE, label: '我的 AI（所有夥伴合計）' },
  ];
  const showsEstimates = !period || period.since < TRACKING_START;
  const periodLabel = period ? period.label : '全部';
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow="阿麒工作室"
        title="技能"
        description="阿麒會做的事，每一項是一組工具加上使用說明，寫在程式裡。阿麒不會自己在群組裡學會新技能；在群組裡累積的是記憶（記憶頁）和接龍、座位交代這些紀錄。這裡可以看每項技能在哪些群組用過，並逐群組開關。"
      />

      <nav aria-label="期間" className="tb-tabs">
        {periods.map((item) => (
          <Link
            key={item.key}
            href={`/console/a-qi/skills?period=${item.key}`}
            className="tb-tab"
            aria-current={period?.key === item.key ? 'page' : undefined}
          >
            {item.label}
            {item === periods[0] ? '（本期）' : ''}
          </Link>
        ))}
        <Link href={`/console/a-qi/skills?period=${ALL_PERIODS}`} className="tb-tab" aria-current={period ? undefined : 'page'}>
          全部
        </Link>
      </nav>

      <Card title={`使用紀錄・${periodLabel}`} aside={<span>每兩週一期，台灣時間</span>} bodyClassName="p-0">
        <div className="flex flex-col gap-3 px-4 pt-3 pb-3 text-sm">
          <div className="flex flex-wrap gap-y-3">
            <Stat
              value={totalRequests}
              label="請求阿麒"
              hint={previous && previousRequests !== null ? `前一期（${previous.label}）${previousRequests} 次` : undefined}
            />
            <Stat value={groupsWithUsage} total={activeGroups} label="用過阿麒的群組" />
            <Stat value={A_QI_SKILLS.length} label="技能" />
            <Stat value={turnedOff} label="群組裡關掉的技能" />
          </div>
          <p className="text-xs text-tb-muted">
            請求阿麒：在群組 @阿麒、私訊阿麒、在工作室發文，一則算一次。一次請求用到某項技能，那項技能就加一次；用到兩項就各加一次，所以技能加起來會比請求多。沒用到技能：打招呼、問阿麒是誰、服務範圍外的問題。每次請求都會即時記下。
          </p>
          {showsEstimates ? (
            <p className="text-xs text-tb-muted">
              * 含推估：{formatDateTime(TRACKING_START)} 以前還沒有記錄阿麒用了哪個工具，這段時間的請求依留下的紀錄（座位表草稿、提醒、記憶）和請求裡的關鍵字歸類。之後的次數是實際紀錄。
            </p>
          ) : null}
        </div>
        <div className="border-t border-tb-line">
          <UsageMatrix places={places} usage={usage} requests={requests} />
        </div>
      </Card>

      <Card title="分享與維護">
        <div className="flex flex-col gap-3 text-sm">
          <div className="flex flex-col gap-2">
            <p className="font-semibold">分享給其他 AI</p>
            <p className="text-xs text-tb-muted">
              匯出成 Agent Skills 格式：每項技能一個資料夾、裡面一份 SKILL.md，加上機器可讀的 skills.json（含每個工具的參數格式）。只包含技能的做法和工具說明，不含記憶、群組訊息或會員姓名。其他 AI 沒有阿麒的工具時，只能照做法回答，不能寫進分會資料。
            </p>
            <div className="flex flex-wrap gap-2">
              <a href="/console/a-qi/skills/export" className="tb-btn tb-btn-gold no-underline" download>
                <Download className="size-4" aria-hidden />
                下載全部技能（.zip）
              </a>
              <a href="/console/a-qi/skills/export?format=json" className="tb-btn no-underline" target="_blank" rel="noreferrer">
                <FileJson className="size-4" aria-hidden />
                skills.json
              </a>
            </div>
          </div>
          {unfiled.length > 0 ? (
            <p className="text-xs text-tb-bad">
              還沒歸到任何技能的工具：{unfiled.join('、')}。請在 src/server/a-qi/skills.ts 歸類。
            </p>
          ) : null}
          <p className="text-xs text-tb-muted">下面每項技能的使用次數、留下的紀錄和最近一次，都是「{periodLabel}」這段期間的。</p>
        </div>
      </Card>

      {A_QI_SKILLS.map((skill) => (
        <SkillCard key={skill.id} skill={skill} chats={chats} byPlace={usage.get(skill.id) ?? new Map()} />
      ))}
    </div>
  );
}
