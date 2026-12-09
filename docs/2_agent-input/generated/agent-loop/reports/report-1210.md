# 12/10 座位表報告

日期：2026-12-09（週三晚上，擁有者要求立刻跑一次；之後由週三自動排座位接手）
做法：weekly-seating skill，四項資料由 `watch-inputs.mjs` 從群組和網站收（第一次用）

## 1. 結果

- 公開座位頁：https://bni-champion-chapter-tw.yzedtech.com/e/2026-12-10-95c671
- 投票頁：/e/2026-12-10/vote（長冠軍之星：公開、不用投票碼、開放中、關閉後才看結果，40 位候選人）
- 抽獎頁：/e/2026-12-10/lottery（禮物 34 份，從 12/03 複製，沒有加註的禮物）
- 後台：/console/events/2026-12-10，禮物：/console/events/2026-12-10/gifts
- `check-layout.mjs`：10 列 × 4，40/40 位會員都排到、0 錯誤、0 警告。
- 主持團同 12/03；值日生 林子晏、音控 韓政諺、攝影 林道元（二排 7，中間走道）。
- 來賓 3 位：賓1 陳躍中（執事 陳志誠）、賓2 陳福生（執事 邱柏瀚）、賓3 譚百合（執事 黎士銓）。艾麗蓉改約下一次，不排。
- 代理（網站登記）：黃佳琪（鴨鴨）、黃杰（李瑋豪），排在最後一列中間。
- 新夥伴（小樹 12/03 交代）：李茜芸 在黎士銓旁邊，陳建業 在邱柏瀚旁邊。
- 英雄榜：林家均 → 戴宇星 → 邱孟婷 → 古又帆 → 程睿紳 → 王建豐 → 陳泓睿。

## 2. 正式站寫入

1. `promote-member.mjs`：陳建業 改為會員（產業 醫美整形），加 12/10 出席。
2. `seed-current-layout.mjs --write`：12/10 座位表 version 1（沒有取代舊的）。
3. `add-guests.mjs --write`：3 位來賓（來自阿麒接龍簿）。
4. `grid-to-floor-plan.mjs --write --replace`：值日、音控、攝影寫進出席，0 未對到。
5. `copy-gifts.mjs --from=2026-12-03 --write`：34 份禮物。
6. `publish-event.mjs --write`：公開，slug `2026-12-10-95c671`。
7. `open-star-poll.mjs --write`：長冠軍之星。
8. `watch-inputs.mjs --mark-built`：記下這版的輸入，週三排程不會重排。

驗證：四個頁面都回 200；活動頁有三位來賓、值日／音控／攝影、兩位代理人、兩位新夥伴的名字。`eslint`、`tsc --noEmit`、`git diff --check` 通過。

## 3. 修正

- 12/03 沒有 layout 檔（正式站 12/03 座位表是網站上存的版本），會員順序以正式站 12/03 座位表為準。
- 本機檔案：`src/lib/layout-1210.ts`（新）、`src/lib/seating-week.ts`、`scripts/seed-current-layout.mjs` 指到 12/10。都還沒 commit。

## 4. 待確認

- 12/03 的長冠軍之星投票還是「開放中」，沒有關。
- 陳建業 入會是依小樹 12/03 在領導團隊群組的訊息，網站上還沒有他的入會日期或導師資料。
- 抽獎的得主由長冠軍之星第一名決定，要等投票關閉後才會有。

## 12/10 早上修正（擁有者交代）

- 林家均移到一排1（一排靠前，靠門口那排）。戴宇星 12/09 私訊阿麒交代過，但當時私訊不能記座位交代，阿麒沒有記。正式站座位表 v2（seed），floor plan 重寫，check-layout 0 錯誤 0 警告。戴宇星移到四排6。
- 長期座位規則新增「林家均：每週排在一排（欄 0，靠門口那排）靠前的位置」（AgentMemory scope seating）。
- 會員資料：陳建業導師＝邱柏瀚、入會日期 12/09；李茜芸導師＝林道元（小樹 12/03 說主導師林道元、副導師黎士銓）、入會日期 12/02。入會日期取改成會員那天（擁有者決定）。都有 OperationLog。
- 新規則：入會一個月內的新會員一定跟導師坐在一起（seating-playbook §6）。check-layout 會檢查（導師，或長期規則裡跟他配對的人），watch-inputs 會列出 `newMembers` 和 `standingRules`，沒填導師就問戴宇星。
- 私訊阿麒也能記座位交代和長期規則（`record_seating_note` 加進 `lineDirectTools`，技能頁「座位安排」多了 LINE 私訊）。要部署後才生效。
- 驗證：`scripts/test-talent-chain.mjs` 34 過；a-qi eval 68 項 67 過，失敗的 `me-leave` 是「下週四」在週三問時日期判斷不同，跟這次改動無關；lint 0 錯誤（1 個原有警告）；build 成功；`git diff --check` 乾淨。
