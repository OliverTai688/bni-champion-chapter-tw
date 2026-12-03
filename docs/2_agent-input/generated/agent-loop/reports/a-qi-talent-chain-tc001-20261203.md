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
