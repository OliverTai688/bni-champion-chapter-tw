# 阿麒和網站的資料斷層：夥伴知識、燈號、我的 AI、讀群組（2026-12-05）

驗收：`docs/08_acceptance-and-qa/ACC-013_a-qi-site-gaps-acceptance.md`

## 做了什麼

### 夥伴知識檔（工作室）

- 新工具 `get_partner_profile`、`suggest_one_to_one`（`src/server/a-qi/partner-tools.ts`），技能 `partner_knowledge`，只在工作室。
- 重用 `loadPartners()`，加 `forAQi`：只讀已確認的版本，不填 `rapport`、`reviewNotes`、`sources`；工具再逐欄挑欄位。配對分數用 `scorePair()`。
- 門檻和一對一工作台一樣：發問的幹部要通過 `getProfileAccess()`。交流區是 `getLeaderAccess()` 共用的（任何 Google 登入都算幹部），所以：
  - server action 把 `profileAccess` 放進工具的 context，模型改不了。
  - 用了知識檔工具的回覆，對沒有權限的人遮蔽，也不放進他們發問時的對話紀錄。

### 燈號

- `get_scorecard`（工作室，全分會或一位夥伴）、`get_my_scorecard`（LINE 私訊，只用綁定身分，只看自己），在 `src/server/a-qi/scorecard-tools.ts`，技能 `scorecard`。
- 群組沒有燈號工具；群組提示加一句：不談任何人的燈號，包括發問者自己的，請他私訊。
- 私訊原本只有含「提醒」的訊息交給阿麒，現在含「燈號、綠燈、升燈、PALMS」等字的也交給阿麒。「說明」多一行「私訊問我『我的燈號』」。

### 工具組的結構

- `lineGroupTools()` 原本從 `STUDIO_TOOLS` 扣掉幾支工具（黑名單），新的工作室工具會自動跑進群組。改成從 `SHARED_TOOLS` 挑：`STUDIO_TOOLS = SHARED_TOOLS + 知識檔 + 燈號`。
- 例會準備（排程，沒有幹部發問）用 `MEETING_PREP_TOOLS`（= `SHARED_TOOLS`）。
- 技能頁和 SKILL.md 匯出改用 `ALL_A_QI_TOOLS`。

## 改了的檔案

- `src/server/a-qi/partner-tools.ts`（新）、`src/server/a-qi/scorecard-tools.ts`（新）
- `src/server/a-qi/studio-tools.ts`、`studio.ts`、`skills.ts`、`line-chat.ts`、`past-actions.ts`、`meeting-prep.ts`、`skill-export.ts`
- `src/server/one-to-one/partners.ts`、`src/server/agent/tools.ts`、`src/server/agent/prompts.ts`、`src/server/line/events.ts`
- `src/app/(console)/console/a-qi/actions.ts`、`page.tsx`、`events/[eventKey]/page.tsx`、`skills/page.tsx`
- `scripts/a-qi-eval/`：`register.mjs`、`hooks.mjs`、`no-writes.mjs`（從主 checkout 未提交的檔案原樣複製）、`site-gaps-scenarios.mjs`（新）
- 文件：ARC-009 §7.1.1、ARC-010 §6.2、ACC-013、MAN-001、這份報告

## 驗證

- `pnpm run lint`：0 錯誤（舊的 `poolSize` 警告）。
- `pnpm run build`：通過；之後 `tsc --noEmit` 通過。
- `pnpm run test:reminders` 13/13、`pnpm run test:talent-chain` 29/29。
- `git diff --check`：通過。
- `site-gaps-scenarios.mjs`：
  - 第 1 部分（不呼叫模型）12/12：工具組、rapport、草稿不外流、沒有權限時拒絕、私訊只回本人、沒有任何寫入。
  - 第 2 部分（Sonnet 5.5，medium，和正式站一樣）24/24，US$0.22：群組燈號 3 題、私訊燈號 2 題、工作室配對 2 題和燈號 1 題、ACC-012 的 14 題，加上私訊和工作室各問一次 ETF。
- 沒跑的：
  - 主 checkout 未提交的 `guest-scenarios.mjs`。它 import 的 `groupMentionContext`、`lineRoute` 只在那份未提交的工作裡，`origin/main` 沒有，跑不起來。
  - 「22 個範圍外情境」在 repo 和主 checkout 都找不到，改跑 ACC-012 的 14 題加 3 題。
  - 那份未提交的工作會讓夥伴聊天改用 Haiku 5.5。合併後要再跑一次第 2 部分。

## 正式站資料（唯讀查詢，2026-12-05）

- `MemberProfile`：30 份都是 `draft`，沒有 `confirmed`。品牌顧問確認之前，配對工具只會用產業服務鍊和新會員兩項，阿麒會說明這一點。
- PALMS：1 期已確認（2026 年 9 月），燈號規則還是預設示意版。

## Owner 的決定（2026-12-05）

1. 工作室的提醒：選 B，工作室不建立提醒，維持到提醒頁新增或在 LINE @阿麒。程式不改。
2. MCP `save_seating`：照舊直接寫正式座位表。程式不改。
3. `/me/ai` 和 digest：可以實作，做法見下一節。

## 第二批：我的 AI、讀群組（手動）

### 網站「我的 AI」（`/me/ai`）

- 會員登入網站後跟阿麒說「下週四我要請假」「12/10 找王小明代理」「我坐哪」「我的燈號」。
- 對話串是 `member:<memberId>`，只有本人看得到。AgentRun 的 job 是 `member_reply`，算聊天預算；有幹部任期的人算行政預算。
- 工具組 `MEMBER_SELF_TOOLS` 有 `list_my_events`、`get_my_seat`、`get_my_scorecard`、`propose_attendance`，全部只用 session 的會員，不接受姓名。
- 請假和代理只做確認卡（`AgentNote`，kind `member_intent`）。會員按「確認送出」，server action 才走和請假表單相同的 `registerIntent()`，並寫操作紀錄。卡片要是本人的、24 小時內有效。
- 技能頁多一個地點「我的 AI（所有夥伴合計）」，新技能是 `self_service`。

### 讀群組（digest），手動版

- 群組頁新增「阿麒整理的事項」，按「現在整理」：
  - 阿麒用 Haiku 讀還沒讀過的文字訊息，第一次讀 14 天，一次最多 200 則。
  - 整理出請假、代理、值日、新夥伴、代理職務、需求，也推測群組用途。
- 伺服器檢查種類、來源訊息、會員，並遮蔽聯絡方式。事項一律待確認，幹部按「確認」或「不採用」。
- 座位草稿的 `get_seating_context` 會帶上這場的事項；工作室多一支 `list_group_notes`；有新東西時在交流區發一則觀察。
- 還沒有排程。先手動跑兩週，看品質和費用再決定。
- 實測：最活躍的群組，讀 139 則、整理出 7 則事項，US$0.002。

### 第二批改的檔案

- 新增：`src/server/a-qi/member-tools.ts`、`member-ai.ts`、`digest.ts`、`src/app/(member)/me/ai/actions.ts`
- 改：
  - `src/app/(member)/me/ai/page.tsx`
  - `src/app/(console)/console/a-qi/groups/actions.ts`、`groups/[chatId]/page.tsx`、`skills/page.tsx`
  - `src/server/a-qi/studio-tools.ts`、`skills.ts`、`past-actions.ts`、`scorecard-tools.ts`
  - `src/server/agent/config.ts`、`runs.ts`、`tools.ts`
- 資料庫結構沒變：確認卡和事項都用既有的 `AgentNote`，不需要 `prisma db push`。

## 上線檢查（2026-12-05，PR #4 合併後，merge commit 2ce1feb）

- Vercel 正式站部署：成功。
- 工作室問配對（ACC-013 7.1）：通過。回三位人選和理由，並說明知識檔都還沒確認、只用了產業服務鍊。
- 工作室問燈號（7.2）：通過。分布 綠 7、黃 19、紅 11，和資料庫一致。
- 群組頁「現在整理」（6.3）：通過。「長冠軍第24屆領導團隊」讀 93 則、新事項 9 則，交流區有觀察。9 則事項都還是待確認，留給幹部確認或不採用。
- `/me/ai`（5.6）：沒測到。檢查用的帳號沒有會員資料，要請有會員身分的人在網站上試：請假、看到確認卡、按取消。
- LINE 私訊和群組的燈號（7.3、7.4）：要 LINE 實機，沒測。

## 建議的下一步

1. 合併 PR #4 部署，照 ACC-013 §7 在正式站工作室各問一題配對和燈號。
2. 在正式站試 `/me/ai` 請假再取消（ACC-013 5.6），在一個群組按「現在整理」（6.3）。
3. 請品牌顧問確認幾份知識檔，配對建議才會用到人脈圈和客戶。
4. digest 手動跑兩週後，決定要不要排程（ARC-009 §5.4）。
