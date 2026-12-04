import { Download, FileJson } from 'lucide-react';
import Link from 'next/link';
import { ActionForm, SubmitButton } from '@/components/tbx/client';
import { LeaderOnlyNotice } from '@/components/tbx/members/leader-only';
import { Card, PageHeader, Stat } from '@/components/tbx/ui';
import { formatDateTime } from '@/lib/tbx/labels';
import { prisma } from '@/server/db/prisma';
import { REMINDER_TOOLS } from '@/server/a-qi/reminder-tools';
import {
  A_QI_SKILLS,
  SKILL_PLACE_LABEL,
  STUDIO_PLACE,
  isSkillOn,
  loadSkillUsage,
  toolsWithoutSkill,
  type AQiSkill,
  type SkillUsage,
} from '@/server/a-qi/skills';
import { STUDIO_TOOLS } from '@/server/a-qi/studio-tools';
import { isLeader } from '@/server/tbx/viewer';
import { setGroupSkillAction } from './actions';

// 阿麒會的技能、在哪些群組用過，以及逐群組開關（幹部）。

const DIRECT_PLACE = 'direct';
const NO_USAGE: SkillUsage = { calls: 0, records: 0, lastUsedAt: null };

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
  return { calls: a.calls + b.calls, records: a.records + b.records, lastUsedAt };
}

function UsageCells({ usage }: { usage: SkillUsage }) {
  return (
    <>
      <td className="tb-num">{usage.calls || '—'}</td>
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
  const direct = chats
    .filter((chat) => chat.kind === 'user')
    .reduce((total, chat) => addUsage(total, byPlace.get(chat.id) ?? NO_USAGE), NO_USAGE);
  const extraRows = [
    skill.places.includes('studio') ? { key: STUDIO_PLACE, label: SKILL_PLACE_LABEL.studio, usage: byPlace.get(STUDIO_PLACE) ?? NO_USAGE } : null,
    skill.places.includes('direct') ? { key: DIRECT_PLACE, label: '私訊（所有夥伴合計）', usage: direct } : null,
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

export default async function AQiSkillsPage() {
  if (!(await isLeader())) return <LeaderOnlyNotice />;
  const [{ usage, seenTools }, chats] = await Promise.all([
    loadSkillUsage(),
    prisma.lineChat.findMany({
      orderBy: { joinedAt: 'asc' },
      select: { id: true, kind: true, name: true, leftAt: true, aiChatEnabled: true, remindersEnabled: true, disabledSkills: true },
    }),
  ]);
  const unfiled = toolsWithoutSkill([...STUDIO_TOOLS, ...REMINDER_TOOLS].map((tool) => tool.name).concat([...seenTools]));
  const groupIds = new Set(chats.filter((chat) => chat.kind === 'group' || chat.kind === 'room').map((chat) => chat.id));
  const activeGroups = chats.filter((chat) => groupIds.has(chat.id) && !chat.leftAt).length;
  const groupsWithUsage = new Set([...usage.values()].flatMap((byPlace) => [...byPlace.keys()].filter((place) => groupIds.has(place)))).size;
  const turnedOff = chats.filter((chat) => groupIds.has(chat.id) && !chat.leftAt).reduce((total, chat) => total + (chat.disabledSkills ?? []).length + (chat.remindersEnabled === false ? 1 : 0), 0);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow="阿麒工作室"
        title="技能"
        description="阿麒會做的事，每一項是一組工具加上使用說明，寫在程式裡。阿麒不會自己在群組裡學會新技能；在群組裡累積的是記憶（記憶頁）和接龍、座位交代這些紀錄。這裡可以看每項技能在哪些群組用過，並逐群組開關。"
      />

      <Card title="總覽">
        <div className="flex flex-col gap-3 text-sm">
          <div className="flex flex-wrap gap-y-3">
            <Stat value={A_QI_SKILLS.length} label="技能" />
            <Stat value={groupsWithUsage} total={activeGroups} label="用過技能的群組" />
            <Stat value={turnedOff} label="群組裡關掉的技能" />
          </div>
          <p className="text-xs text-tb-muted">
            使用次數：阿麒回覆一次用到這項技能算一次，從 2026-12-04 開始記錄。留下的紀錄：阿麒在這個群組記下的來賓、人才接龍、座位交代和提醒，包含開始記錄使用次數以前的。
          </p>
          <div className="flex flex-col gap-2 border-t border-tb-line pt-3">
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
        </div>
      </Card>

      {A_QI_SKILLS.map((skill) => (
        <SkillCard key={skill.id} skill={skill} chats={chats} byPlace={usage.get(skill.id) ?? new Map()} />
      ))}
    </div>
  );
}
