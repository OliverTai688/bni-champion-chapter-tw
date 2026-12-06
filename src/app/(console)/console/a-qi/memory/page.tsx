import { ActionForm, ConfirmSubmit, SubmitButton } from '@/components/tbx/client';
import { LeaderOnlyNotice } from '@/components/tbx/members/leader-only';
import { Card, Empty, PageHeader } from '@/components/tbx/ui';
import { formatDateTime } from '@/lib/tbx/labels';
import {
  MAX_MEMORY_LENGTH,
  MEMORY_SCOPES,
  MEMORY_SCOPE_LABEL,
  isMemoryScope,
  listActiveMemories,
  listPendingRules,
  listReplacedRules,
  memoryTexts,
} from '@/server/a-qi/memory';
import { isLeader } from '@/server/tbx/viewer';
import { deleteMemoryAction, restoreRuleAction, reviewPendingRuleAction, saveMemoryAction } from '../actions';

function ScopeSelect({ id, value }: { id: string; value?: string }) {
  return (
    <select id={id} name="scope" className="tb-select" defaultValue={value ?? 'seating'} aria-label="類別">
      {MEMORY_SCOPES.map((scope) => (
        <option key={scope} value={scope}>
          {MEMORY_SCOPE_LABEL[scope]}
        </option>
      ))}
    </select>
  );
}

export default async function AQiMemoryPage() {
  if (!(await isLeader())) return <LeaderOnlyNotice />;
  const [memories, pending, replaced] = await Promise.all([listActiveMemories(), listPendingRules(), listReplacedRules()]);
  const related = await memoryTexts([...pending.flatMap((rule) => rule.replaces ?? []), ...replaced.map((rule) => rule.replacedById).filter((id): id is string => Boolean(id))]);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow="阿麒工作室"
        title="記憶"
        description="阿麒每次工作都會參考這些偏好和慣例。阿麒在交流區聽到長期適用的偏好時會自己記下來；你們可以在這裡修改、刪除或新增。"
      />

      {pending.length > 0 ? (
        <Card title="待確認的座位規則更動" aside={<span>{pending.length} 件</span>} bodyClassName="p-0">
          <ul className="flex flex-col">
            {pending.map((rule) => (
              <li key={rule.id} className="flex flex-col gap-2 border-b border-tb-line px-4 py-3 last:border-b-0">
                <p className="text-xs text-tb-faint">
                  {rule.createdBy} 在 LINE 提出・{formatDateTime(rule.createdAt)}。採用前，原本的規則照常有效。
                </p>
                {(rule.replaces ?? []).map((id) => (
                  <p key={id} className="text-sm text-tb-muted">
                    原本：{related.get(id) ?? '（這條規則已經不在了）'}
                  </p>
                ))}
                <p className="text-sm font-semibold">改成：{rule.text}</p>
                <div className="flex flex-wrap gap-2">
                  <ActionForm action={reviewPendingRuleAction}>
                    <input type="hidden" name="id" value={rule.id} />
                    <input type="hidden" name="decision" value="adopt" />
                    <SubmitButton>採用</SubmitButton>
                  </ActionForm>
                  <ActionForm action={reviewPendingRuleAction}>
                    <input type="hidden" name="id" value={rule.id} />
                    <input type="hidden" name="decision" value="reject" />
                    <SubmitButton plain>不採用</SubmitButton>
                  </ActionForm>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <Card title="新增" bodyClassName="p-4">
        <ActionForm action={saveMemoryAction} resetOnSuccess className="flex flex-col gap-2 md:flex-row md:items-start">
          <ScopeSelect id="memory-new-scope" />
          <textarea
            name="text"
            className="tb-textarea md:flex-1"
            rows={2}
            maxLength={MAX_MEMORY_LENGTH}
            required
            aria-label="要記住的內容"
            placeholder="例：攝影排在中間走道偏後的位置"
          />
          <SubmitButton>新增</SubmitButton>
        </ActionForm>
      </Card>

      <Card title="阿麒記住的事" aside={<span>{memories.length} 件</span>} bodyClassName="p-0">
        {memories.length === 0 ? (
          <div className="p-4">
            <Empty title="還沒有記憶" hint="在交流區告訴阿麒長期適用的偏好，例如「以後新夥伴都排在導師正後方」。" />
          </div>
        ) : (
          <ul className="flex flex-col">
            {memories.map((memory) => (
              <li key={memory.id} className="flex flex-col gap-2 border-b border-tb-line px-4 py-3 last:border-b-0">
                <ActionForm action={saveMemoryAction} className="flex flex-col gap-2 md:flex-row md:items-start">
                  <input type="hidden" name="id" value={memory.id} />
                  <ScopeSelect id={`memory-${memory.id}-scope`} value={isMemoryScope(memory.scope) ? memory.scope : undefined} />
                  <textarea
                    name="text"
                    className="tb-textarea md:flex-1"
                    rows={2}
                    maxLength={MAX_MEMORY_LENGTH}
                    required
                    defaultValue={memory.text}
                    aria-label="記憶內容"
                  />
                  <SubmitButton plain>儲存</SubmitButton>
                </ActionForm>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-tb-faint">
                  <span>
                    {memory.createdBy} 記下・{formatDateTime(memory.createdAt)}
                    {memory.updatedBy ? `・${memory.updatedBy} 修改於 ${formatDateTime(memory.updatedAt)}` : ''}
                  </span>
                  <ActionForm action={deleteMemoryAction}>
                    <input type="hidden" name="id" value={memory.id} />
                    <ConfirmSubmit confirmText="確定刪除">刪除</ConfirmSubmit>
                  </ActionForm>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {replaced.length > 0 ? (
        <Card title="被取代的座位規則" aside={<span>最近 {replaced.length} 條</span>} bodyClassName="p-0">
          <ul className="flex flex-col">
            {replaced.map((rule) => (
              <li key={rule.id} className="flex flex-col gap-1 border-b border-tb-line px-4 py-3 last:border-b-0">
                <p className="text-sm text-tb-muted line-through">{rule.text}</p>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-tb-faint">
                  <span>
                    {rule.replacedById ? `被「${related.get(rule.replacedById) ?? '另一條規則'}」取代` : '已被取代'}
                    {rule.updatedBy ? `・${rule.updatedBy}・${formatDateTime(rule.updatedAt)}` : ''}
                  </span>
                  <ActionForm action={restoreRuleAction}>
                    <input type="hidden" name="id" value={rule.id} />
                    <ConfirmSubmit confirmText="確定還原（會停用取代它的那條）">還原</ConfirmSubmit>
                  </ActionForm>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}
