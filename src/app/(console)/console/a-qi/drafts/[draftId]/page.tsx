import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionForm, ConfirmSubmit, SubmitButton } from '@/components/tbx/client';
import { LeaderOnlyNotice } from '@/components/tbx/members/leader-only';
import { SeatDraftGrid } from '@/components/tbx/seat-draft-grid';
import { Card, PageHeader } from '@/components/tbx/ui';
import { formatDateTime } from '@/lib/tbx/labels';
import { prisma } from '@/server/db/prisma';
import { draftContent, draftReasons, draftReport, draftSetup } from '@/server/a-qi/drafts';
import { findLatestSeatMapByWeekId } from '@/server/repositories/seating-workspace-repository';
import { isObjectId } from '@/server/tbx/action';
import { isLeader } from '@/server/tbx/viewer';
import { adoptDraftAction, discardDraftAction } from '../../actions';
import { DraftChip } from '../../draft-chip';

export default async function AQiDraftPage({ params }: { params: Promise<{ draftId: string }> }) {
  if (!(await isLeader())) return <LeaderOnlyNotice />;
  const { draftId } = await params;
  if (!isObjectId(draftId)) notFound();
  const draft = await prisma.agentDraft.findUnique({ where: { id: draftId } });
  if (!draft || draft.kind !== 'seat_map' || !draft.eventKey) notFound();

  const content = draftContent(draft);
  const report = draftReport(draft);
  const reasons = draftReasons(draft);
  const setup = draftSetup(draft);
  const seatMap = await findLatestSeatMapByWeekId(draft.eventKey);
  const currentVersion = seatMap?.version ?? null;
  const changedSince = currentVersion !== draft.baseVersion;
  const problems = [
    ...(report?.ruleIssues ?? []).map((issue) => ({ severity: issue.severity, text: `${issue.seat ? `${issue.seat}：` : ''}${issue.title}，${issue.message}` })),
    ...(report?.attendanceIssues ?? []).map((issue) => ({ severity: issue.severity, text: `${issue.seat ? `${issue.seat}：` : ''}${issue.message}` })),
  ];
  const blocked = report ? !report.ok : true;
  const editorUrl = `/console/events/${draft.eventKey}/seating/grid`;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow={<Link href={`/console/a-qi/events/${draft.eventKey}`}>← 例會準備</Link>}
        title={draft.title}
        description={`阿麒在 ${formatDateTime(draft.createdAt)} 做的草稿。正式座位表和公開頁都看不到草稿，按「採用」才會存成新的正式版本。`}
        actions={<DraftChip draft={draft} />}
      />

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex flex-col gap-5">
          <Card title="阿麒的說明">
            <p className="whitespace-pre-wrap text-sm">{draft.summary || '（沒有說明）'}</p>
            {draft.openQuestions.length > 0 ? (
              <div className="mt-3">
                <div className="tb-eyebrow mb-1">需要你們決定</div>
                <ul className="list-disc pl-5 text-sm">
                  {draft.openQuestions.map((question) => (
                    <li key={question}>{question}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </Card>
          <Card title="座位表">
            <SeatDraftGrid topRoles={content.topRoles} rows={content.rows} heroes={content.heroes} />
          </Card>
          <Card title="安排的理由" bodyClassName="p-0">
            {reasons.length === 0 ? (
              <p className="p-4 text-sm text-tb-muted">阿麒沒有寫理由。</p>
            ) : (
              <ul className="flex flex-col">
                {reasons.map((reason, index) => (
                  <li key={index} className="border-b border-tb-line px-4 py-2 text-sm last:border-b-0">
                    <span className="font-semibold">{reason.target}</span>
                    <span className="text-tb-muted">：</span>
                    {reason.reason}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="flex flex-col gap-5">
          <Card title="檢查結果">
            {!report ? (
              <p className="text-sm text-tb-muted">沒有檢查結果。</p>
            ) : (
              <div className="flex flex-col gap-2 text-sm">
                <p className={report.ok ? 'text-tb-ok' : 'text-tb-bad'}>{report.ok ? '檢查通過，可以採用。' : '有沒通過的項目，要先修正才能採用。'}</p>
                {problems.length > 0 ? (
                  <ul className="flex flex-col gap-1">
                    {problems.map((problem, index) => (
                      <li key={index} className={problem.severity === 'error' ? 'text-tb-bad' : 'text-tb-muted'}>
                        {problem.severity === 'error' ? '錯誤' : '提醒'}：{problem.text}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            )}
          </Card>

          <Card title="採用">
            {draft.status === 'adopted' ? (
              <div className="flex flex-col gap-2 text-sm">
                <p>
                  {draft.adoptedBy} 在 {formatDateTime(draft.adoptedAt)} 採用了這份草稿。
                </p>
                {setup.length > 0 ? (
                  <ul className="flex flex-col gap-1">
                    {setup.map((item) => (
                      <li key={item.step} className={item.ok ? '' : 'text-tb-bad'}>
                        {item.step}：{item.message}
                      </li>
                    ))}
                  </ul>
                ) : null}
                <Link href={editorUrl} className="font-semibold">
                  打開正式座位表 →
                </Link>
                <Link href={`/console/events/${draft.eventKey}`}>這場活動的後台（公開頁、投票、禮物）→</Link>
              </div>
            ) : draft.status !== 'draft' ? (
              <p className="text-sm text-tb-muted">這份草稿已經不是待採用的版本。</p>
            ) : (
              <div className="flex flex-col gap-3 text-sm">
                <p className="text-tb-muted">
                  {currentVersion ? `採用後會存成正式座位表第 ${currentVersion + 1} 版。` : '採用後會建立這場例會的正式座位表。'}
                  之後還可以在座位表頁面手動調整。
                </p>
                {changedSince ? (
                  <p className="text-tb-bad">
                    正式座位表在草稿之後改過（現在是第 {currentVersion} 版，草稿根據的是{draft.baseVersion ? `第 ${draft.baseVersion} 版` : '沒有座位表的時候'}）。採用會覆蓋那些修改。
                  </p>
                ) : null}
                <ActionForm action={adoptDraftAction} className="flex flex-col gap-2">
                  <input type="hidden" name="id" value={draft.id} />
                  {changedSince ? <input type="hidden" name="overwrite" value="1" /> : null}
                  <label className="flex items-start gap-2 text-sm">
                    <input type="checkbox" name="setup" value="1" defaultChecked className="mt-1" />
                    <span>
                      同時登記來賓、沿用上一場沒抽完的禮物、公開活動頁、開長冠軍之星投票（公開，不用投票碼）。已經做過的會跳過。
                    </span>
                  </label>
                  <SubmitButton pendingText="採用中…" disabled={blocked}>
                    {changedSince ? '仍然採用（覆蓋）' : '採用這份草稿'}
                  </SubmitButton>
                </ActionForm>
                <ActionForm action={discardDraftAction}>
                  <input type="hidden" name="id" value={draft.id} />
                  <ConfirmSubmit confirmText="確定不採用">不採用</ConfirmSubmit>
                </ActionForm>
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
