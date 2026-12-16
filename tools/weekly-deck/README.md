# 例會簡報組裝（GitHub Actions 版）

`SKILL.md`、`scripts/`、`references/` 是擁有者的 `bni-weekly-deck` 技能（2026-12-09 搬進 repo，之後只改這一份）。
這裡另外加了：

- `run_job.py`：在 GitHub Actions 上執行一個階段，從 R2 拿檔案、跑技能的腳本、把結果放回 R2、通知網站。
- `fonts.conf`：Linux 預覽用的字型替代（微軟正黑體、PingFang、華康中黑體 → Noto Sans CJK TC 等）。只影響預覽圖，不改成品。
- `.github/workflows/weekly-deck.yml`：`workflow_dispatch`，輸入 `build_id` 和 `stage`。

設計見 PRD-007 §7，批次見 PLN-010 DK-005 到 DK-007。

## 流程

1. 網站建立一筆組裝工作（DK-006），把 `job.json` 寫到 R2，觸發 `stage=inventory`。
2. inventory：下載母版和本週的 pptx／pdf，抽每頁文字，寫 `inventory/*.txt` 和 `inventory.json`。
3. 網站收到回報，阿麒照技能讀 `inventory/*.txt`，寫 `recipe.json`，觸發 `stage=assemble`。
4. assemble：檢查 `recipe.json`，組裝、壓縮、結構檢查、抽成品文字、LibreOffice 預覽、縮圖，全部放回 R2。
5. 網站收到回報，阿麒做內容檢查，進度頁顯示成品。

## R2 契約（`deck-builds/<buildId>/`）

`job.json`（網站寫）：

```json
{
  "version": 1,
  "base": { "key": "deck-bases/2026-12-03.pptx", "ext": "pptx" },
  "files": [
    { "code": "f1", "key": "line/<chatId>/2026-12/<messageId>.pptx", "ext": "pptx" },
    { "code": "f2", "key": "line/<chatId>/2026-12/<messageId>.pdf", "ext": "pdf" },
    { "code": "f3", "key": "line/<chatId>/2026-12/<messageId>.webp", "ext": "webp" }
  ]
}
```

- `code` 是 `f` 加數字。檔名、傳送者、類別只留在網站的資料庫，GitHub 上只看得到代號。
- `ext`：`pptx`、`pdf` 會被讀；圖片只列出來，不讀。

`inventory.json`（inventory 寫）：

```json
{
  "base": { "kind": "pptx", "slides": 130, "hidden": [] },
  "files": {
    "f1": { "kind": "pptx", "slides": 28, "hidden": [19, 20] },
    "f2": { "kind": "pdf", "pages": 17 },
    "f3": { "kind": "image" }
  }
}
```

`recipe.json`（阿麒寫，格式同技能的組裝清單，但來源用代號，沒有路徑）：

```json
{
  "pdf_layout": ["base", 63],
  "slides": [
    ["base", "1-3", "01 開場"],
    ["f1", "2", "02 來賓名單"],
    ["pdf:f2", "all", "12 主題簡報（PDF 轉圖）"],
    ["video:f3", "1", "引薦分享影片（黑底整頁，點一下播放）"]
  ]
}
```

assemble 先檢查：來源只能是 `base`、本週的 pptx 代號、`pdf:` 加 PDF 代號或 `video:` 加影片代號（mp4、m4v、mov，頁碼寫 `1`，封面取影片第 3 秒，要 ffmpeg）；每列可加第四欄 `[[原文, 新字], ...]`（最多 10 組，只限 pptx 頁），組裝時在這幾頁和講者備註裡逐段落取代；頁碼不能超出頁數；用到 PDF 時 `pdf_layout` 要指向存在的一頁。不通過就停在 `validate`，錯誤寫在 `result-assemble.json`。

assemble 的產出：`output.pptx`、`output.txt`（成品每頁文字）、`preview/p-NNN.jpg`（40 dpi 縮圖）、`logs/*.txt`。

每個階段都寫 `result-<stage>.json`：

```json
{ "stage": "assemble", "ok": true, "slides": 103, "bytes": 115053351, "checkPassed": true, "thumbnails": 103,
  "seconds": 75.2, "timings": { "download": 6.1, "assemble": 4.2, "compress": 19.3, "check": 0.2 } }
```

失敗時 `ok` 是 `false`，`step` 是出錯的步驟，`errors` 只寫代號和頁數。

## 回報網站

`DECK_CALLBACK_URL`（repo variable，網站網址）有設定時，結束後 POST `<url>/api/deck-builds/<buildId>/callback`，body 是 `{ buildId, stage, ok }`，`Authorization: Bearer <GitHub OIDC token>`，audience 是 `take-seat-weekly-deck`。網站要驗證 issuer、audience、`repository` 和 `workflow_ref` 才接受（DK-006）。沒有設定就跳過，網站也可以直接讀 `result-<stage>.json`。

## 公開 repo 的規則

- Actions 紀錄只印步驟、數量、大小、秒數。腳本的輸出都進 `logs/`，放在 R2。
- 不用 Actions artifacts。
- R2 金鑰放 repo secrets：`R2_ACCOUNT_ID`、`R2_ACCESS_KEY_ID`、`R2_SECRET_ACCESS_KEY`、`R2_BUCKET_NAME`。建議另開一把只能讀寫這個 bucket 的 R2 token。
- 只有對 repo 有寫入權限的人（或網站用的 fine-grained token）能觸發 workflow_dispatch；fork 的 PR 拿不到 secrets。

## 本機測試

用 Docker 的 Ubuntu 24.04 和任何 S3 相容伺服器：

```bash
R2_ENDPOINT=http://127.0.0.1:9100 R2_ACCESS_KEY_ID=… R2_SECRET_ACCESS_KEY=… R2_BUCKET_NAME=… \
BUILD_ID=<24 hex> python3 tools/weekly-deck/run_job.py inventory
```

需要的套件同 workflow：`python3-lxml python3-pil python3-boto3 poppler-utils libreoffice-impress fonts-noto-cjk fonts-crosextra-carlito fonts-liberation`。
