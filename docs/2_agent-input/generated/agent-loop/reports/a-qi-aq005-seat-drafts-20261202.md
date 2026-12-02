# take-seat Agent Loop Stop Report

Date: 2026-12-02
Batch / slice: PLN-008 AQ-005 依情境排座位表草稿
Branch: `feat/a-qi-studio`（based on `main` 3a4667a）
Status: Implemented locally，未部署

## 1. User-Visible Result

- 阿麒工作室多了「例會準備」分頁（`/console/a-qi/events`）：列出最近和接下來的例會，以及正式座位表版本和最新草稿的狀態。
- 單場例會頁 `/console/a-qi/events/[eventKey]`：
  - 這場例會自己的對話串（`event:<weekId>`）。幹部可以在這裡要阿麒修改，例如「攝影換成黃杰」。
  - 「現在排」或「重新排一版」：阿麒讀資料、排座位、檢查、存成新一版草稿，然後在對話串回報。
  - 草稿紀錄：每一版和狀態（待採用、已採用、已被取代、不採用）。
- 草稿頁 `/console/a-qi/drafts/[draftId]`：
  - 阿麒的說明、需要決定的事。
  - 唯讀座位圖（主持團、每一列、英雄榜，標出來賓、執事、值日、音控、攝影、代理）。
  - 每個安排的理由、檢查結果。
  - 「採用這份草稿」和「不採用」。檢查沒通過時不能採用。正式座位表在草稿之後被改過時，會提醒，按鈕改成「仍然採用（覆蓋）」。
- 交流區右側的「例會準備」卡片：接下來 3 場例會和草稿狀態。
- 交流區或例會對話串裡，阿麒存了草稿的回覆下面有「看座位表草稿 →」。
- 每天 18:00（台灣時間）的排程：如果明天有例會、而且 12 小時內沒有人排過草稿，阿麒自動排一版。

## 2. Product Scope

- 依據：PRD-005 R5；ARC-009 §3.3（`AgentDraft`）、§5.2、§5.4、§6、§7.1；ACC-007 §5。
- 不包含：
  - AQ-004 的事項（群組訊息整理出的來賓、請假、代理）。阿麒目前只用網站上登記的出席、請假、代理和來賓，加上幹部在對話串說的話。
  - 來賓名單草稿、一對一配對建議（AQ-006）。
  - 平面座位表（場地圖）。採用草稿只寫格狀座位表；值日、音控、攝影在場地圖上的標示，仍由 `grid-to-floor-plan.mjs` 或座位表頁處理。

## 3. 和 ARC-009 不同的地方

- 座位規則文件放在 `docs/02_architecture-and-rules/seating-playbook.md`，執行時用 `seatingRules()` 讀入（`next.config.ts` 的 `outputFileTracingIncludes` 讓 Vercel 打包這份檔案）。沒有另外產生 `seating-playbook.ts`。AI 座位 API 和 MCP 也改讀這份，`docs/rule.md` 標成已取代。
- 工具名稱：`get_seat_draft`、`check_seat_draft`、`save_seat_draft`（ARC 寫的是 `create_draft`、`revise_draft`、`evaluate_seat_draft`）。新增和修改都用 `save_seat_draft`，每次都是新的一版。
- 「把錯誤交回模型修正，最多 3 輪」由模型自己用 `check_seat_draft` 做，系統提示要求最多修三次；整次工作最多 10 次模型呼叫。
- `AgentDraft` 多了 `eventKey`、`summary`、`baseVersion`、`runId`、`createdBy`。`baseVersion` 是做草稿時正式座位表的版本，採用時用來發現「草稿之後有人改過正式座位表」。
- 座位 type 多了 `photo`（攝影，`isPhoto`）。AI 座位 API 和 MCP 也可以用。
- 例會準備和交流區一樣，在請求裡直接等阿麒做完（理由同 AQ-003 §3）。頁面和排程路由設定 `maxDuration = 300`，阿麒的時間上限是 250 秒。
- 排程只有每天一次（`vercel.json` 的 `0 10 * * *`），符合 Hobby 方案的限制。

## 4. Changed Files

- `docs/02_architecture-and-rules/seating-playbook.md`（新）：排座位規則，從 weekly-seating skill 和 `docs/rule.md` 整理，並用 11/26 的實際排法核對。
- `.claude/skills/weekly-seating/SKILL.md`：Placement rules 改成引用 playbook。
- `docs/rule.md`：開頭標成已由 playbook 取代。
- `next.config.ts`：playbook 加入 AI 座位 API、MCP、阿麒頁面和排程路由的打包。
- `vercel.json`：每天 10:00 UTC 的排程。
- `prisma/schema.prisma`：`AgentDraft`。
- `src/server/ai/seating-service.ts`：`photo` 座位類型、`previousGridSnapshot()`、`seatingRules()` 改讀 playbook。
- `src/app/api/mcp/route.ts`：座位類型說明加上 photo。
- `src/server/a-qi/drafts.ts`（新）：草稿的整理、檢查、存檔（舊版標為 superseded）、採用、不採用。
- `src/server/a-qi/meeting-prep.ts`（新）：例會準備、明天的例會、例會列表。
- `src/server/a-qi/studio-tools.ts`：`get_seating_context` 改成給阿麒用的精簡版（加上一場的座位表），新增三個草稿工具。
- `src/server/a-qi/studio.ts`：例會對話串、回覆附上草稿、時間和 token 上限放寬。
- `src/server/agent/prompts.ts`：草稿的工作方式、`studioSystemPrompt()`（加上 playbook）。
- `src/server/agent/tools.ts`、`src/server/agent/run-agent.ts`：工具可以拿到 `runId`，並回報存了哪些草稿。
- `src/server/agent/providers/fake.ts`：本機測試用的草稿流程。
- `src/app/api/cron/a-qi/meeting-prep/route.ts`（新）。
- `src/app/(console)/console/a-qi/`：`actions.ts`（現在排、採用、不採用）、`page.tsx`、`thread.tsx`（新，共用對話串）、`draft-chip.tsx`（新）、`events/page.tsx`（新）、`events/[eventKey]/page.tsx`（新）、`drafts/[draftId]/page.tsx`（新）。
- `src/components/tbx/seat-draft-grid.tsx`（新）、`src/components/tbx/a-qi-tabs.tsx`。

## 5. Privacy And Security

- 草稿只存在 `AgentDraft`，只有 `/console/a-qi/*` 讀得到。公開頁、會員頁、正式編輯器都不讀草稿（ACC 5.5）。
- 阿麒沒有寫正式座位表的工具。採用是幹部的 server action：`requireLeader()`，從資料庫讀草稿，重新跑 `evaluateGridArrangement`，有錯誤就不存，再用 `saveGridArrangement` 存成新版本，寫 `agent_draft_adopted` 和 `ai_seating_saved` 操作紀錄。
- 同一份草稿先標成 `adopting` 再存，兩位幹部同時按也只會採用一次。
- 排程路由只接受 `Authorization: Bearer <CRON_SECRET>`（固定時間比對）。沒有設定 `CRON_SECRET` 時一律拒絕。
- 給阿麒的座位資料沒有電話和 email（沿用 `getSeatingContext`）。

## 6. Validation

```bash
pnpm exec prisma validate   # valid
pnpm exec tsc --noEmit      # clean
pnpm run lint               # 0 errors（1 個既有的 lottery-stage 警告）
pnpm run build              # ok
git diff --check            # ok
```

本機（Docker MongoDB，`AGENT_PROVIDER=fake`，用 `seed-current-layout.mjs` 匯入 11/26，再建立 12/03）：

- 12/03 按「現在排」：阿麒讀資料，以 11/26 的座位表為起點存成草稿第 1 版，對話串出現回報和「看座位表草稿」。
- 草稿頁：主持團、10 列座位、英雄榜都顯示正確，值日、音控、攝影、代理、來賓、執事都有標示。
- 採用：狀態變成已採用，正式座位表建立第 1 版，例會頁顯示「正式座位表（第 1 版）」。操作紀錄有 `agent_draft_adopted` 和 `ai_seating_saved`。
- 在例會對話串說「攝影換成黃杰，請改座位表」：產生第 2 版（`parentId` 指向第 1 版）。
- 「重新排一版」：產生第 3 版，第 2 版變成「已被取代」。
- 正式座位表在草稿之後被改過（模擬）：草稿頁出現提醒和「仍然採用（覆蓋）」，採用後正式座位表變成第 2 版。
- 排程路由沒有或帶錯的 secret：401。
- 每個阿麒路由的打包檔都包含 `seating-playbook.md`。
- 測試資料（草稿、發文、工作紀錄）已刪除。

用真的 Claude 驗收（ACC-007 5.1 到 5.4、5.7）要等上線。

## 7. 上線前要做的事（需要擁有者同意）

1. 正式資料庫只建立 `AgentDraft` 的索引（`sessionId + kind + status`）。
2. 在 Vercel 設定 `CRON_SECRET`（隨機值，Production）。沒有設定時排程會被拒絕，「現在排」照常可用。
3. 合併到 `main` 並部署。
4. 在正式站對 12/03 按「現在排」，看草稿是否符合 playbook，並和幹部用 weekly-seating 排出的實際座位表比較（取代原本 ACC 5.8 的 11/26 對照：11/26 已經有正式座位表，阿麒會直接從它開始，比不出差異）。

## 8. Recommended Next Task

- 上線並用 12/03 做真實驗收。
- 之後是 AQ-004（讀群組訊息，整理來賓、請假、代理事項），讓草稿可以用到群組裡的人才接龍。

## 9. 追加：採用時一併完成例會設定（2026-12-02，擁有者要求）

- 草稿頁的「採用」多一個勾選（預設勾選）：同時登記來賓、沿用上一場沒抽完的禮物、公開活動頁、開長冠軍之星投票（公開，不用投票碼）。和 weekly-seating skill 第 4 步的 3、6、7、8 項相同。
- `src/server/a-qi/meeting-setup.ts`：每一步已經做過就跳過，可以重跑；某一步失敗不會撤銷採用，結果寫在草稿的 `resultRef.setup`，草稿頁顯示。
- 草稿多了 `guests`（賓號、姓名、專業別、引薦人），`save_seat_draft` 工具的 schema 也加上，採用時用來登記來賓的產業和引薦人。
- 不包含場地圖（`grid-to-floor-plan.mjs`）：公開頁沒有場地圖時會顯示格狀座位表，值日、音控、攝影標示照常。需要場地圖時仍用腳本。
- 本機驗證（假模型）：第一次採用登記了 4 位來賓、公開活動頁、開了投票；第二次採用每一步都顯示「已經做過」。
