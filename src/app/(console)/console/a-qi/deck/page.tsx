import Link from 'next/link';
import { ActionForm, SubmitButton } from '@/components/tbx/client';
import { LeaderOnlyNotice } from '@/components/tbx/members/leader-only';
import { Card, Empty, PageHeader } from '@/components/tbx/ui';
import { DECK_STEPS } from '@/lib/a-qi/deck-recipe';
import { formatDateTime } from '@/lib/tbx/labels';
import { currentDeckBase, deckBaseCandidates, deckBuildPath, readDeckFiles } from '@/server/deck/builds';
import { actionsPageUrl, isDeckRunnerConfigured } from '@/server/deck/github';
import { prisma } from '@/server/db/prisma';
import { isLeader } from '@/server/tbx/viewer';
import { setDeckBaseFromLineAction } from './actions';

const STATUS_LABEL: Record<string, string> = {
  ...Object.fromEntries(DECK_STEPS.map((step) => [step.status, step.label])),
  failed: '失敗',
  needs_human: '需要人看',
};

function megabytes(bytes: number | null | undefined) {
  return bytes ? `${(bytes / 1024 / 1024).toFixed(0)} MB` : '';
}

/** Guess the meeting from 第24屆20261210.pptx; leaders can change it. */
function eventKeyFromName(name: string | null) {
  const match = /(20\d{2})(\d{2})(\d{2})/.exec(name ?? '');
  return match ? `${match[1]}-${match[2]}-${match[3]}` : '';
}

/** 阿麒工作室：例會簡報 (PLN-010 DK-006–DK-008). The base deck, recent assemblies, and how to start one. */
export default async function AQiDeckPage() {
  if (!(await isLeader())) return <LeaderOnlyNotice />;
  const [base, candidates, builds] = await Promise.all([
    currentDeckBase(),
    deckBaseCandidates(),
    prisma.deckBuild.findMany({ orderBy: { createdAt: 'desc' }, take: 12 }),
  ]);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow="阿麒工作室"
        title="例會簡報"
        description="資訊組在群組裡 @阿麒 說「可以開始產生簡報了」，阿麒就用這週群組收到的檔案和母版（上週成品）組裝，回傳進度頁並 @ 檢查人。組裝在 GitHub Actions 上跑。"
      />

      {!isDeckRunnerConfigured() ? (
        <div className="tb-banner tb-banner-bad text-sm">網站還沒設定 GITHUB_DECK_TOKEN（只開這個 repo 的 Actions 寫入權限），阿麒沒辦法啟動組裝。</div>
      ) : null}

      <Card title="母版" bodyClassName="p-4 flex flex-col gap-3">
        {base ? (
          <p className="text-sm">
            {base.eventKey} 的成品：{base.fileName}（{megabytes(base.bytes)}，{base.source === 'build' ? '阿麒組的、檢查人確認過' : base.source === 'line' ? '群組裡傳的' : '手動上傳'}，{base.createdBy} 在 {formatDateTime(base.createdAt)} 設定）
          </p>
        ) : (
          <p className="text-sm text-tb-bad">還沒有母版。從下面選群組裡傳過的成品，或用 scripts/deck-upload-base.mjs 上傳。</p>
        )}
        <p className="text-xs text-tb-muted">檢查人在進度頁按「確認 OK」，那份就自動成為下一週的母版。改過的定稿傳到資訊組群組後，可以在這裡選它。</p>
        {candidates.length > 0 ? (
          <ul className="flex flex-col gap-2">
            {candidates.map((message) => (
              <li key={message.id} className="flex flex-col gap-2 rounded-lg border border-tb-line p-3 md:flex-row md:items-center md:justify-between">
                <span className="text-sm">
                  {message.fileName}
                  <span className="text-tb-muted">
                    （{message.senderName ?? '名稱未知'}，{formatDateTime(message.sentAt)}，{megabytes(message.fileSize)}）
                  </span>
                </span>
                <ActionForm action={setDeckBaseFromLineAction} className="flex items-center gap-2">
                  <input type="hidden" name="messageId" value={message.id} />
                  <input type="date" name="eventKey" className="tb-input" defaultValue={eventKeyFromName(message.fileName)} aria-label="哪一場例會" required />
                  <SubmitButton className="tb-btn tb-btn-sm" pendingText="設定中…">
                    設成母版
                  </SubmitButton>
                </ActionForm>
              </li>
            ))}
          </ul>
        ) : null}
      </Card>

      <Card title="最近的組裝" aside={<a href={actionsPageUrl()} target="_blank" rel="noreferrer" className="text-sm">GitHub Actions</a>}>
        {builds.length === 0 ? (
          <Empty title="還沒有組裝過" hint="在資訊組群組 @阿麒 說「可以開始產生簡報了」。" />
        ) : (
          <div className="tb-table-wrap">
            <table className="tb-table text-sm">
              <thead>
                <tr>
                  <th>例會</th>
                  <th>狀態</th>
                  <th>檔案</th>
                  <th>開始</th>
                  <th>檢查</th>
                </tr>
              </thead>
              <tbody>
                {builds.map((build) => (
                  <tr key={build.id}>
                    <td>
                      <Link href={deckBuildPath(build.id)}>{build.eventKey}</Link>
                    </td>
                    <td>{STATUS_LABEL[build.status] ?? build.status}</td>
                    <td className="tb-num">{readDeckFiles(build.files).length}</td>
                    <td>
                      {build.requestedByName}，{formatDateTime(build.createdAt)}
                    </td>
                    <td>{build.reviewStatus === 'ok' ? '確認 OK' : build.reviewStatus === 'changes' ? '要修改' : build.reviewerName ? `等 ${build.reviewerName}` : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
