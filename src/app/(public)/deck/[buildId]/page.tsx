import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AlertTriangle, CheckCircle2, CircleDashed, Download, Loader2, XCircle } from 'lucide-react';
import { ActionForm, SubmitButton } from '@/components/tbx/client';
import { DeckBuildPoller } from '@/components/tbx/deck/build-poller';
import { DECK_STEPS, isActiveStatus } from '@/lib/a-qi/deck-recipe';
import { formatDateTime } from '@/lib/tbx/labels';
import {
  buildInventory,
  canSeeDeckBuild,
  deckBuildPath,
  deckDownloads,
  deckMinutesLeft,
  pageMapFor,
  readDeckFiles,
  syncDeckBuild,
  typicalDeckMinutes,
} from '@/server/deck/builds';
import { actionsPageUrl } from '@/server/deck/github';
import { prisma } from '@/server/db/prisma';
import { getViewer } from '@/server/tbx/viewer';
import { retryDeckAction, reviewDeckAction } from '../actions';

export const metadata: Metadata = { title: '例會簡報組裝 | 長冠軍工具箱', robots: { index: false } };
export const maxDuration = 300;

type Params = Promise<{ buildId: string }>;

function Shell({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto flex w-full max-w-[720px] flex-col gap-4 px-4 pb-16 pt-6">{children}</main>;
}

function dateLabel(eventKey: string) {
  const [, month, day] = eventKey.split('-');
  return `${Number(month)}/${Number(day)}`;
}

function megabytes(bytes: number | null | undefined) {
  return bytes ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : '';
}

const FAILED_STEP_LABEL: Record<string, string> = {
  dispatch: '啟動 GitHub',
  job: '讀取工作設定',
  inventory: '盤點檔案',
  extract_text: '讀投稿文字',
  pdfinfo: '讀 PDF',
  recipe: '寫組裝清單',
  validate: '檢查組裝清單',
  assemble: '組裝',
  compress: '壓縮',
  check: '結構檢查',
  preview_pdf: '產生預覽',
  thumbnails: '產生縮圖',
  review: '內容檢查',
  internal: '組裝程式',
};

const STEP_OF_FAILURE: Record<string, string> = {
  dispatch: 'queued',
  job: 'inventory',
  inventory: 'inventory',
  extract_text: 'inventory',
  pdfinfo: 'inventory',
  recipe: 'recipe',
  validate: 'recipe',
  assemble: 'assemble',
  compress: 'assemble',
  check: 'assemble',
  preview_pdf: 'assemble',
  thumbnails: 'assemble',
  internal: 'assemble',
  review: 'review',
};

/**
 * One weekly deck assembly (PRD-007 R10, PLN-010 DK-006), opened from 阿麒's LINE reply. Steps and time
 * while it runs; preview, download, 待確認 and the reviewer's answer when it is done.
 */
export default async function DeckBuildPage({ params }: { params: Params }) {
  const { buildId } = await params;
  if (!/^[a-f0-9]{24}$/.test(buildId)) notFound();

  const viewer = await getViewer();
  const found = await prisma.deckBuild.findUnique({ where: { id: buildId }, select: { chatId: true, requestedById: true, reviewerMemberId: true } });
  if (!found) notFound();
  if (!viewer.leader && !viewer.member) {
    return (
      <Shell>
        <section className="tb-card flex flex-col gap-3 p-5">
          <h1 className="text-lg font-bold">例會簡報組裝</h1>
          <p className="text-sm text-tb-muted">資訊組和幹部才看得到。在 LINE 裡打開會自動登入；還沒綁定的話，用 LINE 登入後選自己的名字。</p>
          <Link href={`/login?next=${encodeURIComponent(deckBuildPath(buildId))}`} className="tb-btn self-start no-underline">
            用 LINE 登入
          </Link>
        </section>
      </Shell>
    );
  }
  if (!(await canSeeDeckBuild(found, viewer))) notFound();

  const build = await syncDeckBuild(buildId);
  if (!build) notFound();
  const active = isActiveStatus(build.status);
  const files = readDeckFiles(build.files);
  const [base, minutes] = await Promise.all([prisma.deckBase.findUnique({ where: { id: build.baseId } }), typicalDeckMinutes()]);
  const done = build.status === 'done';
  const [downloads, inventory] = done ? await Promise.all([deckDownloads(build), buildInventory(build.id)]) : [null, null];
  const pageMap = done ? pageMapFor(build, inventory) : [];
  const result = build.result as { slides?: number; bytes?: number; checkPassed?: boolean } | null;

  const stopped = build.status === 'failed' || build.status === 'needs_human';
  // Where it stopped, on the progress list: the runner's own steps belong to 盤點 or 組裝.
  const stepIndex = stopped
    ? DECK_STEPS.findIndex((step) => step.status === (STEP_OF_FAILURE[build.failedStep ?? ''] ?? 'queued'))
    : DECK_STEPS.findIndex((step) => step.status === build.status);
  const failedAt = build.failedStep ? FAILED_STEP_LABEL[build.failedStep] ?? build.failedStep : null;
  const left = deckMinutesLeft(build.createdAt, minutes);

  return (
    <Shell>
      {active ? <DeckBuildPoller buildId={build.id} status={build.status} /> : null}

      <header className="flex flex-col gap-1">
        <p className="tb-eyebrow">阿麒 · 例會簡報</p>
        <h1 className="text-xl font-bold">{dateLabel(build.eventKey)} 例會簡報</h1>
        <p className="text-sm text-tb-muted">
          {build.requestedByName} 在 {formatDateTime(build.createdAt)} 開始
          {build.reviewerName ? `，檢查人：${build.reviewerName}` : ''}
          {base ? `。母版：${dateLabel(base.eventKey)} 的成品` : ''}
        </p>
      </header>

      {active ? (
        <div className="tb-banner">
          <p className="flex items-start gap-2 text-sm">
            <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin" aria-hidden />
            <span>組裝中，大約還要 {left} 分鐘。這一頁會自己更新，可以先關掉，晚點再打開。</span>
          </p>
        </div>
      ) : null}
      {stopped ? (
        <section className="tb-banner tb-banner-bad flex-col items-start gap-2">
          <p className="flex items-center gap-2 font-bold">
            <XCircle className="size-4" aria-hidden />
            {build.status === 'needs_human' ? '需要資訊組看一下' : '組裝沒有完成'}
            {failedAt ? `（${failedAt}）` : ''}
          </p>
          {build.errors.length > 0 ? (
            <ul className="list-disc pl-5 text-sm">
              {build.errors.map((error) => (
                <li key={error}>{error}</li>
              ))}
            </ul>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <ActionForm action={retryDeckAction}>
              <input type="hidden" name="buildId" value={build.id} />
              <SubmitButton className="tb-btn tb-btn-sm" pendingText="重新開始中…">
                重試
              </SubmitButton>
            </ActionForm>
            {viewer.leader ? (
              <a href={actionsPageUrl()} className="text-sm" target="_blank" rel="noreferrer">
                GitHub Actions 紀錄
              </a>
            ) : null}
          </div>
        </section>
      ) : null}

      <section className="tb-card p-4">
        <ol className="flex flex-col gap-2">
          {DECK_STEPS.map((step, index) => {
            const state = done || index < stepIndex ? 'done' : index === stepIndex ? (active ? 'now' : stopped ? 'stopped' : 'later') : 'later';
            return (
              <li key={step.status} className="flex items-start gap-2 text-sm">
                {state === 'done' ? (
                  <CheckCircle2 className="mt-0.5 size-4 text-tb-ok" aria-hidden />
                ) : state === 'now' ? (
                  <Loader2 className="mt-0.5 size-4 animate-spin" aria-hidden />
                ) : state === 'stopped' ? (
                  <XCircle className="mt-0.5 size-4 text-tb-bad" aria-hidden />
                ) : (
                  <CircleDashed className="mt-0.5 size-4 text-tb-muted" aria-hidden />
                )}
                <span className={state === 'later' ? 'text-tb-muted' : state === 'stopped' ? 'text-tb-bad' : ''}>
                  {step.label}
                  {step.detail && state === 'now' ? <span className="text-tb-muted">：{step.detail}</span> : null}
                </span>
              </li>
            );
          })}
        </ol>
      </section>

      {done && downloads ? (
        <section className="tb-card flex flex-col gap-3 p-4">
          <p className="text-sm">
            {result?.slides ?? 0} 頁{result?.checkPassed ? '，結構檢查通過' : ''}
          </p>
          <ul className="flex flex-col gap-2">
            {downloads.versions.map((version) => (
              <li key={version.url} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-tb-line p-3">
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="font-bold">
                    {version.label}
                    <span className="ml-2 text-sm font-normal text-tb-muted">{megabytes(version.bytes)}</span>
                  </span>
                  <span className="text-xs text-tb-muted">{version.detail}</span>
                </div>
                <a href={version.url} className={version.kind === 'deck' ? 'tb-btn no-underline' : 'tb-btn tb-btn-outline no-underline'}>
                  <Download className="size-4" aria-hidden />
                  下載
                </a>
              </li>
            ))}
          </ul>
          <p className="text-xs text-tb-muted">預覽用 LibreOffice 轉圖，字型和換行可能和 PowerPoint 不同，以 PowerPoint 為準。早鳥照要當天換。</p>
        </section>
      ) : null}

      {build.instructions ? (
        <section className="tb-card flex flex-col gap-2 p-4">
          <h2 className="font-bold">這週的特別流程</h2>
          <p className="whitespace-pre-line text-sm">{build.instructions}</p>
        </section>
      ) : null}

      {build.checks.length > 0 ? (
        <section className="tb-card flex flex-col gap-2 p-4">
          <h2 className="flex items-center gap-2 font-bold">
            <AlertTriangle className="size-4 text-tb-gold" aria-hidden />
            待確認（{build.checks.length}）
          </h2>
          <ul className="list-disc pl-5 text-sm">
            {build.checks.map((check) => (
              <li key={check}>{check}</li>
            ))}
          </ul>
        </section>
      ) : null}

      {done ? (
        <section className="tb-card flex flex-col gap-3 p-4">
          <h2 className="font-bold">檢查結果</h2>
          {build.reviewStatus ? (
            <p className="text-sm">
              {build.reviewStatus === 'ok' ? '已確認 OK，這份是下週的母版。' : '要修改。'}
              {build.reviewNote ? `「${build.reviewNote}」` : ''}（{build.reviewedByName}
              {build.reviewedAt ? `，${formatDateTime(build.reviewedAt)}` : ''}）
            </p>
          ) : null}
          <ActionForm action={reviewDeckAction} className="flex flex-col gap-2">
            <input type="hidden" name="buildId" value={build.id} />
            <textarea name="note" className="tb-textarea" rows={2} maxLength={1000} placeholder="要修改的地方（確認 OK 可以不寫）" />
            <div className="flex flex-wrap gap-2">
              <button type="submit" name="decision" value="ok" className="tb-btn">
                確認 OK
              </button>
              <button type="submit" name="decision" value="changes" className="tb-btn tb-btn-outline">
                要修改
              </button>
            </div>
            <p className="text-xs text-tb-muted">確認 OK 後，這份會當下一週組裝的母版。改過的定稿請傳到資訊組群組，幹部可以在阿麒工作室把它設成母版。</p>
          </ActionForm>
        </section>
      ) : null}

      {done && downloads && downloads.thumbnails.length > 0 ? (
        <section className="tb-card flex flex-col gap-3 p-4">
          <h2 className="font-bold">每頁預覽</h2>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {downloads.thumbnails.map((url, index) => (
              <figure key={url} className="flex flex-col gap-1">
                {/* Presigned R2 URLs: not for next/image, which would fetch and cache them on the server. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={url} alt={`第 ${index + 1} 頁`} loading="lazy" className="w-full rounded border border-tb-line" />
                <figcaption className="text-xs text-tb-muted">{index + 1}</figcaption>
              </figure>
            ))}
          </div>
        </section>
      ) : null}

      {pageMap.length > 0 ? (
        <section className="tb-card flex flex-col gap-2 p-4">
          <h2 className="font-bold">頁碼對照</h2>
          <table className="tb-table text-sm">
            <tbody>
              {pageMap.map((row, index) => (
                <tr key={`${row.note}-${index}`}>
                  <td className="tb-num whitespace-nowrap">{row.pages}</td>
                  <td>{row.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}

      <section className="tb-card flex flex-col gap-2 p-4">
        <h2 className="font-bold">用到的檔案（{files.length}）</h2>
        {files.length === 0 ? (
          <p className="text-sm text-tb-muted">群組裡沒有找到這週的投稿，全部沿用母版。</p>
        ) : (
          <ul className="flex flex-col gap-1 text-sm">
            {files.map((file) => (
              <li key={file.code}>
                <span className="tb-mono text-tb-muted">{file.code}</span> {file.fileName}
                <span className="text-tb-muted">（{file.senderName}{file.bytes ? `，${megabytes(file.bytes)}` : ''}）</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </Shell>
  );
}
