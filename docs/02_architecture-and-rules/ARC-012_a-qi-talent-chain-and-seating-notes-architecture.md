# ARC-012：阿麒接龍簿與座位交代架構

Date: 2026-12-03
Status: Draft
Related: PRD-009、ARC-009（AgentNote、群組訊息是不信任資料）、ARC-011（提醒、Flex、推播額度）、PLN-012

## 1. 資料流

```txt
LINE webhook（有記錄的群組，文字訊息）
  ├─ archive.ts 照舊存 LineMessage
  ├─ looksLikeTalentChain(text)？── 否 → 結束（不花 AI）
  │        └─ 是 → parseTalentChains → upsertChainEntries（AgentNote kind=guest）→ 不回話
  └─ @阿麒 → answerGroupMention → AI 工具
          record_guest / update_guest / list_chain / record_seating_note
                    │
                    ▼
        AgentNote（guest、seating_note）＋ AgentMemory（scope=seating，長期規則）
                    │
       ┌────────────┼──────────────────────────────┐
       ▼            ▼                              ▼
  /chain/[date]   get_seating_context（草稿）     後台「匯入來賓」（requireLeader）
  （會員）                                         → Participation kind=guest ＋ OperationLog
```

阿麒只寫 `AgentNote`、`AgentMemory`、`AgentPost`。寫 `Participation` 只有後台按鈕一條路（ARC-009 §2 不變）。

## 2. 資料：`AgentNote`

沿用 ARC-009 §3 已設計、還沒建的 `AgentNote`，多一個 `eventKey`：例會還沒建立時，`sessionId` 是空的，靠日期對上。

```prisma
model AgentNote {
  id               String    @id @default(auto()) @map("_id") @db.ObjectId
  kind             String    // guest | seating_note（AQ-004 之後再加 leave、proxy、duty、hero_chain…）
  eventKey         String?   // 例會日期 YYYY-MM-DD，例會還沒建立也有
  sessionId        String?   @db.ObjectId // 例會建立後補上
  chatId           String?   @db.ObjectId
  memberId         String?   @db.ObjectId // 跟哪位會員有關（座位備註的對象）
  subjectKey       String?   // 去重：guest:<eventKey>:<guestKey>、seat:<eventKey>:<author>:<subject>
  summary          String
  data             Json?     // guest：ChainEntry（§3.2）；seating_note：{ text, subjects[], scope }
  confidence       String    // high | medium | low
  status           String    // pending | confirmed | dismissed | applied | moved
  authorName       String?   // 交代的人（LINE 顯示名稱或會員名）
  authorMemberId   String?   @db.ObjectId // 已綁定才有
  sourceMessageIds String[]  @db.ObjectId
  history          Json?     // [{ at, by, changes }]
  reviewedBy       String?
  reviewedAt       DateTime?
  createdAt        DateTime  @default(now())
  updatedAt        DateTime  @updatedAt

  @@index([kind, eventKey, status])
  @@index([subjectKey])
  @@index([sessionId])
}
```

- 新集合，只需要建索引，不動舊資料。
- 長期座位規則寫 `AgentMemory`（scope `seating`），`createdBy` 寫交代人的名稱，`sourcePostIds` 指向那則對話。沒綁定的人也寫（PRD-009 Q4）。
- `AgentNote.status` 對接龍：收錄時 `confirmed`（`dateSource=header`）或 `pending`（日期推測、引薦人衝突）；匯入後 `applied`；改期 `moved`，在新日期建一筆。

## 3. 接龍解析（`src/lib/a-qi/talent-chain.ts`，純函式）

### 3.1 判斷

- 標題行：含「人才接龍」或「來賓接龍」。日期從同一行取：`2026.12.10`、`2026/12/3`、`12/10`、`12月10日`。沒有年份時取離今天最近、不早於 60 天前的那一年。
- 欄位列：含「姓名」或「來賓」，而且有 3 個以上的 `/`、`／`。
- 來賓行：去掉開頭編號（`1.`、`2，`、`3、`、`4)`）後，用 `/`、`／` 切出至少 3 欄。
- `looksLikeTalentChain`：有標題行或欄位列，而且至少一行來賓行。禮品接龍（「x紅酒 1瓶」）沒有斜線，不會誤判。
- 一則訊息裡每遇到一個標題行就開始一份新的接龍。
- 注意事項後面的來賓行也算：大家常把整份複製後，把自己那一行加在最後。

### 3.2 一行來賓（`ChainEntry`）

| 欄位 | 來源 |
|---|---|
| `guestName`、`englishName` | 第一欄；`王小美Amy` 拆成中文名和英文名 |
| `industry` | 專業別欄 |
| `referrer` | 引薦人、邀約人欄（原文，會員對照在伺服器端做） |
| `relationIndex`、`joinIntent` | 關係指數、加入意願欄，1–5 的數字；不是數字就放進備註 |
| `purpose` | 尋求合作、目的欄；欄位列寫「執事」時，最後一欄 `：` 前面是目的 |
| `host` | 最後一欄 `：` 或 `:` 後面的名字 |
| `notes` | 括號裡的字，例如「已告知」「另一側安排致崴」 |

- 沒有欄位列時，預設順序是 `姓名/專業別/引薦人/關係指數/加入意願/尋求合作`。
- 比欄位多的部分接回最後一欄，不丟掉。
- 電話、email 樣式的字串在解析時移除（PRD-009 R1.7）。
- 清單後面不是來賓行的文字放 `footer`，連結放 `links`；只顯示在接龍頁，不進座位草稿。

### 3.3 合併（`mergeChainEntries`）

- 引薦人、執事對到會員用 `src/lib/a-qi/member-names.ts`：全名、別名、名字兩字（古又帆→又帆）、暱稱表（Mecco、小樹、Wade…）、去掉稱謂（志誠哥、道元主導師）、LINE 顯示名稱裡含全名（kevin陳志誠）。只有唯一一位才算，不然保留原文。
- 鍵：`guestKey` = 中文名去空白、全形轉半形、去掉英文名；沒有中文名才用英文名小寫。
- 新的鍵 → `added`；欄位不同 → `updated`（列出改了哪些欄）；完全相同 → `unchanged`。
- 引薦人從有值變成另一個值 → `conflicts`，不覆蓋。
- 新接龍裡缺的欄位（空白）不會清掉舊值；整份重貼時少了某位來賓也不刪除（大家常常只貼新的一行）。

### 3.4 下次例會

`nextMeetingDate(today)`：今天之後的第一個週四（週四當天算下週，因為當天例會在早上）。

## 4. AI 工具（加進 `lineGroupTools`）

| 工具 | 誰能用 | 作用 |
|---|---|---|
| `record_guest` | 群組裡所有人 | 一行自由文字的來賓，指定日期 |
| `update_guest` | 群組裡所有人 | 改期、取消、補欄位；回傳實際改了什麼 |
| `list_chain` | 群組裡所有人 | 回某天的接龍；設 `context.chainCard`，回覆變成卡片 |
| `record_seating_note` | 群組裡所有人 | 限某天 → `AgentNote seating_note`；長期 → `AgentMemory seating`。回傳 `bindingHint`（沒綁定時） |

- `propose_memory` 不再對沒綁定的人隱藏座位類的記憶；改由 `record_seating_note` 處理座位，其他 scope 維持只給已綁定會員。
- 系統提示加兩條：只能說工具結果裡真的做到的事；綁定要點 `/login?next=/me` 用 LINE 登入選姓名，只加好友不算。
- `get_seating_context` 加回傳：該日的接龍來賓（未匯入的標出來）、座位備註。

## 5. 頁面

- `/chain/[date]`：Server Component，`getMemberViewer()`（或現有會員檢查），DTO 只有 §3.2 的欄位加來源群組名稱，不帶 LINE userId、原文、會員 id。
- 後台：`/console/events/[eventKey]/guests` 分頁（匯入、編輯、刪除，`requireLeader()`），`/console/a-qi` 列出還沒建立例會的日期。

## 6. 成本與額度

- 解析在 webhook 裡同步做，純字串處理，不呼叫模型。
- @阿麒 的回覆用 reply token，不計入推播額度。
- TC-006 的每週推播走 ARC-011 的額度檢查。

## 7. 隱私

- 接龍頁限會員；不進不用登入的公開頁。
- `AgentNote.data` 不存電話、email；`OperationLog` 只寫數量和日期，不寫來賓姓名。
- R2.6「刪除我的群組訊息」：刪除後 `sourceMessageIds` 指不到原文，事項保留結論（PRD-005 R2.6 不變）。
