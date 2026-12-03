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

## 之後

- 簡報缺件提醒（PRD-007 S1）：收件表的缺件一鍵變成提醒。
- 一對一聊天的個人提醒、私訊負責人（PRD-008 Q2 的第二階段）。
