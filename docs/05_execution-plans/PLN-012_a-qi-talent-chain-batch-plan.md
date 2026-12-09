# PLN-012：阿麒接龍簿與座位交代批次計畫

Date: 2026-12-03
Status: Shipped（TC-001～TC-006 已上線 2026-12-03）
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
- [x] Q5 不推播，有人問才回（群組推播照人數算則數，2026-12-03）。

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

Status: Shipped（2026-12-03，commit 063e4f3；擁有者看過原型後同意上線）

- [x] 工具 `record_guest`、`update_guest`、`list_chain`、`record_seating_note`（`src/server/a-qi/chain-tools.ts`），在 LINE 群組和交流區都能用，沒綁定的人也能用（Q4）。
- [x] 卡片原型 `docs/04_ui-proposals/UIP-004_a-qi-talent-chain-cards.html`（不出聲、接龍卡片、已加入卡片、座位交代）。擁有者還沒看過。
- [x] 接龍卡片 `src/server/a-qi/chain-flex.ts`：沿用提醒卡片的配色和元件（`flex.ts` 匯出共用的小元件），新圖示 `badge-users-teal`、`badge-user-plus-ochre`、`copy-ink`（`scripts/build-line-icons.mjs`，原本的圖示重產後完全相同）。
- [x] 沒綁定的人：座位交代照樣記下（長期規則寫 `AgentMemory`，`createdBy` 是他的 LINE 名稱），伺服器在回覆最後加綁定連結，不靠模型。
- [x] 綁定說明已在 96eb3de 改正（`bindingGuide`）；這批在群組的背景說明加「沒呼叫工具就不要說已經記下」。`prompts.ts` 沒動（另一個工作階段在改服務範圍）。
- [x] `get_seating_context` 帶入 `talentChain`、`seatingNotes`，並說明 attendance 還沒有的來賓要排進草稿、寫進 openQuestions。
- [x] webhook 把這則 @阿麒 的 `LineMessage` id 傳給工具，來賓和座位交代都指回來源訊息。
- [x] 「@阿麒 人才接龍」不寫日期：今天以後所有日期一張卡片（`upcomingChainCard`），不經過 AI（`chainRequest`，有測試）；寫日期就回那一天。`list_chain` 的 eventKey 給空字串也是今天以後全部。來賓群組（category guest）不回。
- [x] 資料不齊全：照樣記、空欄留白；`record_guest` 回傳 missing，阿麒只禮貌問一次、不追問（R2.2a）。已加入卡片寫「待補：…」，列表卡片那一列加鉛筆圖示，底部寫幾位待補。

驗收：ACC-011 §3。

## TC-004 接龍頁

Status: 基本版 Shipped（2026-12-03，commit 063e4f3，和 TC-003 一起）

- [x] `/chain/[date]`：會員或幹部才看得到（`getViewer`），沒登入只顯示「用 LINE 登入」；前後週、其他有接龍的日期、注意事項和連結、待確認標示、`?focus=` 標出那一位、`?copy=1` 把複製區放最上面。
- [x] 「複製接龍文字」（`formatChain`，群組原本的格式）。
- [x] 頁面資料只有接龍欄位和會員姓名，不帶 LINE userId、原文、會員 id、群組名稱。
- [x] `/console/a-qi` 人才接龍卡片的日期連到這頁。
- [x] `/chain`：今天以後全部日期、一次複製全部；各頁「其他日期」和 `/console/a-qi` 都只列今天以後。接龍頁的來賓卡片顯示「待補」。

驗收：ACC-011 §4。

## TC-005 後台與匯入

Status: Shipped（2026-12-03，commit 34971ba）

- [x] 不另開分頁：`出席與代理` 頁的「來賓」上面加「人才接龍」卡片（`attendance/page.tsx`、`attendance/chain-actions.ts`）。整批「匯入 N 位為來賓」（只有已確認的）、逐位「匯入／對上」、「不採用」；狀態：未匯入、待確認、已匯入、已在來賓名單。都要 `requireLeader()`。
- [x] `importChainGuests`：建立 `Participation kind=guest`（沿用 `addGuest`），引薦人、執事對到會員；對不到的和關係／意願、目的寫進備註；名字已經是來賓的只對上；來賓被刪掉的可以再匯入；`OperationLog talent_chain_imported` 只寫數量。`dismissChainGuest` 標不採用。
- [x] 例會建立時補 `sessionId`：改成匯入時補（同日期的事項一次補上）。其他地方都用日期找，不需要在建立例會的程式裡加掛鉤。
- [x] `weekly-seating` skill：`chain-guests.mjs`（唯讀）列出接龍簿的來賓、待確認、座位交代，`--out` 寫成 `add-guests.mjs` 的格式；SKILL.md 第 1 步先讀接龍簿。

驗收：ACC-011 §5。

## TC-006 例會的來賓和執事（Q5：回覆，不推播）

Status: Shipped（2026-12-03，commit 35775f2）

- [x] `guestListRequest`（有測試）：「@阿麒 明天來賓」「這週來賓」「下週來賓」「12/10 來賓」「執事」→ 那場例會的日期；「來賓接龍」、加來賓、其他問題不算。
- [x] `meetingGuestList`：例會的來賓（Participation）加上接龍裡還沒匯入的，執事、引薦人對到會員；例會頁公開時給座位表連結。
- [x] `guestListCard`：每位一列，右邊是執事或「執事未定」，接龍來的標「接龍」；按鈕「座位表」「完整接龍」。webhook 直接回，不經過 AI，來賓群組不回。
- [x] 順手修 TC-001 的解析：欄位列最後是「執事」時，只寫目的沒寫「：執事」的（「聽簡報」）不再當成執事。

## TC-007 跨日期接龍與網站編輯（擁有者，2026-12-04）

Status: 跨日期 Shipped（5af0695、ffc389c）；網站編輯見下方 commit

- [x] 一則訊息裡，接龍後面單獨一行日期（「12/17」）開始那天的來賓，沿用上面的欄位；以前全部算到第一天（kevin 12/4 那則：12/10 被算成 7 位）。
- [x] 多一格時多的併進專業別，少一格時空的是引薦人，關係指數、加入意願留在數字的位置。
- [x] 引薦人「柏詠」「王柏詠」是同一位會員時，不算衝突。
- [x] 複製接龍文字：每一天依序（之後的日期用「12/17」一行開頭），最後才是注意事項和問卷連結；沒有自己的注意事項就用平常那段。日期頁可以選「這天以後全部」或「只有這一天」；文字框會撐到全部看得到。
- [x] 正式站修正（擁有者同意）：12/10 剩 4 位；江姿嬅、王吟方、劉子綾移到 12/17（舊的三筆標成 moved，留紀錄），12/10 注意事項拿掉多出來的「12/17」。
- [x] 網站編輯：接龍頁每位來賓有「編輯」，會員和幹部都能改；存的就是畫面上的值（清空就是空白），接龍文字跟著更新，history 記誰改的（`web`）。改引薦人會清掉引薦人衝突。
- [x] 群組更新：在群組貼補好的接龍，阿麒照名字合併，空的欄位補上、改過的欄位更新（引薦人不同才要幹部確認）。

## TC-008 ❌ 取消列、值日表和英雄榜、週三自動排座位（擁有者，2026-12-09）

Status: Implemented（本 commit）；自動排座位的排程在擁有者的電腦上（Claude Code 排程工作）

- [x] 接龍一行開頭（編號前後都算）有 ❌ ❎ ✖ ✗ ✘ 🚫：這位來賓不來了。已登記的標成 dismissed（history `cancelled`），沒登記的略過，不再新增成「❌1. 某某」。
- [x] 正式站修正（擁有者同意）：12/10 的「❌1. 艾麗蓉Eliza」標成 dismissed，留 OperationLog；12/10 剩 3 位，都有執事。
- [x] `src/lib/a-qi/meeting-roles.ts`（有測試）：從群組訊息讀一場例會的值日生／音控（聲控）／攝影（日期獨立一行、同一行、接龍後面的表格）和英雄榜（要有「12/10英雄榜」這種有日期的標題）。接龍行裡的「婚禮攝影」不算。
- [x] `meetingRolesFor` 和 `get_seating_context` 的 `postedDuties`、`postedHeroes`：記錄中群組 28 天內，每個職務、英雄榜各取最新一則；名字對會員（別名、暱稱、綁定的 LINE 名稱、發過言的 LINE 名稱），對不到的寫進 openQuestions。
- [x] 擁有者確認資訊組值日表的 LINE 名稱：Johnson🌾 = 林子晏、Max = 韓政諺、風來のKIRIN… = 林道元。正式站建了這三位的 `MemberIdentity`（LINE userId 取自他們在群組發過的訊息）並補上舊訊息的 memberId，留 OperationLog `line_identity_linked`；`CHAPTER_NICKNAMES` 加 johnson、max。
- [x] 週三自動排座位：`watch-inputs.mjs`（四項資料齊不齊、上次排完後有沒有變、網站上有沒有人改過座位表）、`ask-confirm.mjs`（要確認的事私訊戴宇星：寫一筆 `seating_question`，由 reminders cron 送出，算進提醒的每月推播上限，同一段話不重送，每週最多 3 則）。流程寫在 weekly-seating 的 SKILL.md「Automatic Wednesday run」。

## 上線後

- [x] 小樹（蘇冠霖）12/3 交代的兩條新夥伴座位規則，擁有者同意後寫進正式站 `AgentMemory`（scope `seating`，`createdBy` 蘇冠霖（小樹），來源是他 09:45 的更正訊息），2026-12-03。
- [ ] 私訊小樹說明規則已記下，並附綁定連結。擁有者已同意內容，但還沒發出：本機沒有 `LINE_MESSAGING_ACCESS_TOKEN`；`vercel env pull` 拿不到真正的值（Vercel 的 sensitive 變數只拉得到短的替代值，LINE 回 401），所以沒有推播出去，也沒用掉額度。改由擁有者在 LINE 官方帳號後台的聊天貼上。
