# 阿麒和網站的資料斷層：夥伴知識、燈號（2026-12-05）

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

## 要 Owner 決定的事

1. 工作室的提醒（這批沒做）
   - 現在的提醒建立就生效（PRD-008 Q5），沒有確認步驟。
   - 提醒一定掛在某個 LINE 聊天室（`Reminder.chatId` 必填），工作室沒有。
   - 選項：
     - A. 工作室建立的提醒先存成「待確認」，幹部在提醒頁或回覆上按確認才開始排程。要加狀態，並指定掛在哪個群組或負責人的私訊。
     - B. 工作室不建立提醒，只改提示，請幹部在 LINE @阿麒 或到提醒頁新增（現狀）。
2. MCP `save_seating` 直接寫正式座位表，沒有走「草稿 → 採用」。要不要改成存成 `AgentDraft`，由幹部採用？
3. `/me/ai` 會員自助入口：提案如下，先不實作。
4. digest（讀群組）排程：提案如下，先不實作。

### 提案：`/me/ai` 會員自助入口

- 會做的事：請假、找代理、查自己的座位、查自己的燈號，一句話說完，送出前讓會員確認。
- 資料範圍：只用 `requireMember()` 的會員本人。工具組是新的 `member_self`：`get_my_scorecard`、查自己的座位、建立請假或代理的草稿。請假和代理一律先顯示確認卡，會員按下才寫入。
- 費用：每則約 US$0.01–0.03（Sonnet）或 US$0.001–0.003（Haiku）。計入 `chat` 預算池，受 US$35 的聊天上限限制。
- 替代做法：LINE 私訊已經能查燈號和提醒。`/me/ai` 可以先做成「打開 LINE 私訊阿麒」的按鈕，不花模型費用。

### 提案：digest（讀群組）排程

- ARC-009 §5.1 設計好但沒有排程（`vercel.json` 只有 meeting-prep 和 reminders）。現在接龍和座位交代是 webhook 收到時直接解析，不需要 digest。
- 每小時跑一次、每次讀最多 200 則，用 Haiku 5.5 一個月大約 US$3–8，視群組訊息量而定。上線前要確認 Vercel 方案的 cron 次數。
- 建議：先做「幹部按『現在整理』」的手動版本，跑兩週看事項品質和費用，再決定要不要排程。

## 建議的下一步

1. 合併、部署，照 ACC-013 §4 在正式站工作室各問一題配對和燈號。
2. 請品牌顧問在一對一工作台確認幾份知識檔，配對建議才會用到人脈圈和客戶。
3. Owner 回覆上面四件事。
