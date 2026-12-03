# PLN-011：阿麒群組提醒批次計畫

Date: 2026-12-03
Status: Implemented（RM-001–RM-005 一次完成，2026-12-03）
Related: PRD-008、ARC-011、ACC-010

照順序做。每個批次都可以單獨上線、單獨驗收。每批結束跑：

```bash
pnpm run prisma:validate
pnpm run lint
pnpm run build
git diff --check
```

正式資料庫只在擁有者同意後才動，而且只建新集合的索引（ARC-011 §2）。測試在「BNI商會AI協助可能實作與討論區」（7 人）做，不在公開討論區或領導團隊群組測。

## RM-000 決策

Status: Decided（2026-12-03）

- [x] PRD-008 Q1：輕用量（免費）方案，每月 200 則、不能加購；`REMINDER_MONTHLY_PUSH_CAP = 160`。
- [x] Q2：**改成群組建立、私訊每位負責人**（擁有者 2026-12-03）。私訊阿麒也能建立。
- [x] Q3：已綁定會員都能建立；幹部可以關群組。
- [x] Q4：預設每天 09:00 一個時段。
- [x] Q5：直接加入，不用先確認。

## RM-001 從 @阿麒 建立提醒，回卡片（還不發送）

目標：群組裡交代的事變成資料，阿麒回一張表格卡片。

- [x] Prisma：`Reminder`、`ReminderDelivery`、`LineChat.remindersEnabled`。
- [x] `src/server/reminders/schedule.ts`：依 ARC-011 §4.3 算 `nextRemindAt`（台灣時間）。加 `node --test` 的最小測試，說明理由：時區和期限規則最容易錯。
- [x] Webhook 帶上 mentionees 的 `userId`，`answerGroupMention` 把被 @ 的人和會員對照傳給 AI。
- [x] `add_reminders`、`list_reminders` 工具，加到 `lineGroupTools`（沒綁定的人沒有）。
- [x] `src/server/reminders/flex.ts`：加入後的卡片、提醒列表卡片。`messaging.ts` 支援 `flex`。
- [x] `answerGroupMention`：建立了提醒就把文字縮短，接上卡片。
- [x] 系統提示：不再說「沒辦法提醒」，說明會在什麼時候發（這批先說「提醒發送下一版上線」）。
- [x] `/console/reminders` 唯讀清單（幹部），讓建立的結果看得到。
- [x] 正式站建索引腳本 `scripts/create-reminder-indexes.mjs`。

驗收：ACC-010 §1。

## RM-002 群組提醒頁（LIFF）與幹部操作

- [x] `src/server/reminders/access.ts`：幹部，或 LINE 確認是群組成員（快取 10 分鐘）。
- [x] `/reminders/[chatId]`：頁籤、完成、刪除、復原；切換其他群組。
- [x] `/console/reminders`：篩選、修改日期與負責人、手動新增、每個群組的提醒開關。
- [x] console 選單加「提醒」。

驗收：ACC-010 §2。

## RM-003 卡片按鈕與聊天指令

- [x] Webhook postback：`rem:del`、`rem:undo`、`rem:done`，權限檢查。
- [x] `update_reminder`、`close_reminders` 工具，「@阿麒 BOD 流程那個不用提醒了」可以用。
- [x] 「@阿麒 提醒列表」回卡片。
- [x] 24 小時內其他群組有相同事項時提示（PRD-008 R1.6）。

驗收：ACC-010 §3。

## RM-004 定時發送

- [x] ~~`messaging.ts` 支援 `textV2` 的 mention~~：改私訊後不需要。
- [x] `/api/cron/reminders`，`vercel.json` 每 10 分鐘。
- [x] 同群組同時段合併、`ReminderDelivery` 防重送、夜間不發、群組關閉或離開不發、額度上限。
- [x] 每天讀一次 LINE 本月用量，幹部頁顯示。
- [x] 提醒卡片的「完成」按鈕。
- [x] 系統提示改成實際的提醒時間說明。

上線前：`REMINDER_MONTHLY_PUSH_CAP=160` 設定在 Vercel；擁有者再確認一次要不要升級方案，或改成私訊負責人（一人一則）。

驗收：ACC-010 §4。

## RM-005 我的提醒與收尾

- [x] `/me/reminders`：負責人是我的提醒。
- [x] `/me` 首頁加入口。
- [ ] 在測試群組實際用一週，記錄誤判（日期、負責人）次數，調整提示。（MANUAL_REQUIRED）
- [ ] 回報主席、資訊組。（MANUAL_REQUIRED；群組功能預設開著，幹部可以在 `/console/reminders` 關掉）

驗收：ACC-010 §5。

## RM-006 提醒卡片不超過一個手機畫面，阿麒風格

Status: Implemented（2026-12-03，等擁有者同意上線）

擁有者要求（2026-12-03）：多則提醒時回覆太長會洗版；圖示都用 Lucide；卡片要高級、有阿麒的風格；**一般問答太長時照樣用文字完整顯示**（不截斷）。

設計稿：`docs/04_ui-proposals/UIP-003_a-qi-reminder-cards.html`。配色取自阿麒的圖文選單：奶油紙 `#F6EFDF`、深褐墨 `#45352A`、次要 `#88775B`、赭紅 `#C46A47`、霧藍綠 `#6F9894`、金黃 `#C9952F`、細金線 `#E2D3AE`。

- [x] 有提醒卡片時只送**一張卡片**，沒有另外的文字泡泡；阿麒的回覆放在卡片標題下（最多 2 行）。
- [x] 每件一行：日期膠囊（下次提醒日；每天／每週寫「每天」「每週」）｜事項（超過用「…」）｜負責人短名（多人「宜均+1」）｜要確認時行尾加赭紅的 Lucide `CircleAlert`。最多 8 列，超過寫「還有 N 件」。
- [x] 標題左邊是阿麒頭像（霧藍綠圓框）；到期私訊用赭紅圓底的 `BellRing` 徽章。底部一個深褐按鈕「查看全部／管理」（Lucide `ListChecks`）。
- [x] ~~點一行由阿麒回一則細節訊息~~ → **改成點一行直接打開網站**（`/reminders/[chatId]?focus=<id>`，那一件排第一、金色標示），在網站完成、刪除、改時間。擁有者 2026-12-03：點了就多一則訊息很尷尬，群組裡不要有任何洗版。只有私訊提醒卡片的「完成」勾還是在 LINE 裡按（回覆只在自己的私訊）。舊卡片按「看細節」在群組不再回覆。
- [x] postback 都不帶 `displayText`，按按鈕不會用按的人的名義多出訊息；刪除後的「復原」也是快速回覆。
- [x] 到期私訊卡片：每件兩行（事項；來自哪個群組・誰交代・截止日），右邊霧藍綠的勾就是「完成」。
- [x] Lucide 圖示和阿麒頭像由 `scripts/build-line-icons.mjs` 產生 PNG，放在 `public/line/`（Flex 不能用 SVG）。網站的提醒清單也把 emoji 換成 Lucide。
- [x] 一般問答：照原本的文字完整顯示，不截斷（擁有者決定）。
- [x] 驗證：真正的卡片 JSON 貼到 LINE Flex Message Simulator，LINE 接受；7 件的卡片約 380px 高。圖片要上線後才看得到。
- [x] 一起上線：`deliver.ts` 發送時才查負責人的 LINE 綁定，之後才綁 LINE 的人也收得到。

驗收：ACC-010 §6。

## 之後

- 簡報缺件提醒（PRD-007 S1）：收件表的缺件一鍵變成提醒。
- 一對一聊天的個人提醒、私訊負責人（PRD-008 Q2 的第二階段）。
