# ARC-011：阿麒群組提醒架構

Date: 2026-12-03
Status: Implemented（2026-12-03）。Q2 改成私訊負責人：§1、§2 的 ReminderDelivery、§5.2、§6 以本段為準。

> **實作與草稿的差異**
> - 發送：每位負責人一則私訊（`pushMessage(lineUserId)`），不在群組推播，所以不需要 `textV2` mention。
> - `ReminderDelivery`：`recipient`（LINE userId）、`memberId`、`slotKey`、`reminderIds`、`status`、`reason`，`@@unique([recipient, slotKey])`。
> - 送不到的原因：`not_friend`（LINE `GET /profile/{userId}` 404）、`no_line`（負責人沒綁 LINE、也沒被 @）、`quota`（本月提醒私訊到上限，或 LINE 的本月用量到方案上限，或 LINE 回 429）、`line_error`。
> - 狀態多一個 `missed`（最後一個時段沒送到任何人）和 `previousStatus`（復原用）。
> - 私訊阿麒：訊息有「提醒」就交給 AI（`lineDirectTools`：時間＋四個提醒工具），提醒的 `chatId` 是那個人的一對一 `LineChat`，在 `/me/reminders` 看。
> - 程式：`src/lib/reminders/schedule.ts`、`src/server/reminders/{service,flex,deliver,access}.ts`、`src/server/a-qi/reminder-tools.ts`、`src/app/api/cron/reminders/route.ts`、`src/app/(public)/reminders/`、`src/app/(member)/me/reminders/`、`src/app/(console)/console/reminders/`。測試：`pnpm run test:reminders`。
Related: PRD-008、ARC-008（LINE 與 LIFF）、ARC-009（阿麒工作室、群組記錄）、PLN-011、ACC-010

## 1. 流程

```txt
群組訊息 @阿麒「請提醒…」
-> webhook（events.ts）：記錄訊息，帶上被 @ 的人的 userId
-> answerGroupMention：AI 用 add_reminders 工具，一次建立多筆 Reminder（同一個 batchId）
-> 回覆：一句文字 + Flex 卡片（表格、刪除按鈕、「查看全部提醒」LIFF 連結）

Vercel Cron 每 10 分鐘：/api/cron/reminders
-> 找 nextRemindAt <= 現在 的提醒，依群組合併
-> 每個群組一次推播：textV2（@負責人）+ Flex（今天的事、完成按鈕）
-> 寫 ReminderDelivery，更新狀態與下一次提醒時間

卡片按鈕（postback）-> webhook -> 刪除 / 完成 / 復原
網站：/reminders/[chatId]（LIFF，群組成員）、/console/reminders（幹部）、/me/reminders（負責人）
```

## 2. 資料模型（新增，只加不改）

```prisma
// 一件提醒（PRD-008）。內容只給原群組成員、幹部、負責人看，不進公開 DTO。
model Reminder {
  id               String    @id @default(auto()) @map("_id") @db.ObjectId
  chatId           String    @db.ObjectId          // LineChat：在哪個群組建立、發到哪個群組
  batchId          String                          // 同一則訊息建立的提醒共用，卡片用
  task             String                          // 事項短句，最多 120 字
  note             String?                         // 補充（例如「12/10 培訓分享是重點」）
  assignees        Json                            // [{ memberId?, lineUserId?, name, matched: bool }]
  assigneeMemberIds String[] @db.ObjectId          // 方便查「我的提醒」
  dueAt            DateTime?                       // 期限（台灣時間當天結束前）
  rule             Json                            // { kind: once|daily|weekly|before_due, at: "09:00", days?: [..], startsOn?, endsOn? }
  nextRemindAt     DateTime?                       // null = 不會再發
  status           String                          // scheduled | reminding | sent | done | cancelled
  remindCount      Int       @default(0)
  lastRemindedAt   DateTime?
  needsReview      String[]                        // 「日期不確定」「負責人沒對到」…
  origin           String                          // line_mention | console
  sourceMessageId  String?                         // LineMessage.lineMessageId
  sourcePostId     String?   @db.ObjectId          // AgentPost（@阿麒 的那則）
  createdByMemberId String?  @db.ObjectId
  createdByName    String
  closedByName     String?                         // 誰完成或刪除
  closedAt         DateTime?
  createdAt        DateTime  @default(now())
  updatedAt        DateTime  @updatedAt

  @@index([chatId, status])
  @@index([status, nextRemindAt])
  @@index([assigneeMemberIds])
  @@index([batchId])
}

// 每次發送一筆，避免重送，也算推播額度。
model ReminderDelivery {
  id          String   @id @default(auto()) @map("_id") @db.ObjectId
  chatId      String   @db.ObjectId
  slotKey     String                    // 例如 "2026-12-09T09:00"
  reminderIds String[] @db.ObjectId
  status      String                    // sent | skipped | failed
  reason      String?                   // quiet_hours | quota | ai_off | left_group | line_error
  recipients  Int?                      // 群組人數，用來估推播則數
  createdAt   DateTime @default(now())

  @@unique([chatId, slotKey])
}
```

- 選填欄位建立時一律寫 `null`，查詢用 `OR: [{ f: null }, { f: { isSet: false } }]`（AGENTS.md 的 MongoDB 規則）。
- 正式站建索引只用 `$runCommandRaw createIndexes`，針對這兩個集合，不跑 `db push`。
- `LineChat` 加一個選填欄位 `remindersEnabled Boolean?`（null 視為開），幹部可以關掉某個群組的提醒。

狀態：

| status | 中文 | 意思 |
|---|---|---|
| `scheduled` | 已加入（待提醒） | 還沒發過 |
| `reminding` | 提醒中 | 每天／每週的提醒，已經發過，還沒到結束日 |
| `sent` | 已提醒 | 最後一次已發出，`nextRemindAt = null` |
| `done` | 完成 | 有人標完成，不再發 |
| `cancelled` | 已刪除 | 軟刪除，可以復原（回到原狀態並重算 `nextRemindAt`） |

## 3. Webhook 的改動（`src/server/line/events.ts`）

- `LineEvent.message.mention.mentionees` 補上 `index`、`length`、`type`、`userId`。LINE 只在對方同意時才給 `userId`，所以可能沒有。
- 把「訊息裡被 @ 的人」整理成 `[{ text: "@Wade 園藝", lineUserId?, memberId? }]`（用 `findMemberByLine` 對會員），傳給 `answerGroupMention`，放進給 AI 的動態內容。不改 `LineMessage` 的欄位。
- 新增 postback 處理（群組也會收到 postback，來源有 `userId`）：

| data | 動作 |
|---|---|
| `rem:del:<id>` | 刪除 → 回覆「已刪除『事項』」+ 快速回覆「復原」 |
| `rem:undo:<id>` | 復原 |
| `rem:done:<id>` | 完成 |

  權限（PRD-008 R4.1）：按的人綁定的會員是建立者、負責人，或 `hasActiveLeadershipTerm`。不是的話回一句說明，不改資料。

## 4. 阿麒的工具（`src/server/a-qi/reminder-tools.ts`）

加到 `lineGroupTools`，也給 `/console` 的阿麒交流區用（交流區可以指定群組）。

| 工具 | 輸入（AI 給的） | 伺服器做的 |
|---|---|---|
| `add_reminders` | `items: [{ task, assignees: [名字或 @文字], dueDate?, rule: { kind, at?, startsOn?, endsOn?, weekday? }, note?, unsure?: [..] }]` | 對負責人、算 `nextRemindAt`、檢查 24 小時內其他群組的相同事項、寫入、記 `OperationLog reminder_created`（只有數量） |
| `list_reminders` | `status?` | 這個群組的提醒，給 AI 找要刪哪一件 |
| `update_reminder` | `id, 改哪些欄位` | 改日期、負責人、事項，重算時間 |
| `close_reminders` | `ids, action: done|cancel` | 同 postback 的權限檢查 |

- 群組 id、誰在說話都從 `AgentToolContext` 來，不從 AI 的輸入來（ARC-009 的原則）。`AgentToolContext` 加 `memberId`、`createdReminderBatchId`。
- 沒綁定的人：工具不給（同 `propose_memory`），AI 回一句請他綁定。
- 「今天」以台灣時間算，AI 的 `dueDate` 用 `YYYY-MM-DD`，沒寫年就取最近的未來日期。

### 4.3 預設提醒時間

| 說法 | rule | 什麼時候發 |
|---|---|---|
| 「12/9 前要…」（只有期限） | `before_due` | 12/8 09:00、12/9 09:00 |
| 「提醒我 12/6 之前…」 | `before_due` | 12/5 09:00、12/6 09:00 |
| 「每天提醒…（到 12/10）」 | `daily`，`endsOn` = 12/10 | 明天起每天 09:00；沒說結束日時，結束日 = 期限，都沒有就 14 天，卡片標「請確認結束日」 |
| 「每週三提醒…」 | `weekly` | 每週三 09:00，沒有結束日，幹部頁可以停 |
| 「12/5 下午 3 點提醒」 | `once`，`at: 15:00` | 12/5 15:00 |
| 期限已經過了 | — | 不建立，卡片標「日期已過」 |

建立當下已經過了今天 09:00 的第一次提醒，就從下一個時段開始，不立刻發。

## 5. LINE 訊息格式

### 5.1 加入後的回覆（reply，不算額度）

- 一則 `text`（一兩句，例如「加好了，3 件，12/8 早上開始提醒。」）+ 一則 `flex`。
- Flex：一個 bubble。標題「已加入 3 個提醒」，內容每列：事項（粗體）、負責人、下次提醒（例如「12/8 週二 9:00」），`needsReview` 有東西時加一行橘色「請確認：…」。每列右邊一個「刪除」文字按鈕（postback）。
- 底部按鈕「查看全部提醒」：`https://liff.line.me/<LIFF_ID>/reminders/<chatId>`。
- 最多 10 列，超過就寫「還有 N 件」。`altText` 是「已加入 N 個提醒：事項一、事項二…」，在通知列和電腦版看得到。
- 卡片 JSON 由伺服器產生（`src/server/reminders/flex.ts`），不讓 AI 寫 JSON。`answerGroupMention` 在 AI 回覆後檢查 `createdReminderBatchId`，有就把文字縮成一兩句，再接卡片。`messaging.ts` 的訊息型別要放寬成 `text | textV2 | flex`。

### 5.2 時間到的提醒（push，算額度）

- 一次推播兩則訊息（一次請求，對每位成員算一則）：
  1. `textV2`：`{u1} {u2} 今天要提醒的事 👇`，`substitution` 用 `mention`（有 `lineUserId` 的負責人）。沒有 userId 的負責人寫名字。
  2. `flex`：今天這個群組要提醒的每一件，每列有「完成」按鈕，底部「查看全部提醒」。
- 一個群組一個時段只發一次（`ReminderDelivery @@unique([chatId, slotKey])`）。

### 5.3 不依賴 LIFF 的群組資訊

LIFF 不提供可靠的群組 id，所以群組放在網址裡（`/reminders/<LineChat.id>`），存取由伺服器檢查（§7）。

## 6. 發送排程（`src/app/api/cron/reminders/route.ts`）

- `vercel.json` 加 `{ "path": "/api/cron/reminders", "schedule": "*/10 * * * *" }`。團隊是 Pro 方案，可以每 10 分鐘。沿用 `CRON_SECRET` 檢查。
- 每次執行：
  1. 找 `status in [scheduled, reminding]` 且 `nextRemindAt <= now` 的提醒，依 `chatId` 分組，`slotKey` = 那個時段（取整到 10 分鐘）。
  2. 先寫 `ReminderDelivery`（unique 擋重複）；寫不進去就跳過，代表別的執行已經在發。
  3. 檢查：台灣時間 22:00–08:00 不發，延到 08:00 後的下一個時段（但 09:00 是預設，所以通常不會碰到）；群組 `leftAt`、`aiChatEnabled` 關、`remindersEnabled` 關 → `skipped`；本月預估用量 + 群組人數 > 上限 → `skipped: quota`。
  4. `pushMessage`。成功後每件：`remindCount + 1`、`lastRemindedAt`，算下一次；沒有下一次就 `sent`，有就 `reminding`。失敗寫 `failed`，下一輪不重試同一個 slot，網站顯示「未發送」。
- 本月用量：加總本月 `ReminderDelivery(sent).recipients`；另外每天一次讀 LINE 的 `GET /v2/bot/message/quota/consumption`，存成數字給幹部頁比對（其他推播也算在裡面）。上限用環境變數 `REMINDER_MONTHLY_PUSH_CAP`，目前 160（輕用量方案 200 則的八成，PRD-008 Q1）。LINE 回 429（額度用完）時，這個月剩下的時段都標 `skipped: quota`，不再重試。

## 7. 網站與存取

| 路由 | 誰 | 內容 |
|---|---|---|
| `/reminders/[chatId]` | 這個群組的成員、領導團隊 | 這個群組的提醒，頁籤：待提醒、已提醒、完成、已刪除；完成、刪除、復原；切換到我所在的其他群組 |
| `/me/reminders` | 綁定的會員 | 負責人是我的提醒，跨群組 |
| `/console/reminders` | `getLeaderAccess()` | 全部群組；篩選群組、狀態、負責人；修改、新增；本月推播用量；每個群組的提醒開關 |

- 群組成員檢查（`src/server/reminders/access.ts`）：
  1. 有 `getLeaderAccess()` → 可以看全部。
  2. 否則要有 LINE 登入（`getLineIdentity()`），呼叫 LINE `GET /group/{groupId}/member/{userId}`：200 就是群組成員。結果快取 10 分鐘（記憶體加 `unstable_cache` 或一張小表，實作時決定）。
  3. 「我所在的其他群組」：對 `kind: group`、沒有 `leftAt` 的群組逐一檢查（群組數少，現在 5 個）。
- Server Actions 每一個都重新做上面的檢查，不信任表單裡的 member id 或 chat id 的權限。
- DTO：群組頁只給 `task、note、assignees[].name、dueAt、nextRemindAt、status、remindCount、createdByName、closedByName`；不給 `lineUserId`、`sourceMessageId`。

## 8. 隱私

- 提醒內容是群組裡本來就看得到的話；只在 §7 的頁面出現，不進公開頁、`/e/*`、`/today`。
- `OperationLog`：`reminder_created`（數量、batchId）、`reminder_closed`（id、action）、`reminder_restored`、`reminders_sent`（群組 id、件數、人數）。不記事項內容和 LINE userId。
- 刪除自己群組訊息（PRD-005 R2.6）時，提醒不跟著刪；但 `sourceMessageId` 會指到已刪除的訊息，頁面不顯示原文。

## 9. 會動到的檔案

- `prisma/schema.prisma`：`Reminder`、`ReminderDelivery`、`LineChat.remindersEnabled`。
- `src/server/line/events.ts`、`src/server/line/messaging.ts`（訊息型別、`textV2`、`flex`）。
- `src/server/a-qi/line-chat.ts`（傳 mentions、接卡片、縮短文字）、`src/server/agent/prompts.ts`（不再說做不到）。
- 新增：`src/server/reminders/{schedule,flex,service,access}.ts`、`src/server/a-qi/reminder-tools.ts`、`src/app/api/cron/reminders/route.ts`。
- 頁面：`src/app/(member)/reminders/[chatId]/page.tsx`、`src/app/(member)/me/reminders/page.tsx`、`src/app/(console)/console/reminders/page.tsx`，console 選單加「提醒」。
- `scripts/`：正式站建兩個集合索引的腳本（照 `import-member-profiles.mjs` 的做法）。

## 10. 測試

repo 沒有測試框架。`schedule.ts`（算 `nextRemindAt`）是純函式，邏輯最容易錯（時區、月底、已過時段），建議為它加一個最小的 `node --test` 腳本，並在 PLN-011 寫明原因。
