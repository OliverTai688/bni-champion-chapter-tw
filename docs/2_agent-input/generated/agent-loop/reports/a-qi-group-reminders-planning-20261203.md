# 阿麒群組提醒：規劃報告

Date: 2026-12-03
Task: 擁有者要求先規劃「群組提醒」（PRD-008）。只寫文件，沒有改程式、沒有動正式資料。

## 觀察（只有數字和改寫）

- 讀了正式資料庫（唯讀）裡含「提醒／記得／別忘」的群組訊息和阿麒在群組的回覆。
- 2026-12-03 有 4 則 @阿麒 請它提醒，來自主席，分在公開討論區和領導團隊兩個群組；其中一段 BOD 分工兩個群組各貼一次。
- 一則訊息最多交代 5–6 件事，每件有 @ 負責人；期限有單次（12/6、12/9、12/10），也有「每天提醒」。
- 阿麒 4 次都回答「我沒辦法主動提醒」，只能整理清單。
- 資訊組在 AI 討論區列出阿麒要學的事：群組提醒、對話更精簡、提醒能在網站查看。

## 限制查核

- Vercel 團隊是 Pro 方案：cron 可以每 10 分鐘。
- 本機沒有 LINE Messaging API token（只在 Vercel），沒有查到 LINE 方案與本月用量；列為 PRD-008 Q1。
- 群組推播每位成員算一則；5 個群組 7–42 人。

## 新增文件

- `docs/01_product-requirements/PRD-008_a-qi-group-reminders.md`
- `docs/02_architecture-and-rules/ARC-011_a-qi-group-reminders-architecture.md`
- `docs/05_execution-plans/PLN-011_a-qi-group-reminders-batch-plan.md`
- `docs/08_acceptance-and-qa/ACC-010_a-qi-group-reminders-acceptance.md`
- `docs/00_manual-and-index/MAN-001_document-index.md`（加索引）

## 需要擁有者決定（PRD-008 §6）

Q1 LINE 方案與每月推播上限；Q2 提醒發到原群組並 @ 負責人；Q3 已綁定會員都能建立；Q4 預設每天 09:00；Q5 直接加入、不用先確認。

## 決定（2026-12-03 第二輪）

- 擁有者請我用 Chrome 看 LINE 後台決定 Q1：阿麒是輕用量（免費）方案，每月 200 則、不能加購，本月已用 7 則。提醒上限定為 160 則。
- Q2–Q5 照建議。
- 影響：免費方案下群組推播很貴（每位成員一則），每天提醒做不到；RM-001–RM-003 都是回覆，不算額度，不受影響。RM-004 前要決定升級或改私訊負責人。

## 建議下一步

RM-000 決策後做 RM-001（建立提醒＋卡片回覆，還不發送），在 AI 討論區群組試。

## 實作（2026-12-03 第三輪）

擁有者：「直接建立目標全部實作完成推上去」，並把 Q2 改成「群組建、私訊發」。

- RM-001–RM-005 一次完成：資料模型、排程規則與測試、阿麒提醒工具（群組＋私訊）、Flex 卡片、卡片按鈕（刪除／復原／完成）、「提醒列表」指令、每 10 分鐘的 cron、群組提醒頁（LIFF）、我的提醒、幹部提醒頁（篩選、新增、修改、群組開關、本月用量）。
- 驗證：`pnpm run test:reminders` 13 項通過；`lint`（只有原本就有的 1 個 warning）、`build` 通過；本機資料庫看過三個頁面、cron（沒有 token 時記成 line_error 並排到下一個時段、未授權 401）、簽章假 webhook 的刪除權限。
- 還沒驗證（MANUAL_REQUIRED）：LINE 實機的卡片樣子、私訊送達、@ 的 userId 是否拿得到。LINE 拒絕卡片時會改送純文字＋提醒頁連結。
- 正式資料庫：只對 `Reminder`、`ReminderDelivery` 兩個新集合建索引。
