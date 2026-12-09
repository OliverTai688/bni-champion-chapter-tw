# 阿麒 代理人查詢（過去、今天、接下來）— 2026-12-09

## Request

阿麒應該隨時能回答代理人的資訊，包含過去、現在與未來的代理人。

## Before

阿麒只在 `get_seating_context`（座位安排技能，一次一場）看得到代理。沒有工具能回答「下週誰請代理」「某某上次是誰代理」「某某請過幾次代理」，私訊也完全查不到。

## Data finding

- 2026-09 起的場次：代理登記在 `Participation`（status = substitute，含代理人姓名、簽到）。
- 2026-06 到 2026-10 初的場次：沒有登記，只有座位表上標「代理」的座位。舊座位表寫的是請代理的會員，新座位表有時寫代理人。
- 有一筆登記的代理人姓名是佔位字「代理人」。

## Change

- `src/server/tbx/proxies.ts`: `listProxyRecords({ since, until })` 合併登記和每場最新座位表的代理座位；座位表上的名字在會員名冊裡就當成會員，否則當成代理人；佔位字「代理人」視為不知道名字。不帶備註（請假原因）。
- `src/server/a-qi/proxy-tools.ts`: 新工具 `list_proxies`（since、until、name）。預設過去 8 週到接下來 60 天；給 name 時往前一年，name 可用名字或別名（睿紳 → 程睿紳）。回傳每場 past/today/upcoming、已開場次的每人次數、資料來源說明。
- `src/server/a-qi/studio-tools.ts`: 加進 `STUDIO_TOOLS`（工作室、所有 AI 群組）和 `lineDirectTools`（已綁定會員的私訊）。
- `src/server/a-qi/skills.ts`: 放進「例會資訊」技能（固定開啟，群組不能關）；舊紀錄關鍵字加「代理」。
- `src/server/agent/prompts.ts`, `src/server/a-qi/line-chat.ts`: 問代理一律用工具查，私訊也能問。
- `src/server/line/events.ts`: 「說明」多一行代理人查詢。

## Validation

- `pnpm run lint`: 0 errors（1 個既有 warning：lottery-stage.tsx）。
- `pnpm run build`: passed.
- `git diff --check`: clean for the changed files.
- Read-only run of `list_proxies` against the database (no writes):
  - 預設範圍：2026-10-15 到 2026-12-10 每場的代理，12-10 標 upcoming。
  - 2026-06-01..07-31：10 場，全部來自座位表，代理人姓名未知。
  - name = 名字（不含姓）：對到會員全名，回傳 2026-09-24 的座位表紀錄。

## Not verified

- 沒有實際在 LINE 群組或私訊 @阿麒 問一次（會花模型額度）。部署後建議在群組問「明天誰請代理」確認。

## Next

- 舊場次（2026-06 到 10 月初）的代理人姓名只在 layout 檔的註解裡，沒有進資料庫；需要的話另外補登。
