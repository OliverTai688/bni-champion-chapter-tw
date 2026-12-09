# PLN-010：阿麒例會簡報批次計畫

Date: 2026-12-02
Requirements: PRD-007
Acceptance: ACC-009

## DK-000：見習準備

Status: Implemented locally（2026-12-02，branch `feat/a-qi-studio`）

- [x] `docs/02_architecture-and-rules/weekly-deck-guide.md`：段落、每週檔案、負責角色、檔名、注意事項（來自 `bni-weekly-deck` 技能）。
- [x] 工具 `get_weekly_deck_guide`（交流區和 AI 群組都能用）。
- [x] 工具 `list_group_messages`：依時間順序讀一個記錄中群組的訊息和檔名，最多 300 則。在 LINE 群組裡只能讀那個群組。
- [x] 修正：開啟 AI 的群組裡，已綁定的會員可以請阿麒記住群組用途或慣例（原本的工具說明讓阿麒拒絕）。
- [x] 修正：LINE webhook 打包座位規則和簡報指南（原本沒有打包座位規則）。
- [ ] 部署。
- [ ] 資訊組群組的用途記進阿麒的記憶。

## DK-001：見習一週（12/10 例會）

Status: Not started（MANUAL_REQUIRED）

1. 資訊組照常收料，不用改流程。檔案直接傳到群組的話，阿麒會存（50 MB 以內）；放 Drive 的只會看到訊息裡的連結。
2. 例會後（12/10 晚上或 12/11），幹部在交流區發：
   「請用 list_group_messages 讀資訊組 12/03 到 12/10 的訊息，對照簡報指南，整理成收料手冊草稿：每類檔案誰交、什麼時候交、用什麼方式交（LINE 檔案或 Drive）、有沒有被催、哪裡出了問題。」
3. 幹部修改後存成 `docs/02_architecture-and-rules/weekly-deck-collection-playbook.md`，並回答 PRD-007 的 Q1–Q5。

## DK-002：收件表

Status: Not started（等 DK-001）

- Prisma：每場例會的收件項目（類別、負責人、狀態、來源訊息或檔案）。
- `/console/a-qi/events/[eventKey]` 加「簡報收件」卡片。
- 阿麒自動歸類群組裡的新檔案，幹部可以改。
- @阿麒「這週簡報還缺誰？」用收件表回答。

## DK-003：組裝可行性驗證

Status: Done（2026-12-09，報告 `docs/2_agent-input/generated/agent-loop/reports/a-qi-weekly-deck-linux-assembly-20261209.md`）

- [x] 決定執行環境：GitHub Actions（PRD-007 §5 做法 C），本機 Mac 當備案。
- [x] 用 11/12 的投稿在 Ubuntu 24.04 容器跑 `extract_text`、`assemble`、`compress`、`check`、LibreOffice 預覽：成品與 Mac 版內容相同，腳本約 1 分鐘。
- [x] 盲測：Sonnet 只拿技能和每頁文字寫組裝清單，21 列與手寫版相同；母版路徑寫錯一次。

## DK-004：大檔案存檔

Status: Implemented locally（2026-12-09，尚未部署）

- [x] `src/server/line/archive.ts`：存檔上限從 50 MB 提高到 200 MB（`MAX_ATTACHMENT_BYTES`），單次下載逾時 240 秒。
- [x] `src/server/storage/r2-stream-upload.ts`：邊下載邊上傳，切成 8 MiB 等長的 part（R2 規定除了最後一塊都要一樣大），8 MiB 以內用一次 PutObject；超過上限或下載中斷就取消上傳。
- [x] `src/server/line/messaging.ts`：`getMessageContent` 換成回傳串流的 `openMessageContent`。
- [x] 超過上限的檔案照舊記為 `too_large`；`list_group_messages` 會標「太大，沒有存」，群組頁顯示上限。
- [x] `pnpm run test:r2-stream-upload`：10 個測試（等長 part、內容相同、超過上限、下載中斷）。
- [x] 本機 S3 相容伺服器（SeaweedFS）實測 135 MB：4.3 秒，內容 SHA-256 相同，記憶體只增加 86 MB。
- [ ] 部署後在測試群組傳一個 135 MB 的 pptx，R2 有檔案、大小正確（ACC-009 4.1，MANUAL_REQUIRED）。

## DK-005：技能進 repo 與 workflow

Status: Implemented locally（2026-12-09，branch `feat/a-qi-deck-workflow`；GitHub 上還沒跑過）

- [x] 技能搬到 `tools/weekly-deck/`（`SKILL.md`、`scripts/`、`references/`）。檢查過 `references/` 沒有會員或來賓資料；`assemble.py` 說明裡的講者名字換成「講者」。之後只改 repo 這一份。
- [x] `tools/weekly-deck/run_job.py`：`inventory`（抽每頁文字、頁數、隱藏頁）和 `assemble`（檢查 recipe、組裝、壓縮、結構檢查、成品文字、LibreOffice 預覽、縮圖）。檔案在執行環境裡只用代號（`f1.pptx`），腳本輸出都進 R2 的 `logs/`；Actions 紀錄只印步驟、數量、大小、秒數。
- [x] recipe 檢查：來源只能是 `base`、本週 pptx 代號或 `pdf:` 加 PDF 代號，頁碼不能超出，用到 PDF 時 `pdf_layout` 要存在；不通過停在 `validate`，錯誤只寫代號和頁數。
- [x] `.github/workflows/weekly-deck.yml`：`workflow_dispatch`（`build_id`、`stage`），`permissions: contents: read, id-token: write`，同一個 build 不並行，20 分鐘上限，輸入只經環境變數傳給腳本。
- [x] `tools/weekly-deck/fonts.conf`：微軟正黑體、PingFang、華康中黑體 → Noto Sans CJK TC；Noto Serif HK → Noto Serif CJK TC；Calibri → Carlito；Arial／Helvetica → Liberation Sans。
- [x] 結束後帶 GitHub OIDC token（audience `take-seat-weekly-deck`）POST 網站的 callback；`DECK_CALLBACK_URL` 沒設定就跳過。網站端驗證在 DK-006。
- [x] R2 契約寫在 `tools/weekly-deck/README.md`。
- [x] 本機驗證（Ubuntu 24.04 容器 + SeaweedFS 當 R2）：11/12 的 9 個檔案，inventory 1.3 秒；用盲測的組裝清單（換成代號）assemble 約 2 分鐘，103 頁、115.1 MB、結構檢查通過，成品每頁文字與手寫版相同；錯的代號、超出頁數、`../` 路徑、錯的 build id 都被擋下。Actions 紀錄只有數字。
- [x] 預覽字型：加了對照後，原本數字疊在單位上的頁面和折行的標題大多正常；仍有少數兩字詞折行。
- [x] 擁有者設定（2026-12-10）：repo secrets `R2_ACCOUNT_ID`、`R2_ACCESS_KEY_ID`、`R2_SECRET_ACCESS_KEY`、`R2_BUCKET_NAME`（另開的 R2 token「take-seat-weekly-deck (GitHub Actions)」，只能讀寫 bni-yuhsin）；repo variable `DECK_CALLBACK_URL`；網站觸發用的 token 見 DK-006。
- [ ] workflow 合併到 main 後，手動觸發一次（ACC-009 5.1、5.2）。GitHub 只讓預設分支上的 workflow 用 workflow_dispatch。

## DK-006：組裝工作與進度頁

Status: Implemented locally（2026-12-10，分支 `feat/a-qi-deck-build`）；正式環境第一次執行 MANUAL_REQUIRED

- [x] Prisma `DeckBuild`（例會、發起人、檢查人、狀態、失敗的步驟、檔案代號對照、組裝清單、待確認、結果、檢查人回覆）和 `DeckBase`（母版）。同一場例會同時只有一個進行中。
- [x] 流程（`src/server/deck/builds.ts`）：建立工作 → R2 寫 `job.json` → GitHub 盤點 → 阿麒寫組裝清單 → GitHub 組裝 → 阿麒做內容檢查 → 完成。每一步用 `status` 條件更新，兩個請求不會做同一步。
- [x] `POST /api/deck-builds/[id]/callback`：驗證 GitHub OIDC（issuer、audience `take-seat-weekly-deck`、repository、`refs/heads/main`、workflow 檔），用 node:crypto 驗 RS256，不加套件。阿麒在這個請求裡寫清單（Claude 的身份聯合登入要有進行中的請求），執行端的 callback 等候時間改成 290 秒。
- [x] callback 沒到時，進度頁輪詢 `GET /api/deck-builds/[id]` 會去 R2 找 `result-<stage>.json` 接著做；一步超過 30 分鐘標為失敗；阿麒寫到一半停掉超過 6 分鐘標為「需要人看」。
- [x] 阿麒寫組裝清單：輸入是檔案代號對照（檔名、誰傳、時間、頁數）、母版段落頁碼（母版是阿麒組的就用上次的清單算）、每份檔案的文字（總長上限 17 萬字）和技能。輸出用 JSON schema；網站用和執行端一樣的規則檢查（`src/lib/a-qi/deck-recipe.ts`），不對就附上錯誤重寫一次，再不對就停在「需要人看」。
- [x] 內容檢查：讀成品的 `output.txt`，照技能步驟 6 寫待確認，和寫清單時發現的缺件合併。
- [x] 進度頁 `/deck/[buildId]`：步驟、預計時間（最近 5 次的平均，第一次 8 分鐘）、失敗原因與「重試」、下載（檔名 `第24屆YYYYMMDD.pptx`）、每頁縮圖、待確認、頁碼對照、用到的檔案、「確認 OK／要修改」。權限：幹部、發起人、檢查人、在資訊組群組發過言的已綁定會員（PRD-007 Q6）。
- [x] 阿麒工作室「例會簡報」頁：母版、從群組選成品當母版、最近的組裝。
- [x] 本機驗證：`pnpm run test:deck-recipe`；本機測試資料庫上三種狀態的進度頁、確認 OK、callback 拒絕偽造 token。阿麒寫清單這一步本機沒有 Claude，沒有跑（盲測結果見 DK-003）。
- [x] 擁有者設定（2026-12-10）：GitHub fine-grained token `take-seat-weekly-deck`（只給這個 repo，Actions: Read and write，2027-12-09 到期，到期前要換）存在 Vercel Production 的 `GITHUB_DECK_TOKEN`（Secret）。
- [ ] 正式環境第一次完整跑（ACC-009 6.2、6.4、6.5）。

## DK-007：LINE 觸發與 @ 檢查人

Status: Implemented locally（2026-12-10）

- [x] 工具 `start_weekly_deck`（`src/server/a-qi/deck-tools.ts`），屬於 `weekly_deck` 技能。只在名稱含「資訊」的群組加進工具清單，工具本身再檢查一次；要已綁定姓名。
- [x] 檔案：群組裡從上週例會當天中午起傳的 pptx、pdf、圖片，已存檔的才用；名稱像「第24屆20261210」的是成品，不當投稿；太大沒存到的列在 notUsed 讓阿麒說明。最多 24 個，代號照傳送順序。
- [x] 檢查人：訊息裡 @ 的人或說出的名字（用提醒的名字對照），沒說就沿用上次的檢查人。
- [x] 回覆：阿麒說開始了、用了哪些角色的檔案、缺什麼、大約幾分鐘；伺服器在後面加一則 `textV2` 訊息 @ 檢查人並附進度連結（LIFF，在 LINE 裡自動登入）。都是回覆，不用推播額度。
- [x] 完成時不推到群組，只私訊檢查人 1 則（PRD-007 R13）。
- [ ] 正式環境在資訊組群組試一次（ACC-009 §7）。

## DK-008：定稿與母版

Status: Partly implemented（2026-12-10）

- [x] 檢查人在進度頁按「確認 OK」，成品成為下一週的母版；下一次寫清單時用這次的清單算出母版各段落的頁碼。
- [x] 幹部可以在阿麒工作室把群組裡傳過的成品設成母版。
- [x] 第一次手動上傳：`node --env-file=.env scripts/deck-upload-base.mjs <成品.pptx> --event YYYY-MM-DD --write`（超過 200 MB 的成品 LINE 存檔收不下，例如 12/10 的 276 MB）。
- [ ] R2 生命週期：投稿保留 4 週，定稿保留 8 週（PRD-007 Q8，待確認；要改 bucket 設定，先問擁有者）。

## 建議的停止點

- DK-000 部署後：阿麒知道簡報段落和該收的檔案，可以讀資訊組的訊息。
- DK-001 之後：有一份幹部確認過的收料手冊，再決定 DK-002 的細節。
- DK-005 之後：在 GitHub 上手動觸發一次，用一週的真實檔案組出成品（MANUAL_REQUIRED：擁有者建立 token 和 secrets）。
- DK-007 之後：在資訊組群組實際走一次「可以開始產生簡報了」。
