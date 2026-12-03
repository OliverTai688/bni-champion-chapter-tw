# 阿麒接龍簿：規劃與 TC-001 解析器

Date: 2026-12-03
Batch: PLN-012 TC-000、TC-001
Result: TC-001 PASS（自動測試）；TC-002 之後未開始

## 觀察（唯讀）

- 讀正式資料庫 5 個有記錄群組的 `LineMessage`、阿麒的回覆（`AgentPost line:<chatId>`）與 `AgentMemory`，只讀，沒有寫入。
- 人才接龍出現在 AI 協助討論區（12/3 幹部版）和公開討論區（12/10）；12/17 只有一行自由寫法。
- 阿麒做不到的地方見 PRD-009 §1：例會未建立就不能登記、用長文重貼名單、沒綁定的人交代的長期座位規則沒記下、綁定說明錯誤（「私訊傳姓名」）、說「已復原」但沒呼叫工具。
- 綁定確認：`MemberIdentity` 只在 `/login` 用 LINE 登入並選姓名時建立（`bindLineAccount`）。只加好友不算。

## 決定（TC-000）

Q1、Q2 照建議預設；Q3 關係指數、加入意願會員都看得到；Q4 沒綁定的人交代座位照樣生效，同時提醒到網頁綁定。Q5（週三推播）未決定。

## 變更

- `docs/01_product-requirements/PRD-009_a-qi-talent-chain-and-seating-notes.md`（新）
- `docs/02_architecture-and-rules/ARC-012_a-qi-talent-chain-and-seating-notes-architecture.md`（新）
- `docs/05_execution-plans/PLN-012_a-qi-talent-chain-batch-plan.md`（新）
- `docs/08_acceptance-and-qa/ACC-011_a-qi-talent-chain-acceptance.md`（新）
- `docs/00_manual-and-index/MAN-001_document-index.md`
- `src/lib/a-qi/talent-chain.ts`（新，純函式，還沒有任何頁面或 webhook 使用）
- `scripts/test-talent-chain.mjs`（新）、`package.json` 的 `test:talent-chain`

## 驗證

- `pnpm run test:talent-chain`：13 項通過。
- 本機用 12/3、12/10 的真實接龍跑一次（暫存目錄，不進版本控制）：8 位、3 位，執事、備註、英文名都對。
- `npx eslint` 兩個新檔：通過。
- `npx tsc --noEmit`：`src/`、`scripts/` 沒有錯誤；剩 2 個錯誤在舊的 `.next/types`（之前 build 留下的產物，和這次無關）。先跑過 `prisma:generate`，因為 main 快轉後提醒的資料表進來了。
- `git diff --check`：通過。
- `pnpm run build`：沒跑。新模組還沒有被任何路由引用，不影響 build。

## 正式站寫入（擁有者同意，2026-12-03）

- `AgentMemory` 新增 2 筆（scope `seating`）：李茜芸排在林道元或黎士銓旁邊；陳建業排在邱柏瀚旁邊。寫入前先 dry run，名冊 6 人都在、都是 active；沒有重複的記憶。
- 私訊小樹：還沒發。本機沒有 LINE 推播金鑰；擁有者同意後在暫存目錄連結 Vercel 拉正式環境變數，但 sensitive 變數拉下來不是真正的值，LINE 回 401，沒有送出。拉下來的檔案和 Vercel 連結都已刪除，專案目錄沒有 `.vercel`。

## TC-002（已上線 2026-12-03）

變更：
- `prisma/schema.prisma`：`AgentNote`。
- `scripts/create-agent-note-indexes.mjs`（新）。
- `src/server/a-qi/talent-chain.ts`（新）：收錄、刪訊息時拿掉原文、日期清單。
- `src/lib/a-qi/member-names.ts`（新）：名字對到會員。
- `src/server/line/archive.ts`：存好訊息後收錄接龍；刪訊息時呼叫 `forgetNoteQuotes`。
- `src/app/(console)/console/a-qi/page.tsx`：「人才接龍」卡片取代「之後會出現在這裡」。
- `src/lib/a-qi/talent-chain.ts`：注意事項後面的來賓行也算。

驗證：
- `pnpm run test:talent-chain`：16 項通過（多了接在注意事項後的來賓、名字對照）。
- 本機資料庫 `take-seat-dev`（不是正式站）跑 `recordTalentChain` 8 個情境：第一次 3 位、整份重貼加一行只多 1 位、同一則訊息再送不重複、引薦人不同標待確認、幹部版的執事對到會員、刪訊息後拿掉原文、日期清單、一行自由寫法不收。測試資料跑完刪除。
- 真實的 12/3、12/10 接龍重跑一次：仍是 8 位、3 位，沒有多抓。
- 本機瀏覽器 `/console/a-qi`：卡片顯示 12/10「來賓 3、待確認 1、例會尚未建立」、12/17「來賓 1」；沒有主控台錯誤。假資料看完已刪。
- `prisma:validate`、eslint、`git diff --check`、`pnpm run build` 通過。
- build 一開始失敗：本機 `node_modules/.pnpm/node_modules` 有 783 個連結指向舊工作階段已刪除的暫存目錄（`line003`）。逐一改指回本專案的套件後 build 通過。只動本機 `node_modules`，和這次程式無關。

## 下一步

- 上線紀錄（擁有者同意）：正式站 `create-agent-note-indexes.mjs --write`（ok=1，索引 1→5，0 筆資料）；commit 397b267 push main；Vercel production 部署 Ready（45 秒）；`/`、`/console/a-qi`、`/e/2026-12-03`、`/login` 都是 200，`/console/a-qi` 未登入只顯示登入畫面。
- 還沒驗：ACC-011 2.1 LINE 實機（在 AI 協助討論區用假名貼一份接龍，確認阿麒不回話、`/console/a-qi` 出現該日期）。
- 補收 12/10（擁有者同意，2026-12-03）：從公開討論區已記錄的那一則訊息重跑 `recordTalentChain`，先 dry run（1 則、只有 12/10、3 位）再寫入。結果：3 筆 `guest`（confirmed，引薦人都對到會員）、1 筆 `talent_chain`（注意事項 4 行、連結 1 個），`OperationLog talent_chain_recorded` 1 筆。12/3 那份（AI 協助討論區）是過去的例會，沒有補。
- 下一批 TC-003：先做卡片原型 UIP-004。
- TC-003 前：卡片原型 UIP-004 給擁有者看。
- 私訊小樹：由擁有者從 LINE 官方帳號後台的聊天發，或提供推播的方式後由 agent 發。

## TC-003、TC-004 基本版（本機完成，尚未上線）

變更：
- `src/server/a-qi/chain-tools.ts`（新）：`record_guest`、`list_chain`、`update_guest`、`record_seating_note`。
- `src/server/a-qi/chain-flex.ts`（新）：接龍卡片、已加入卡片。
- `src/server/a-qi/talent-chain.ts`：`recordGuests`、`chainForDate`、`updateGuest`（改、移日期、取消）、`recordSeatingNote`（長期規則或單日、更正取代）、`seatingNotesFor`；收錄函式可以沒有來源訊息，並回傳碰到的事項 id。
- `src/server/a-qi/line-chat.ts`：接龍卡片分支、沒綁定時伺服器加綁定連結、群組背景說明加接龍規則、傳 LineMessage id。
- `src/server/line/archive.ts`、`events.ts`：`recordGroupMessage` 回傳 id，傳給 @阿麒 的處理。
- `src/server/a-qi/studio-tools.ts`：工具加進工具組；`get_seating_context` 帶入接龍和座位交代。
- `src/server/agent/tools.ts`：工具背景多 `lineMessageId`、`authorName`、`threadPostId`、`chainCard`、`bindingHint`。
- `src/server/reminders/flex.ts`：匯出共用的小元件，提醒卡片本身沒變。
- `src/app/(public)/chain/[date]/page.tsx`、`src/components/tbx/chain/copy-chain.tsx`（新）：接龍頁。
- `src/lib/a-qi/talent-chain.ts`：匯出 `stripContacts`。
- `scripts/build-line-icons.mjs`、`public/line/icons/` 三個新圖示。
- `docs/04_ui-proposals/UIP-004_a-qi-talent-chain-cards.html`（新）：卡片原型。

驗證：
- 本機資料庫跑 4 個工具 10 個情境：一行加來賓、再交代一次是更新、列名單不含電話、移到另一天、找不到的來賓回 ok:false、沒綁定的長期規則和綁定提示、更正取代、單日座位交代、已綁定不加綁定提示、過去的日期不收。測試資料已刪。
- 卡片 JSON 檢查標題、副標、每列連結、按鈕連結（約 3 KB）。
- 本機瀏覽器 `/chain/2026-12-10`（手機尺寸，假資料）：欄位、待確認、衝突說明、`?copy=1` 複製區在最上面、複製文字格式正確；沒登入只顯示登入。假資料已刪。
- `test:talent-chain` 16 項、`prisma:validate`、eslint、`git diff --check`、`pnpm run build` 通過。

沒驗到（要上線後在 LINE 做）：
- 阿麒在真的對話裡會不會選對工具（本機沒有 AI 金鑰）。
- Flex 卡片在手機和電腦版 LINE 上的樣子。
- 12/17 柏詠那位來賓：上線後可以用 `recordGuests` 補進 12/17（江小嬅這類一行寫法），需要擁有者同意。

### 擁有者追加（2026-12-03，同一批）

- 「@阿麒 人才接龍」不寫日期：一張卡片列出今天以後全部日期（今天以前不列），不經過 AI；`/chain` 頁同樣列今天以後全部、一次複製。
- 資料不齊全：照樣記、空欄留白，阿麒禮貌問一次、不追問；卡片和接龍頁標「待補」。
- 驗證：`test:talent-chain` 18 項；本機資料庫 upcoming（11/26 不列）和待補 6 個情境；本機瀏覽器 `/chain`（沒登入看不到資料）；`pnpm run build` 通過。原型 UIP-004 加了第 ⑤ 個畫面和待補。

### 上線（擁有者同意，2026-12-03）

- commit 063e4f3 push main，Vercel production Ready（51 秒）。這批不用動資料庫。
- 正式站：`/chain`、`/chain/2026-12-10`、三個新圖示都是 200；沒登入只看到「用 LINE 登入」，頁面裡沒有來賓資料。
- 還要在 LINE 實測（ACC-011 3.1、3.2、3.2a、3.2b、3.4、4.3）：「@阿麒 人才接龍」、一行加來賓（缺欄位）、座位交代（沒綁定）、卡片在手機和電腦版的樣子、複製文字貼回群組。

### 補 12/17 來賓（擁有者同意，2026-12-03）

- 來源：公開討論區王柏詠兩則 @阿麒（11:04 加來賓、11:05 說餐飲類別和執事），在 TC-003 上線前，所以當時沒收。
- 用 `recordGuests` 先 dry run 再寫入正式站：1 筆 `guest`（12/17，confirmed），專業別「餐飲（林記海南雞飯）」，引薦人和執事都對到王柏詠，備註「排在柏詠旁邊」，來源指向這兩則訊息；關係指數、加入意願、目的留空（待補）。`OperationLog talent_chain_recorded` 1 筆。
- 現在接龍簿：12/10 三位、12/17 一位。

## TC-005（已上線 2026-12-03，commit 34971ba）

變更：
- `src/server/a-qi/talent-chain.ts`：`importChainGuests`、`dismissChainGuest`；`ChainGuestView` 多 `applied`、`participationId`。
- `src/app/(console)/console/events/[eventKey]/attendance/page.tsx`、`chain-actions.ts`（新）：人才接龍卡片和幹部操作。
- `.claude/skills/weekly-seating/scripts/chain-guests.mjs`（新）、`SKILL.md`：從接龍簿讀來賓。

決定：不另開 `/guests` 分頁，放在「出席與代理」頁的來賓表上面；匯入後的編輯、簽到沿用來賓表。sessionId 在匯入時補，不在建立例會的程式加掛鉤。

驗證：本機資料庫匯入 6 個情境、本機瀏覽器按「匯入」；`chain-guests.mjs` 正式站唯讀；`test:talent-chain` 18 項、eslint、tsc、`git diff --check`、`pnpm run build` 通過。測試資料已刪（只刪自己建的測試來賓）。

### TC-005 上線（擁有者同意）

- commit 34971ba push main，Vercel production Ready（55 秒），不用動資料庫。
- 正式站 `/`、`/console/events/2026-12-03/attendance`、`/chain`、`/console/a-qi` 都是 200；沒登入的頁面沒有接龍資料。
- 12/10、12/17 的例會還沒建立，人才接龍卡片要等例會建立後才會出現在那場的「出席與代理」。

### 複製接龍文字照模板（擁有者 2026-12-03）

- `formatChain` 加注意事項和連結：標題、欄位列、來賓、注意事項、連結，中間空一行。
- 對阿麒說的話（「在這邊，幫我整理成簡易了解的版本」）不算注意事項：收錄時不存，讀出來時也過濾（正式站 12/10 舊資料裡那一行因此不再出現）。
- 驗證：`test:talent-chain` 21 項（含完整模板比對、再解析一次結果相同）；用正式站 12/10 資料（唯讀）產生的文字和擁有者給的模板一致，只差分隔符號、編號統一，來賓之間不空行。
- 上線（擁有者同意）：commit 39ca133 push main，Vercel production Ready（42 秒），不用動資料庫。`/`、`/chain`、`/chain/2026-12-10`、`/console/a-qi` 都是 200，沒登入看不到接龍內容。另一個工作階段同時在改阿麒預算的檔案，沒有一起 commit。

## TC-006（已上線 2026-12-03，commit 35775f2）

- Q5：LINE 群組推播照人數算則數，來賓接待組 28 人，每週推一次一個月約 112～140 則（免費 200 則）。擁有者選「不推播，有人問才回」。
- 「@阿麒 明天來賓」等說法：webhook 直接回一張卡片（reply，不計額度，不經過 AI），列那場例會的來賓和執事；例會的來賓加上接龍還沒匯入的。
- 修正：欄位列最後是「執事」時，只寫目的的那一格不再當成執事（本機資料庫測試抓到）。
- 驗證：`test:talent-chain` 24 項；本機資料庫來賓名單和卡片；真實 12/3、12/10 接龍重跑結果不變；eslint、tsc、`git diff --check`、build 通過。
- 注意：這個資料夾裡另一個工作階段有 2 個還沒 push 的 commit（阿麒預算、角色設定），上線時不能一起推出去。
- 上線（擁有者同意「只推我的」）：本機 main 有另一個工作階段 2 個還沒 push 的 commit，所以從 origin/main 開暫時 worktree，只套這次的 9 個檔案，commit 35775f2 推上 main；本機 main 也放一個內容相同的 commit（patch-id 相同，那個工作階段 rebase 時會自動略過）。Vercel production Ready；`/`、`/chain`、`/console/a-qi`、`/console/events/2026-12-03/attendance` 都是 200。
