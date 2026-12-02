# take-seat Agent Loop Stop Report

Date: 2026-12-02
Batch / slice: 群組 @阿麒 AI 對話（擁有者 2026-12-02 要求，PRD-005「不做的事」的例外）
Branch: `feat/a-qi-studio`（based on `main` adc308a）
Status: Implemented locally，未部署

## 1. User-Visible Result

- 群組頁 `/console/a-qi/groups/[chatId]` 多了「@阿麒 AI 對話」開關（預設關閉）。開關寫 `line_ai_chat_enabled` / `line_ai_chat_disabled` 操作紀錄。
- 開啟的群組裡，有人 @阿麒 時，阿麒用交流區同一套能力回覆：查例會、出席、會員產業；做座位表草稿（回覆後面自動附上草稿連結）；給已公開活動的座位表、投票、抽獎連結（新工具 `get_event_links`）。
- 沒開啟的群組：@阿麒 照舊只回固定的一句話。

## 2. 決定和限制

- 開關由幹部在網站上設定，所以「哪個群組可以用 AI」由幹部決定，而不是看發問的人。原因：目前綁定 LINE 的會員都沒有 `LEADERSHIP_ROLES` 的任期，用「只有幹部」判斷會讓所有人都不能用。
- 回覆群組裡所有人都看得到。系統提示要求不寫請假原因、電話、email、私人備註。
- 在群組裡阿麒看不到其他群組的訊息（不給 `list_groups`、`search_group_messages`）。
- 只有綁定會員的發言可以讓阿麒記住偏好（`propose_memory`）。
- 草稿一樣只存在 `AgentDraft`，要幹部在網站上採用。
- 對話存成 `AgentPost`，thread 是 `line:<chatId>`，發言者 `authorRole: member`，阿麒會記得這個群組前 20 則對話。
- webhook 在請求裡直接跑阿麒（`maxDuration = 300`）。50 秒內做完就用 reply（免費）；超過 50 秒或 reply 失敗就改用 push（用掉每月額度，群組每人算一則）。排座位草稿通常要一分鐘以上，所以多半是 push。
- `firstDelivery` 確保 LINE 重送的事件不會被回覆兩次。

## 3. Changed Files

- `prisma/schema.prisma`：`LineChat.aiChatEnabled Boolean?`。
- `src/server/a-qi/line-chat.ts`（新）：`answerGroupMention`。
- `src/server/line/events.ts`：開啟的群組被 @ 時交給 `answerGroupMention`。
- `src/app/api/line/webhook/route.ts`：`maxDuration` 60 → 300。
- `src/server/a-qi/studio-tools.ts`：`get_event_links`、`lineGroupTools()`。
- `src/server/a-qi/studio.ts`：`toTurns` 支援群組成員發言，`MAX_POST_LENGTH` 2000 → 4000。
- `src/server/agent/tools.ts`：工具 context 加 `origin`。
- `src/app/(console)/console/a-qi/groups/actions.ts`、`groups/[chatId]/page.tsx`：開關。
- `docs/01_product-requirements/PRD-005_*.md`：「不做的事」加上這個例外。

## 4. Validation

- `pnpm exec tsc --noEmit`、`pnpm run lint`（0 errors）、`pnpm run build`、`git diff --check`。
- 本機（假模型、測試用的 LINE secret 和 token）：簽章正確的 join 事件 → 群組出現；群組頁按「開啟」→ 顯示已開啟；@阿麒 訊息 → 存了群組成員發文和阿麒回覆、`line_reply` 工作紀錄 ok，先試 reply 再試 push（本機假 token 都是 401，符合預期）。測試資料已刪除。
- 真的 LINE 群組和真的 Claude：上線後和擁有者一起測。

## 5. 上線前要做的事

- 不需要新索引（只加欄位）。
- 擁有者在 LINE 官方帳號後台把「加入群組或多人聊天室」設為接受邀請，再把阿麒加進群組。
- 部署後在群組頁對那個群組按「開啟」。
