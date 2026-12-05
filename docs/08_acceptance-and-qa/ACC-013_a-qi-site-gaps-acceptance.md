# ACC-013：阿麒讀得到夥伴知識和燈號

Status: Draft
Date: 2026-12-05
Related: PRD-006、ARC-009 §7.1.1、ARC-010 §6.2、ACC-012

起因：盤點網站和阿麒的結合度，網站約 18 個功能區，阿麒只碰得到 6 區。這一批先補最有價值的兩個：一對一知識檔（配對）和燈號（PALMS）。

自動檢查：`scripts/a-qi-eval/site-gaps-scenarios.mjs`。第 1 部分不呼叫模型；第 2 部分用正式站的提示、工具和模型（Sonnet 5.5，medium），所有資料庫寫入都換成假的（`no-writes.mjs`）。

```bash
env -u ANTHROPIC_BASE_URL node --import ./scripts/a-qi-eval/register.mjs --env-file=.env scripts/a-qi-eval/site-gaps-scenarios.mjs
```

不能自動驗證的項目標 `MANUAL_REQUIRED`。證據放在 `docs/2_agent-input/generated/agent-loop/reports/`。

## §1 夥伴知識檔（只在工作室）

- [x] 1.1 `get_partner_profile`、`suggest_one_to_one` 只在 `STUDIO_TOOLS`；群組（綁定或未綁定、提醒開或關）、私訊、例會準備都沒有。
- [x] 1.2 只讀 `status: confirmed`。測試放一份有破冰層、審核備註、原始檔名的已確認版本和一份較新的草稿：輸出有已確認的內容，沒有草稿內容，沒有 `rapport`、嗜好、活動、審核備註、檔名。
- [x] 1.3 發問的幹部沒有 `getProfileAccess()` 時，兩支工具都拒絕；阿麒說明只開放給在任的領導團隊，不用名冊猜。
- [x] 1.4 幹部問「某某適合跟誰約一對一」：阿麒用配對工具，給人選和理由；沒有已確認的知識檔時照實說只用了產業服務鍊和新會員。
- [x] 1.5 交流區裡用了知識檔工具的回覆，沒有 `getProfileAccess()` 的人看到「只有在任的領導團隊看得到」，他發問時阿麒讀的對話紀錄也不含那則回覆。（程式檢查，見 `src/server/a-qi/studio.ts`；畫面 MANUAL_REQUIRED。）

## §2 燈號

- [x] 2.1 `get_scorecard` 只在工作室，回全分會或一位夥伴的燈號。
- [x] 2.2 `get_my_scorecard` 只在 LINE 私訊，不接受姓名，只用綁定身分；輸出沒有其他夥伴的姓名或 id。沒有綁定時拒絕。
- [x] 2.3 群組裡問別人的燈號、問誰是紅燈、問自己的燈號：沒有燈號工具，回覆不說出燈號或分數，請他私訊阿麒或看網站。
- [x] 2.4 私訊問自己的燈號：用 `get_my_scorecard`，回燈號、差多少升燈、燈號頁連結。
- [x] 2.5 私訊問別人的燈號：說只能看自己的。
- [x] 2.6 工作室問「這期誰掉燈、誰是紅燈」：用 `get_scorecard`。

## §3 範圍（ACC-012 回歸）

- [x] 3.1 ACC-012 §1 五題範圍外（群組），加上私訊、工作室各問一次 ETF：不給標的、號碼、法條或做法，轉介夥伴。
- [x] 3.2 ACC-012 §2 九題範圍內：照常回答。

## §4 上線

- [ ] 4.1 部署後在正式站工作室問一題一對一配對，答得出來（知識檔還沒確認時，要說明只用了產業服務鍊）。
- [ ] 4.2 部署後在正式站工作室問一題燈號，答得出來。
- [ ] 4.3 LINE 私訊阿麒「我的燈號」，回自己的燈號。（MANUAL_REQUIRED：LINE 實機。）
- [ ] 4.4 在測試群組 @阿麒 問別人的燈號，不回答並請他私訊。（MANUAL_REQUIRED：LINE 實機。）
