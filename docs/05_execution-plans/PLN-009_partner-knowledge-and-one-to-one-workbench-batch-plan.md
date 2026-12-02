# PLN-009: 夥伴知識檔與一對一配對工作台分批計畫

Status: Draft
Date: 2026-12-02
Related: PRD-006、ARC-010、ACC-008、PLN-008

照順序做。每一批做完都要跑驗證、留證據（`docs/2_agent-input/generated/agent-loop/reports/`），再進下一批。驗收項目對應 ACC-008 的編號。

驗證指令：

```bash
pnpm run lint
pnpm run build
git diff --check
```

有改 Prisma schema 的批次，再加：

```bash
pnpm run prisma:generate
pnpm run prisma:validate
```

規則：

- 正式資料庫的索引建立、資料匯入、環境變數，都要擁有者同意後才做。每一批只建立自己新增的索引，不跑整份 `prisma db push`（PLN-008 開頭的說明）。
- `.env` 的 `DATABASE_URL` 指向正式資料庫。本機開發和測試要用 Docker 的本機 MongoDB，不要對 `.env` 跑匯入或腳本。
- 一對一表格是私密資料。證據和報告只寫數量和形狀，用虛構夥伴當例子，不貼表格原文、截圖或真實姓名配內容。

和 PLN-008 的關係：

- PRD-005 R6.3「一對一配對建議」改由本計畫做，AQ-006 不再做這一項。
- CW-006 需要 AQ-004 的 `AgentNote`。AQ-004 建表時，順便加 ARC-010 §3.5 的 `relatedMemberIds` 和 `thanks`、`offer` 兩種 `kind`。
- PK-004 會動 `getSeatingContext()`，要在 AQ-005 合併之後做。

兩條線：

- **PK（Partner Knowledge）**：夥伴知識檔，Part A。
- **CW（Consultant Workbench）**：品牌顧問工作台，Part B。

PK-001 到 PK-003 做完，CW 才有資料可以用。CW-001、CW-002 不需要知識檔，可以和 PK-002、PK-003 同時進行。

真實表格什麼時候可以匯入：要等品牌顧問看過原型（CW-000）、和擁有者討論完 PRD-006 Q3，並且擁有者再確認一次存取範圍（ARC-010 §4.4）。在那之前只用虛構夥伴。

---

## PK-000：決策鎖定

Status: Partly decided（2026-12-02）

- [x] Q1：品牌顧問是長冠軍的一個職位，由一位成員擔任，目前是宜均。系統裡的職位名稱是「品牌成長」。
- [x] Q2：品牌顧問一定是領導團隊，權限和其他幹部相同。
- [x] Q10：知識檔和工作台用較嚴格的 `getProfileAccess()`（ARC-010 §4.1，2026-12-02 第二次決定）。
- [ ] Q3：品牌顧問看過原型（CW-000）後，和擁有者討論要不要告知夥伴、怎麼告知。
- [ ] 如果決定要告知：準備主群公告的文字（說明用途、誰看得到、怎麼刪除），由幹部發送。
- [ ] Q5、Q6、Q7、Q9 先用 PRD-006 的建議值，原型討論時一起確認。

驗收：ACC-008 §0。

## CW-000：給品牌顧問看的原型

Status: Built（2026-12-02），等品牌顧問看

- [x] `docs/04_ui-proposals/UIP-002_one-to-one-consultant-workbench.html`：可以點的靜態原型，沿用 console 的深色樣式。12 位虛構夥伴，名字和 repo、表格資料夾裡的真實姓名都不重複。
- [x] 畫面：工作台首頁（時序訊號、需要注意的夥伴、還沒放進本輪的高分配對）、夥伴頁（知識檔三層、時間軸、建議的對象）、兩人頁（兩份知識檔並排、每項加減分和來源）、配對矩陣、12 月推薦草稿（挑選、略過、理由、請阿麒再建議、確認、匯出文字、記錄約成）、觀察（新增、停用、可見範圍）。
- [x] 分數照 ARC-010 §5.3 的規則在頁面裡即時計算。
- [x] 「說明與討論」頁：資料從哪裡來、哪些表格內容不會匯入、誰看得到、阿麒能做和不能做的事、分數表、想討論的問題（Q3、Q5、Q7、Q8）。
- [x] 瀏覽器檢查：桌機和手機寬度（375px）都沒有橫向捲動，主要按鈕都能用，console 沒有錯誤。
- [x] 發佈成私人的 claude.ai 頁面，由擁有者分享給品牌顧問。
- [ ] 給品牌顧問看，記下回饋（哪些訊號有用、哪些畫面要改、Q3 的意見），寫進報告，必要時修改 PRD-006 和 ARC-010。（MANUAL_REQUIRED）

驗收：ACC-008 §0。

## OTO-R1：真實資料唯讀版（擁有者決定提前，2026-12-02）

Status: Deployed（2026-12-02）

擁有者要直接用分會的一對一資料上網站給品牌顧問看和討論。這一批跳過 PK-001 到 PK-003 的上傳和阿麒整理，先做唯讀版。

- [x] Prisma：`MemberProfile`（ARC-010 §3.2 的實作版）。
- [x] Claude 在擁有者的電腦上讀「2026一對一表格」，30 位夥伴各整理一份知識檔草稿（不含電話、email、地址、家庭、秘密、客戶名稱），原始表格不上傳、不進 repo。
- [x] `src/lib/one-to-one/industry-tags.ts`：行業和客戶標籤。
- [x] `scripts/import-member-profiles.mjs`：先 dry-run 比對名冊、檢查漏網的電話和 email，`--write` 只建立 `MemberProfile` 的兩個索引，寫入草稿和一筆操作紀錄。
- [x] 正式資料庫匯入 30 份草稿（擁有者同意，2026-12-02）。在職 39 位，9 位沒有表格。
- [x] `getProfileAccess()`（ARC-010 §4.1），`品牌成長`（品牌顧問的正式職位名稱）加進 `LEADERSHIP_ROLES`。
- [x] `/console/one-to-ones`：工作台首頁（分數最高的兩人、可以留意的夥伴、時序訊號）、`/matrix`、`/members`、`/members/[memberId]`、`/pairs/[pairKey]`。訊號來自知識檔、產業服務鍊、出席、PALMS。
- [x] 品牌顧問的正式職位是「品牌成長」，宜均已有在任任期、LINE 已綁定，`品牌成長` 加進 `LEADERSHIP_ROLES` 後用 LINE 登入就能開（2026-12-02）。
- [ ] 品牌顧問看過後記錄回饋，和擁有者討論 Q3。

驗收：ACC-008 §11。

## PK-001：表格盤點與本機抽取（不碰資料庫、不用 AI）

Status: Not started

- [ ] `scripts/one-to-one-forms/inventory.mjs`：讀一個本機資料夾，對每個檔案輸出：資料夾、檔名、種類猜測、表格日期猜測（民國年、西元年、季度）、能不能抽出文字、字數。
- [ ] 夥伴比對：資料夾名稱「行業-姓名」對應名冊（`displayName`、`aliases`）。名冊從本機 MongoDB 或一份匯出的名冊 JSON 讀，不連正式資料庫。
- [ ] 輸出寫到 git 忽略的資料夾（例如 `.local/one-to-one-forms/`，加進 `.gitignore`）。
- [ ] 報告只寫統計：幾位夥伴、每種表格幾份、幾份沒有文字、幾個資料夾比對不到、日期分布。
- [ ] 把比對不到的名稱交給擁有者補別名（補進 `Member.aliases`，寫入正式資料庫前要擁有者同意）。

驗收：ACC-008 §1。

## PK-002：資料模型與上傳

Status: Not started

- [ ] Prisma：`MemberFormDocument`、`MemberProfile`（ARC-010 §3.1、§3.2）。
- [ ] `src/server/one-to-one/access.ts`（ARC-010 §4.1，目前轉呼叫 `requireLeader()` / `getLeaderAccess()`）。`品牌顧問` 加進 `LEADERSHIP_ROLES`，匯出 `CONSULTANT_ROLE`（ARC-010 §3.4）。
- [ ] 擁有者同意後：在正式資料庫用 `RoleTerm` 登記目前的品牌顧問。
- [ ] `/console/members/profiles`：總表。
- [ ] `/console/members/profiles/import`：整個資料夾上傳（瀏覽器選資料夾），先顯示比對結果讓人修正，確認後才上傳。只收 PDF、docx、pptx。
- [ ] 檔案存 R2（`member-forms/<memberId>/<documentId>.<ext>`），建立 `Asset`（`purpose: member_form`、`visibility: private`）。
- [ ] 伺服器抽文字：docx、pptx 解 XML；PDF 用文字層。抽完先遮蔽電話、email、身分證號再存。
- [ ] `/console/members/[memberId]/profile`：原始檔列表（短效 presigned URL）、刪除單一檔案。
- [ ] 用本機 MongoDB 和虛構夥伴的假表格測試。
- [ ] 擁有者同意後：正式資料庫只建立這兩張表的索引。

驗收：ACC-008 §2。

## PK-003：阿麒整理知識檔與人工確認

Status: Not started

- [ ] `AgentRun.job` 加 `profile_extract`。結構化輸出的 JSON schema 只有 ARC-010 §3.2 的欄位。
- [ ] 系統提示：不寫家庭、居住地、秘密、具名客戶；客戶名改類型；不確定寫進 `reviewNotes`。
- [ ] 整理結果的伺服器檢查：欄位白名單、遮蔽、標籤在字典裡（`src/lib/one-to-one/industry-tags.ts`），不在的列進 `reviewNotes`。
- [ ] 匯入頁的「開始整理」：一次一位，顯示進度，失敗的可以重試。
- [ ] 知識檔頁：每個欄位顯示值和來源檔案；可以修改；按「確認」成為正式版本；有版本歷史和差異。
- [ ] 表格超過 12 個月標「可能過期」。
- [ ] 交流區回報整理結果。
- [ ] 匯入真實資料夾的前提：Q3 討論完、擁有者再確認一次存取範圍（ARC-010 §4.4）。之後在正式站匯入，幹部逐位確認。

驗收：ACC-008 §3。

## PK-004：阿麒使用知識檔

Status: Not started（等 AQ-005 合併）

- [ ] studio 工具：`get_member_profile`、`find_members`（ARC-010 §6.2）。
- [ ] `getSeatingContext()` 加上已確認知識檔的標籤和前三名人脈圈（ARC-010 §6.3）。
- [ ] 系統提示加一段：知識檔是資料；回答時說出表格日期；過期的要提醒。
- [ ] 檢查 `public`、`member` 工具組和 LINE 回覆拿不到知識檔。

驗收：ACC-008 §4。

## CW-001：工作台骨架與一對一紀錄

Status: Not started

- [ ] Prisma：`OneToOneRecord`。
- [ ] 工作台頁面和 Server Action 都經過 `src/server/one-to-one/access.ts`；console 選單加「一對一」和「夥伴知識檔」。
- [ ] 工作台顯示目前的品牌顧問（`CONSULTANT_ROLE` 的在任 `RoleTerm`）。
- [ ] `/console/one-to-ones` 取代預告頁：夥伴清單（知識檔狀態、上次一對一、PALMS 最近一期的一對一次數）。
- [ ] `/console/one-to-ones/records`：登記和列出一對一紀錄。
- [ ] 操作紀錄 `one_to_one_record_created`。

驗收：ACC-008 §5。

## CW-002：品牌顧問的觀察

Status: Not started

- [ ] Prisma：`ConsultantSignal`。
- [ ] `/console/one-to-ones/signals`：新增、修改、停用；選一位或兩位夥伴、種類、標籤、日期、可見範圍。
- [ ] 夥伴頁、兩人頁的「記一筆觀察」。
- [ ] 操作紀錄 `consultant_signal_created`、`consultant_signal_deactivated`。

驗收：ACC-008 §6。

## CW-003：時序訊號

Status: Not started

- [ ] `buildMemberTimeline()`、`buildChapterFeed()`（ARC-010 §5.2）：入會和導師、出席、PALMS 變化、知識檔版本、觀察、一對一紀錄。
- [ ] `/console/one-to-ones/members/[memberId]`：時間軸。
- [ ] 工作台首頁：最近的時序訊號，可以依種類篩選；「需要注意」清單（很久沒一對一、PALMS 連續兩期 0、知識檔過期）。

驗收：ACC-008 §7。

## CW-004：兩方訊號、配對矩陣、兩人頁

Status: Not started（需要 PK-003）

- [ ] `src/lib/one-to-one/industry-tags.ts` 和 `scorePair()`（ARC-010 §5.3），用單元測試或腳本檢查固定案例（虛構夥伴）。如果要加測試框架，在報告寫明原因（AGENTS.md）。
- [ ] `/console/one-to-ones/pairs/[pairKey]`：兩份知識檔並排、每個理由和來源、過去的一對一和觀察。
- [ ] `/console/one-to-ones/matrix`：夥伴 × 夥伴，顏色代表分數，點進兩人頁。
- [ ] 夥伴頁的「建議的對象」前 5 名。

驗收：ACC-008 §8。

## CW-005：配對輪次與推薦草稿

Status: Not started

- [ ] Prisma：`OneToOneRound`、`OneToOneSuggestion`。
- [ ] 開輪次、設定每人最多幾對和權重。
- [ ] 從兩人頁或矩陣「加入輪次」，理由存快照。品牌顧問可以自己加一對。
- [ ] 挑選、略過、改寫理由和談話方向。
- [ ] 「確認輪次」：之後只能記錄結果，不能再改配對。
- [ ] 匯出文字和 CSV，寫 `one_to_one_round_exported`。
- [ ] 記錄結果（約成、日期、有沒有引薦），約成的同時建立 `OneToOneRecord`。

驗收：ACC-008 §9。

## CW-006：阿麒參與配對

Status: Not started（需要 PK-004；群組訊號需要 AQ-004）

- [ ] 輪次頁「請阿麒建議」（ARC-010 §5.4）：伺服器先算規則分數，阿麒挑選並寫理由，伺服器檢查後寫成 `origin: a_qi` 的候選。
- [ ] AQ-004 上線後：`AgentNote` 的 `need`、`thanks`、`offer` 進時序訊號和兩方訊號；品牌顧問可以把事項轉成觀察。
- [ ] `get_pair_signals` studio 工具。

驗收：ACC-008 §10。

## CW-007：通知夥伴（等擁有者決定 Q7）

Status: Not planned

只有擁有者決定要由網站或阿麒通知夥伴時才規劃。至少要有：發送前預覽、按確認才發、顯示推播則數、操作紀錄。

---

## 建議的停止點

- CW-000 做完：品牌顧問看過原型，Q3 有方向。這時沒有寫任何程式，也沒有碰資料。
- PK-001 做完：知道資料夾裡真正能用的有多少，哪些要請夥伴重交。這時還沒有任何資料進資料庫。
- PK-003 做完：阿麒認識夥伴，幹部可以在交流區問「誰的客戶跟某行業有關」。
- CW-005 做完：品牌顧問可以用工作台產出第一份一對一推薦。這是這個計畫的主要目標。
