# 阿麒例會簡報：Linux 組裝與盲寫組裝清單驗證

Date: 2026-12-09
Batch: PLN-010 DK-003
Requirements: PRD-007 §5、§7
Acceptance: ACC-009 §3

## 目的

確認兩件事，才能決定讓阿麒在 GitHub Actions 上組裝例會簡報：

1. `bni-weekly-deck` 的腳本能不能在 Linux（GitHub 標準執行環境的 Ubuntu 24.04）上跑，結果和 Mac 一樣。
2. 模型只拿到技能說明和每頁文字，能不能寫出正確的 `組裝清單.json`。

## 環境

- Docker：`ubuntu:24.04`，`linux/amd64`（在 Apple M4 上模擬，時間偏慢）。
- 套件：`python3 python3-lxml python3-pil poppler-utils libreoffice-impress fonts-noto-cjk fonts-noto-cjk-extra`。
- 資料：2026-11-12 的 7 份 pptx 投稿、1 份 PDF 主題簡報、1 張截圖；母版為 10/29 成品（329 MB）。投稿檔只掛唯讀。
- 技能：擁有者本機的 `bni-weekly-deck`（腳本未修改）。

## 結果一：Linux 組裝

用擁有者 11/12 手寫的組裝清單（路徑改成容器內路徑）：

| 步驟 | 時間 | 最高記憶體 | 結果 |
|---|---|---|---|
| `extract_text.py`（7 份投稿 + 母版） | 約 2 秒 | 40 MB | 正常 |
| `assemble.py` | 4.2 秒 | 302 MB | 103 頁，253.7 MB |
| `compress.py` | 19.3 秒 | 273 MB | 自動用 Pillow；253.7 MB → 115.1 MB |
| `check.py` | 0.2 秒 | 39 MB | 結構檢查通過 |
| LibreOffice 轉 PDF | 24.1 秒 | 1.9 GB | 103 頁 |
| `pdftoppm` 縮圖 | 7.9 秒 | — | 103 張 |

- Mac 成品 114.96 MB、103 頁、結構檢查通過。兩份成品用 `extract_text.py` 抽出的每頁文字、講者備註、版面、隱藏頁標記完全相同（只有第一行檔案路徑不同）。
- `compress.py` 在沒有 `sips` 的 Linux 上改用 Pillow，不用改程式。
- 映像安裝套件在模擬環境花 372 秒；正式用預先做好的映像或快取。

預覽差異：簡報主要字型是微軟正黑體、Noto Serif HK、PingFang TC、華康中黑體、Arial、Calibri。Linux 沒有其中幾種，LibreOffice 用替代字型，部分頁面字變寬或折行（例如數字疊在單位上、兩個字的名字折成兩行）。成品 pptx 不受影響，只有預覽圖不同。PLN-010 DK-005 加 fontconfig 對照後要再看一次。

## 結果二：盲寫組裝清單

- 模型：Sonnet（阿麒 studio 用的同一系列），新的子代理，只能讀一個資料夾：`SKILL.md`、`sections.md`、`recipe_example.json`、本週檔案清單、每份 pptx 的 `extract_text` 輸出、PDF 的頁數和前幾頁文字。看不到手寫的組裝清單和 11/12 檢查清單。
- 輸入約 4.3 萬字。

| 項目 | 手寫 | 模型 | 結果 |
|---|---|---|---|
| slides 列數 | 21 | 21 | 相同 |
| 每列來源與頁碼 | — | — | 21 列相同（3 列寫 `all`，對應檔案剛好是同樣頁數） |
| 隱藏頁 | 跳過副主席檔 S19、S20 | 跳過 | 相同 |
| 會員簡報更新檔 | 取代副主席檔 S18 | 取代 | 相同 |
| 截圖 webp | 不放 | 不放 | 相同 |
| 母版固定頁（沒有上週檢查清單） | 1-3、5、6-17、18-21、22、110、130 | 相同 | 相同 |
| `pdf_layout` | base 111 | base 63 | 不同；預覽 PDF 頁都滿版，無問題 |
| `base` 路徑 | `2026-10-29/第24屆20261029.pptx` | `2026-10-29/03_成品/第24屆20261029.pptx` | **錯**；組裝時「找不到檔案」 |

修正母版路徑後，用模型的清單組出 103 頁、115.1 MB，結構檢查通過，每頁文字與手寫版成品相同。

模型額外列出的待確認事項：活動檔地點仍是「待確認」、講者備註是舊資料；母版有一處姓名錯字；兩頁表揚與上一場相同，可能是沿用。另外它懷疑副主席報告的週次，但擁有者的檢查清單也是同一週次，屬於多問。

## 結論

- GitHub Actions 可以當組裝環境：腳本不用改、時間約 1 分鐘、記憶體 2 GB 以內。
- 阿麒可以照技能寫組裝清單。要防的錯是路徑：檔案只能從清單選（PLN-010 DK-006 的 schema 驗證）。
- 要先處理：存檔上限（副主席檔 135 MB 超過 50 MB，DK-004）、預覽字型（DK-005）、R2 保留期限（DK-008）。

## 證據位置

測試輸出含會員與來賓資料，只留在本機 scratchpad，不放進 repo：

- 成品與預覽：`/private/tmp/claude-501/s/722011118416/scratchpad/deck-linux/out/`
- 模型寫的清單與判斷：`/private/tmp/claude-501/s/722011118416/scratchpad/deck-linux/ai-output/`
- 用模型清單組出的成品：`/private/tmp/claude-501/s/722011118416/scratchpad/deck-linux/out-ai/`

## 變更的檔案

- `docs/01_product-requirements/PRD-007_a-qi-weekly-deck-collection-and-assembly.md`：R8–R13、§5 決定、Q3／Q4 答案、Q6–Q8、§7 組裝流程。
- `docs/05_execution-plans/PLN-010_a-qi-weekly-deck-batch-plan.md`：DK-003 完成，新增 DK-004 到 DK-008。
- `docs/08_acceptance-and-qa/ACC-009_a-qi-weekly-deck-acceptance.md`：§2 到 §8。

## 建議的下一步

DK-004（大檔案存檔），可以和 12/10 見習（DK-001）同時進行。
