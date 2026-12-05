# ARC-013：長冠軍產業鏈知識（儀表板搬進網站）

Status: Implemented（2026-12-05）
Related: ARC-009 §7.1、ARC-010、ACC-014

## 1. 來源

「長冠軍產業鏈儀表板」是用其他商會的模板做出來的單一 HTML（claude.ai artifact）。裡面有：

- `DATA` 物件：四大組、16 條子鏈（2026-07-14 版產業服務鍊）、子鏈狀態、串連劇本、缺口邀新、38 位會員的事業名片、夥伴之間的連結（引薦、客戶重疊、人脈圈）、合作案例、建議配對、群集、樞紐、大客戶來源，以及會員照片（data URI）。
- 「訪談紀錄」「成長協調待辦」存在儀表板自己的資料庫，不在 HTML 裡，不匯入。

## 2. 資料

- `ChainSnapshot`：每次匯入一列，最新一列 `isCurrent`。`data` 是 `ChainData`（`src/lib/chains/data.ts`），`photoAssets` 是 `{ 姓名: assetId }`，`unmatched` 是名冊對不到的姓名。
- 照片存 R2，`Asset.purpose = member_photo`、`private`。頁面用 `/api/member-photos/[assetId]`，登入的會員或幹部才會轉到短效連結。
- 匯入：`/console/network/import` 上傳 HTML（`getProfileAccess()`）。伺服器只把 `DATA = {...}` 當 JSON 文字解析，不執行檔案裡的程式（`extractDashboardData`）。Server Action 上限調到 4 MB（`next.config.ts`）。
- 新增的 collection 不需要索引，不用先 `prisma db push`。
- 夥伴資料和照片不進程式碼庫。`src/lib/industry-chains.ts` 只放子鏈結構（和以前一樣），已換成 2026-07-14 版。

## 3. 兩層（Owner 決定，2026-12-05）

| 層 | 內容 | 誰看得到 |
| --- | --- | --- |
| 事業 | 分組、子鏈、鏈長、共同客戶、缺口、串連劇本、缺口邀新、事業名片（行業、公司、介紹、理想客戶、想認識的行業） | 所有會員：`/me/chains`；幹部：`/console/network` |
| 關係 | 引薦、客戶重疊、人脈圈、合作案例、建議配對、群集、樞紐、大客戶來源、上下游與建議先約 | 在任領導團隊（`getProfileAccess()`）：`/console/network` 的「關係與案例」和會員頁 |

- 會員頁的元件只收 `ChainBusinessView`（`businessView()`），畫不出關係。

## 4. 和網站、阿麒的接法

- 一對一配對的「同一條產業服務鍊」改讀最新匯入版（`chainMembership()`），沒有匯入時用 `DEFAULT_INDUSTRY_CHAINS`（7/14 版）。
- 阿麒（`src/server/a-qi/chain-knowledge-tools.ts`）：
  - `get_industry_chains`、`get_business_card`：事業層，群組、私訊、工作室、我的 AI 都有。
  - `get_chain_relationships`：關係層，只在工作室，要 `context.profileAccess`；用到它的回覆和知識檔一樣，對沒權限的人遮蔽（`PROFILE_TOOL_NAMES`）。
  - 群組和私訊的人物規則（`GROUP_PEOPLE_RULE`、`DIRECT_PEOPLE_RULE`）：可以說事業名片上的資訊，不說誰跟誰引薦、合作、導師、一對一。
- 網站頁面連結（`get_site_links`）多了「產業鏈與夥伴名片」（會員）和「人脈與產業鏈」（幹部）。會員選單多一個「產業鏈」。

## 5. 還沒做

- 儀表板的力導向「關係網」圖和「連結矩陣」表格，目前用每位會員的關係清單和總覽代替。
- 在網站上直接編輯產業鏈（現在要改儀表板再匯入）。
