# PLN-010：阿麒例會簡報批次計畫

Date: 2026-12-02
Requirements: PRD-007
Acceptance: ACC-009

## DK-000：見習準備

Status: Implemented locally（2026-12-02，branch `feat/a-qi-studio`）

- [x] `docs/02_architecture-and-rules/weekly-deck-guide.md`：段落、每週檔案、負責角色、檔名、注意事項（來自 `bni-weekly-deck` 技能）。
- [x] 工具 `get_weekly_deck_guide`（交流區和 AI 群組都能用）。
- [x] 工具 `list_group_messages`：依時間順序讀一個記錄中群組的訊息和檔名，最多 300 則。在 LINE 群組裡只能讀那個群組。
- [x] 修正：開啟 AI 的群組裡，已綁定的會員可以請阿麒記住群組用途或慣例（原本的工具說明讓阿麒拒絕）。
- [x] 修正：LINE webhook 打包座位規則和簡報指南（原本沒有打包座位規則）。
- [ ] 部署。
- [ ] 資訊組群組的用途記進阿麒的記憶。

## DK-001：見習一週（12/10 例會）

Status: Not started（MANUAL_REQUIRED）

1. 資訊組照常收料，不用改流程。檔案直接傳到群組的話，阿麒會存（50 MB 以內）；放 Drive 的只會看到訊息裡的連結。
2. 例會後（12/10 晚上或 12/11），幹部在交流區發：
   「請用 list_group_messages 讀資訊組 12/03 到 12/10 的訊息，對照簡報指南，整理成收料手冊草稿：每類檔案誰交、什麼時候交、用什麼方式交（LINE 檔案或 Drive）、有沒有被催、哪裡出了問題。」
3. 幹部修改後存成 `docs/02_architecture-and-rules/weekly-deck-collection-playbook.md`，並回答 PRD-007 的 Q1–Q5。

## DK-002：收件表

Status: Not started（等 DK-001）

- Prisma：每場例會的收件項目（類別、負責人、狀態、來源訊息或檔案）。
- `/console/a-qi/events/[eventKey]` 加「簡報收件」卡片。
- 阿麒自動歸類群組裡的新檔案，幹部可以改。
- @阿麒「這週簡報還缺誰？」用收件表回答。

## DK-003：組裝

Status: Not started（等 PRD-007 §5 決定）

- 先做 PRD-007 §5 的做法 A：網站產生 `組裝清單.json` 和檔案下載清單，本機技能組裝。
- 評估做法 B（Claude API Agent Skill + 程式執行）：用一週的實際檔案測大小和時間。

## 建議的停止點

- DK-000 部署後：阿麒知道簡報段落和該收的檔案，可以讀資訊組的訊息。
- DK-001 之後：有一份幹部確認過的收料手冊，再決定 DK-002、DK-003 的細節。
