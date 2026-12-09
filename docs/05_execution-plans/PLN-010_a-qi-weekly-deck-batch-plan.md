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

Status: Not started

- 把 `bni-weekly-deck` 的 `scripts/`、`references/`、`SKILL.md` 搬到 repo（例如 `tools/weekly-deck/`），先檢查 `references/` 沒有會員或來賓資料。之後只改 repo 這一份。
- `.github/workflows/weekly-deck.yml`，`workflow_dispatch`，輸入是組裝工作 id 和階段（`inventory`／`assemble`）：
  - 安裝 `python3-lxml python3-pil poppler-utils libreoffice-impress fonts-noto-cjk`（或用預先做好的映像）。
  - 加 fontconfig 對照：微軟正黑體／Microsoft JhengHei／PingFang／華康中黑體 → Noto Sans CJK TC；Calibri → Carlito；Arial／Helvetica → Liberation Sans。
  - 從 R2 下載、跑腳本、上傳結果、帶 GitHub OIDC token 回報網站。
  - 紀錄只印步驟、頁數、大小、秒數；不用 Actions artifacts。
- Secrets：R2 讀寫金鑰。Vercel env：只有 Actions 寫入權限的 fine-grained token（擁有者建立）。

## DK-006：組裝工作與進度頁

Status: Not started

- Prisma `DeckBuild`：例會、觸發者、狀態與步驟、開始／結束時間、R2 位置（文字、清單、成品、縮圖）、待確認清單、檢查人回覆。同一場例會同時只允許一個進行中。
- `POST /api/deck-builds/[id]/callback`：驗證 GitHub OIDC（repo、workflow、ref）後更新步驟，接著觸發下一步。
- 阿麒寫組裝清單：輸入是本週檔案清單、每頁文字、技能說明；輸出用 schema 驗證，檔案代號只能從清單選，頁碼不能超出頁數。驗證失敗時重寫一次，再失敗就停在「需要人工」。
- 內容檢查：照技能步驟 6 寫待確認清單。
- 進度頁 `/deck/[buildId]`：步驟、預計時間（過去幾次的平均，第一次用 5 分鐘）、完成後縮圖、下載、待確認、「確認 OK／要修改」。權限依 PRD-007 Q6。
- 驗收：在測試資料上跑完整流程，進度頁從排隊到完成都正確。

## DK-007：LINE 觸發與 @ 檢查人

Status: Not started（等 DK-006）

- 新工具 `start_weekly_deck`（放進 `weekly_deck` 技能），只有資訊組群組、已綁定的資訊組成員或幹部能用。
- 回覆用 LINE 的 mention（`textV2`），@ 檢查人；檢查人的 LINE userId 從群組紀錄或 `MemberIdentity` 取得，找不到就只寫名字。
- 回覆內容：進度連結、預計時間、缺件清單。
- 完成時不推播；要通知就私訊檢查人（PRD-007 R13）。

## DK-008：定稿與母版

Status: Not started

- 檢查人確認後，或群組裡上傳了改過的定稿，阿麒把它設成下一週的母版，並存頁碼對照。
- 第一次手動上傳最近一份定稿當母版。
- R2 生命週期：投稿保留 4 週，定稿保留 8 週（PRD-007 Q8，待確認）。

## 建議的停止點

- DK-000 部署後：阿麒知道簡報段落和該收的檔案，可以讀資訊組的訊息。
- DK-001 之後：有一份幹部確認過的收料手冊，再決定 DK-002 的細節。
- DK-005 之後：在 GitHub 上手動觸發一次，用一週的真實檔案組出成品（MANUAL_REQUIRED：擁有者建立 token 和 secrets）。
- DK-007 之後：在資訊組群組實際走一次「可以開始產生簡報了」。
