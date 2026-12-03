# PLN-012：阿麒接龍簿與座位交代批次計畫

Date: 2026-12-03
Status: In progress（TC-001、TC-002 已上線 2026-12-03；下一批 TC-003）
Related: PRD-009、ARC-012、ACC-011、PLN-008 AQ-004

照順序做，每批可以單獨上線。這些是 AQ-004（讀群組整理事項）的第一部分：先做接龍和座位交代，其他事項（請假、代理、群組用途）之後照同一個 `AgentNote` 加。每批結束跑：

```bash
pnpm run test:talent-chain
pnpm run prisma:validate
pnpm run lint
pnpm run build
git diff --check
```

正式資料庫只在擁有者同意後才動，而且只建新集合的索引。LINE 實機測試在「BNI商會AI協助可能實作與討論區」做，來賓用假名。

## TC-000 決策

Status: Decided（2026-12-03）

- [x] Q1 不出聲收錄沒 @ 的接龍（建議預設）。
- [x] Q2 有 @ 才回，兩行以內＋連結（建議預設）。
- [x] Q3 關係指數、加入意願會員都看得到。
- [x] Q4 沒綁定的人交代座位照樣生效，同時提醒到網頁綁定。
- [ ] Q5 每週三推給來賓接待組（TC-006 前再問）。

## TC-001 接龍解析器（純函式）

Status: Implemented（2026-12-03）

- [x] `src/lib/a-qi/talent-chain.ts`：`looksLikeTalentChain`、`parseTalentChains`、`mergeChainEntries`、`guestKey`、`nextMeetingDate`、`formatChain`（複製成接龍文字）。
- [x] `scripts/test-talent-chain.mjs`（`node:test`，理由：格式寫法很多種，最容易錯，而且之後 webhook 會不出聲地依它寫資料）。測試資料照 12/3、12/10 實際接龍的格式，姓名換成假名。
- [x] `package.json`：`test:talent-chain`。

驗收：ACC-011 §1。

## TC-002 資料表與不出聲收錄

Status: Shipped（2026-12-03，commit 397b267；正式站 AgentNote 索引已建，擁有者同意）

- [x] Prisma：`AgentNote`（ARC-012 §2）。`scripts/create-agent-note-indexes.mjs`（本機和正式站都已建，正式站 5 個索引、0 筆資料）。
- [x] `src/server/a-qi/talent-chain.ts`：`recordTalentChain`（subjectKey 去重、history、引薦人衝突標 pending、同一則訊息不重複收）、`forgetNoteQuotes`（R2.6 刪訊息時拿掉原文引用）、`listChainDates`。
- [x] `src/lib/a-qi/member-names.ts`：引薦人、執事對到會員（全名、名字兩字、暱稱、稱謂、LINE 顯示名稱），只有唯一的才算。
- [x] webhook：`recordGroupMessage` 存好訊息後，文字訊息 `looksLikeTalentChain` 為真才在回應後收錄，不回話。失敗只寫 log。
- [x] `/console/a-qi`「人才接龍」卡片：各日期來賓數、待確認數、例會尚未建立。
- [x] 解析器修正：接在注意事項後面的來賓行也算（整份複製後加在最後一行的情況，本機資料庫測試抓到的）。

驗收：ACC-011 §2。

## TC-003 @阿麒 工具與短回覆

- [ ] 工具 `record_guest`、`update_guest`、`list_chain`、`record_seating_note`（ARC-012 §4）。
- [ ] 先做卡片原型 `docs/04_ui-proposals/UIP-004_a-qi-talent-chain-cards.html`（已加入卡片、接龍卡片），擁有者確認。
- [ ] 接龍卡片（Flex，沿用提醒卡片的樣式，PRD-009 R2.1、R2.3）。
- [ ] 沒綁定的人：座位交代照樣記下，回覆最後加綁定連結 `/login?next=/me`。
- [ ] 系統提示：只說工具結果裡做到的事；綁定說明改正（只加好友不算）。
- [ ] `get_seating_context` 帶入接龍來賓和座位備註。

驗收：ACC-011 §3。

## TC-004 接龍頁

- [ ] `/chain/[date]`（LIFF、限會員），前後週切換，「複製成接龍文字」。
- [ ] DTO 不帶 LINE userId、原文、會員 id。

驗收：ACC-011 §4。

## TC-005 後台與匯入

- [ ] `/console/events/[eventKey]/guests`：編輯、刪除、看來源、匯入成 `Participation kind=guest`（`requireLeader()`、`OperationLog`）。
- [ ] 例會建立時把同日期的 `AgentNote` 補上 `sessionId`。
- [ ] `weekly-seating` skill 可以從接龍簿讀來賓，不用再貼。

驗收：ACC-011 §5。

## TC-006 每週三推給來賓接待組（選做，等 Q5）

- [ ] 指定群組、時間、內容（來賓＋執事），走推播額度檢查。

## 上線後

- [x] 小樹（蘇冠霖）12/3 交代的兩條新夥伴座位規則，擁有者同意後寫進正式站 `AgentMemory`（scope `seating`，`createdBy` 蘇冠霖（小樹），來源是他 09:45 的更正訊息），2026-12-03。
- [ ] 私訊小樹說明規則已記下，並附綁定連結。擁有者已同意內容，但還沒發出：本機沒有 `LINE_MESSAGING_ACCESS_TOKEN`；`vercel env pull` 拿不到真正的值（Vercel 的 sensitive 變數只拉得到短的替代值，LINE 回 401），所以沒有推播出去，也沒用掉額度。改由擁有者在 LINE 官方帳號後台的聊天貼上。
