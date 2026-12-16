#!/usr/bin/env python3
"""Runs one stage of a weekly-deck build (PRD-007 §7, PLN-010 DK-005).

用法：python3 tools/weekly-deck/run_job.py inventory|assemble

The website writes a job to R2 and starts the `weekly-deck` workflow; this script does the work
the skill's scripts do, then writes the results back to R2 and tells the website it is done.

R2 layout, under deck-builds/<buildId>/ (README.md has the full contract):
  job.json          written by the website: base deck and this week's files, each with a neutral code
  inventory/*.txt   stage inventory: extract_text output per file (base.txt, f1.txt, ...)
  inventory.json    stage inventory: kind, slide or page count and hidden slides per file
  recipe.json       written by 阿麒 between the stages: slides by code, as in the skill's 組裝清單
  output.pptx, output.txt, preview/p-NNN.jpg, logs/*.txt
  output-small.pptx  smaller copy for downloading (shrink.py), only when it is at least 10% smaller
  result-<stage>.json  ok, step that failed, counts and timings

The repository is public and so are its Actions logs. Files are saved under their codes
(in/f1.pptx), never their names, and every script's output goes to logs/ in R2. This script only
prints step names, counts, sizes and seconds.

Environment: BUILD_ID, R2_ACCOUNT_ID (or R2_ENDPOINT), R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY,
R2_BUCKET_NAME; optional DECK_PREFIX (default deck-builds), DECK_CALLBACK_URL and, on GitHub
Actions with `id-token: write`, ACTIONS_ID_TOKEN_REQUEST_URL / ACTIONS_ID_TOKEN_REQUEST_TOKEN.
"""
import glob
import json
import os
import re
import subprocess
import sys
import tempfile
import time
import urllib.parse
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPTS = os.path.join(HERE, "scripts")
BUILD_ID_RE = re.compile(r"^[a-f0-9]{24}$")
CODE_RE = re.compile(r"^f[0-9]{1,3}$")
RANGE_RE = re.compile(r"^(all|[0-9]+(-[0-9]+)?(,[0-9]+(-[0-9]+)?)*)$")
KIND_BY_EXT = {"pptx": "pptx", "pdf": "pdf", "jpg": "image", "jpeg": "image", "png": "image", "webp": "image",
               "mp4": "video", "m4v": "video", "mov": "video"}
PPTX_TYPE = "application/vnd.openxmlformats-officedocument.presentationml.presentation"
CALLBACK_AUDIENCE = "take-seat-weekly-deck"
STAGES = ("inventory", "assemble")


class StepFailed(Exception):
    def __init__(self, step, errors=None):
        super().__init__(step)
        self.step = step
        self.errors = errors or []


def log(message):
    """Goes to the public Actions log: steps, counts, sizes and seconds only."""
    print(message, flush=True)


class Store:
    def __init__(self, build_id):
        import boto3
        from boto3.s3.transfer import TransferConfig
        from botocore.config import Config

        endpoint = os.environ.get("R2_ENDPOINT") or f"https://{os.environ['R2_ACCOUNT_ID']}.r2.cloudflarestorage.com"
        self.client = boto3.client(
            "s3",
            endpoint_url=endpoint,
            aws_access_key_id=os.environ["R2_ACCESS_KEY_ID"],
            aws_secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"],
            region_name="auto",
            config=Config(signature_version="s3v4", s3={"addressing_style": "path"}),
        )
        self.bucket = os.environ["R2_BUCKET_NAME"]
        self.prefix = f"{os.environ.get('DECK_PREFIX', 'deck-builds').strip('/')}/{build_id}/"
        # R2 needs equal-size parts; boto3 cuts fixed-size chunks.
        self.transfer = TransferConfig(multipart_threshold=16 * 1024 * 1024, multipart_chunksize=16 * 1024 * 1024)

    def get(self, key, path):
        self.client.download_file(self.bucket, key, path, Config=self.transfer)

    def get_json(self, name):
        body = self.client.get_object(Bucket=self.bucket, Key=self.prefix + name)["Body"].read()
        return json.loads(body.decode("utf-8"))

    def put(self, name, path, content_type):
        self.client.upload_file(path, self.bucket, self.prefix + name, ExtraArgs={"ContentType": content_type}, Config=self.transfer)

    def put_json(self, name, data):
        body = json.dumps(data, ensure_ascii=False, indent=1).encode("utf-8")
        self.client.put_object(Bucket=self.bucket, Key=self.prefix + name, Body=body, ContentType="application/json; charset=utf-8")


def run(step, args, out_path, timings):
    """Runs one tool with its output in a file. A non-zero exit fails the step."""
    started = time.time()
    with open(out_path, "wb") as out:
        code = subprocess.run(args, stdout=out, stderr=subprocess.STDOUT).returncode
    timings[step] = round(timings.get(step, 0) + time.time() - started, 1)
    if code != 0:
        raise StepFailed(step)


def read_job(store):
    job = store.get_json("job.json")
    base = job.get("base") or {}
    if not base.get("key") or base.get("ext") != "pptx":
        raise StepFailed("job", ["job.json：base 要有 key，ext 是 pptx"])
    files = {}
    for item in job.get("files", []):
        code, ext = item.get("code", ""), str(item.get("ext", "")).lower()
        if not CODE_RE.match(code) or code in files or not item.get("key"):
            raise StepFailed("job", [f"job.json：檔案代號 {code!r} 不對或重複"])
        files[code] = {"key": item["key"], "ext": ext, "kind": KIND_BY_EXT.get(ext, "other")}
    return base, files


def local_path(work, code, ext):
    return os.path.join(work, "in", f"{code}.{ext}")


def pptx_summary(text_path):
    text = open(text_path, encoding="utf-8").read()
    slides = int(re.search(r"^slides: (\d+)$", text, re.M).group(1))
    hidden = [int(n) for n in re.findall(r"^## S(\d+) \[[^\]]*\] HIDDEN", text, re.M)]
    return {"slides": slides, "hidden": hidden}


def stage_inventory(store, work, timings):
    base, files = read_job(store)
    started = time.time()
    store.get(base["key"], local_path(work, "base", "pptx"))
    for code, item in files.items():
        if item["kind"] in ("pptx", "pdf"):
            store.get(item["key"], local_path(work, code, item["ext"]))
    timings["download"] = round(time.time() - started, 1)

    os.makedirs(os.path.join(work, "inventory"))
    inventory = {"base": None, "files": {}}
    for code, kind, ext in [("base", "pptx", "pptx")] + [(c, i["kind"], i["ext"]) for c, i in files.items()]:
        out = os.path.join(work, "inventory", f"{code}.txt")
        if kind == "pptx":
            run("extract_text", ["python3", os.path.join(SCRIPTS, "extract_text.py"), local_path(work, code, ext)], out, timings)
            entry = {"kind": "pptx", **pptx_summary(out)}
        elif kind == "pdf":
            pdf = local_path(work, code, ext)
            info = subprocess.run(["pdfinfo", pdf], capture_output=True, text=True)
            match = re.search(r"Pages:\s+(\d+)", info.stdout)
            if info.returncode != 0 or not match:
                raise StepFailed("pdfinfo", [f"{code}：讀不到 PDF 頁數"])
            pages = int(match.group(1))
            run("pdftotext", ["pdftotext", "-layout", pdf, out + ".body"], out + ".log", timings)
            with open(out, "w", encoding="utf-8") as handle:
                handle.write(f"# {code}.pdf\npages: {pages}\n\n")
                handle.write(open(out + ".body", encoding="utf-8", errors="replace").read())
            entry = {"kind": "pdf", "pages": pages}
        else:
            entry = {"kind": kind}
        if code == "base":
            inventory["base"] = entry
        else:
            inventory["files"][code] = entry
        if os.path.exists(out):
            store.put(f"inventory/{code}.txt", out, "text/plain; charset=utf-8")
    store.put_json("inventory.json", inventory)
    counts = {kind: sum(1 for e in inventory["files"].values() if e["kind"] == kind) for kind in ("pptx", "pdf", "image", "video", "other")}
    log(f"inventory: base {inventory['base']['slides']} slides; files " + ", ".join(f"{k} {v}" for k, v in counts.items()))
    return {"files": len(files), "baseSlides": inventory["base"]["slides"]}


def check_range(spec, total):
    if not isinstance(spec, str) or not RANGE_RE.match(spec):
        return False
    if spec == "all":
        return total > 0
    for part in spec.split(","):
        a, _, b = part.partition("-")
        lo, hi = int(a), int(b or a)
        if lo < 1 or hi < lo or hi > total:
            return False
    return True


def valid_replace(value):
    """[[原文, 新字], ...]：最多 10 組，原文 1–100 字、新字 0–100 字"""
    return (isinstance(value, list) and len(value) <= 10 and all(
        isinstance(pair, list) and len(pair) == 2 and isinstance(pair[0], str) and isinstance(pair[1], str)
        and 1 <= len(pair[0]) <= 100 and len(pair[1]) <= 100 for pair in value))


def validate_recipe(recipe, inventory):
    """Every source is a known code of the right kind and every page exists. Errors name codes only."""
    errors = []
    pptx = {"base": inventory["base"]["slides"]}
    pptx.update({c: e["slides"] for c, e in inventory["files"].items() if e["kind"] == "pptx"})
    pdfs = {c: e["pages"] for c, e in inventory["files"].items() if e["kind"] == "pdf"}
    videos = {c for c, e in inventory["files"].items() if e["kind"] == "video"}
    slides = recipe.get("slides")
    if not isinstance(slides, list) or not slides:
        return ["recipe.json：slides 是空的"], set(), set(), set()
    used_decks, used_pdfs, used_videos = set(), set(), set()
    for index, row in enumerate(slides, 1):
        if not isinstance(row, list) or len(row) < 2:
            errors.append(f"第 {index} 列：格式要是 [來源, 頁碼, 備註]")
            continue
        source, spec = row[0], row[1]
        if len(row) > 3 and row[3]:
            if not valid_replace(row[3]):
                errors.append(f"第 {index} 列：取代文字要是 [[原文, 新字], ...]，最多 10 組")
            elif not (isinstance(source, str) and source in pptx):
                errors.append(f"第 {index} 列：只有 pptx 的頁面能取代文字")
        if isinstance(source, str) and source.startswith("video:"):
            code = source[6:]
            if code not in videos:
                errors.append(f"第 {index} 列：{source} 不是本週的影片")
            elif spec not in ("1", "all"):
                errors.append(f"第 {index} 列：影片自成一頁，頁碼要寫 \"1\"")
            else:
                used_videos.add(code)
        elif isinstance(source, str) and source.startswith("pdf:"):
            code = source[4:]
            if code not in pdfs:
                errors.append(f"第 {index} 列：{source} 不是本週的 PDF")
            elif not check_range(spec, pdfs[code]):
                errors.append(f"第 {index} 列：{source} 只有 {pdfs[code]} 頁，{spec!r} 不對")
            else:
                used_pdfs.add(code)
        elif source in pptx:
            if not check_range(spec, pptx[source]):
                errors.append(f"第 {index} 列：{source} 只有 {pptx[source]} 頁，{spec!r} 不對")
            elif source != "base":
                used_decks.add(source)
        else:
            errors.append(f"第 {index} 列：{source!r} 不是母版或本週的 pptx")
    if used_pdfs:
        layout = recipe.get("pdf_layout")
        if not (isinstance(layout, list) and len(layout) == 2 and layout[0] in pptx and isinstance(layout[1], int)
                and 1 <= layout[1] <= pptx[layout[0]]):
            errors.append("pdf_layout 要是 [來源, 頁碼]，指向存在的一頁")
    return errors, used_decks, used_pdfs, used_videos


def stage_assemble(store, work, timings):
    base, files = read_job(store)
    inventory = store.get_json("inventory.json")
    recipe = store.get_json("recipe.json")
    errors, used_decks, used_pdfs, used_videos = validate_recipe(recipe, inventory)
    if errors:
        raise StepFailed("validate", errors)

    started = time.time()
    store.get(base["key"], local_path(work, "base", "pptx"))
    for code in used_decks | used_pdfs | used_videos:
        store.get(files[code]["key"], local_path(work, code, files[code]["ext"]))
    timings["download"] = round(time.time() - started, 1)

    out_dir = os.path.join(work, "out")
    logs = os.path.join(work, "logs")
    os.makedirs(out_dir)
    os.makedirs(logs)
    output = os.path.join(out_dir, "output.pptx")
    local_recipe = {
        "base": local_path(work, "base", "pptx"),
        "output": output,
        "decks": {code: local_path(work, code, files[code]["ext"]) for code in sorted(used_decks)},
        "pdfs": {code: local_path(work, code, files[code]["ext"]) for code in sorted(used_pdfs)},
        "videos": {code: local_path(work, code, files[code]["ext"]) for code in sorted(used_videos)},
        "pdf_layout": recipe.get("pdf_layout") or ["base", 1],
        "slides": [[row[0], row[1], {"replace": row[3]}] if len(row) > 3 and row[3] else [row[0], row[1]] for row in recipe["slides"]],
    }
    recipe_path = os.path.join(work, "recipe.local.json")
    json.dump(local_recipe, open(recipe_path, "w", encoding="utf-8"), ensure_ascii=False)

    try:
        run("assemble", ["python3", os.path.join(SCRIPTS, "assemble.py"), recipe_path], os.path.join(logs, "assemble.txt"), timings)
        run("compress", ["python3", os.path.join(SCRIPTS, "compress.py"), output], os.path.join(logs, "compress.txt"), timings)
        run("check", ["python3", os.path.join(SCRIPTS, "check.py"), output], os.path.join(logs, "check.txt"), timings)
        check_passed = "結構檢查通過" in open(os.path.join(logs, "check.txt"), encoding="utf-8").read()
        run("extract_text", ["python3", os.path.join(SCRIPTS, "extract_text.py"), output], os.path.join(out_dir, "output.txt"), timings)
        summary = pptx_summary(os.path.join(out_dir, "output.txt"))

        preview = os.path.join(work, "preview")
        os.makedirs(preview)
        run("preview_pdf", ["soffice", "--headless", "--convert-to", "pdf", "--outdir", preview, output], os.path.join(logs, "soffice.txt"), timings)
        run("thumbnails", ["pdftoppm", "-jpeg", "-r", "40", os.path.join(preview, "output.pdf"), os.path.join(preview, "p")],
            os.path.join(logs, "pdftoppm.txt"), timings)
        # 檔案大小優化版（shrink.py）：失敗或沒有變小就不提供，不影響成品
        small = os.path.join(out_dir, "output-small.pptx")
        try:
            run("shrink", ["python3", os.path.join(SCRIPTS, "shrink.py"), output, small], os.path.join(logs, "shrink.txt"), timings)
        except StepFailed:
            pass
        if os.path.exists(small) and os.path.getsize(small) >= os.path.getsize(output) * 0.9:
            os.remove(small)
    finally:
        for path in glob.glob(os.path.join(logs, "*.txt")):
            store.put(f"logs/{os.path.basename(path)}", path, "text/plain; charset=utf-8")

    started = time.time()
    store.put("output.pptx", output, PPTX_TYPE)
    small_bytes = 0
    if os.path.exists(small):
        store.put("output-small.pptx", small, PPTX_TYPE)
        small_bytes = os.path.getsize(small)
    store.put("output.txt", os.path.join(out_dir, "output.txt"), "text/plain; charset=utf-8")
    thumbs = sorted(glob.glob(os.path.join(preview, "p-*.jpg")))
    for path in thumbs:
        store.put(f"preview/{os.path.basename(path)}", path, "image/jpeg")
    timings["upload"] = round(time.time() - started, 1)

    size = os.path.getsize(output)
    log(f"assemble: {summary['slides']} slides, {size / 1e6:.1f} MB (smaller copy {small_bytes / 1e6:.1f} MB), "
        f"structure check {'passed' if check_passed else 'FAILED'}, {len(thumbs)} thumbnails")
    if not check_passed:
        raise StepFailed("check")
    return {"slides": summary["slides"], "bytes": size, "smallBytes": small_bytes, "checkPassed": check_passed, "thumbnails": len(thumbs)}


def callback(build_id, stage, ok):
    """Tells the website the stage finished. Signed with a GitHub OIDC token, so no shared secret."""
    url = os.environ.get("DECK_CALLBACK_URL", "").strip().rstrip("/")
    request_url = os.environ.get("ACTIONS_ID_TOKEN_REQUEST_URL")
    request_token = os.environ.get("ACTIONS_ID_TOKEN_REQUEST_TOKEN")
    if not url:
        log("callback: skipped (DECK_CALLBACK_URL not set)")
        return
    if not request_url or not request_token:
        log("callback: skipped (no GitHub OIDC token; needs id-token: write)")
        return
    try:
        token_req = urllib.request.Request(
            f"{request_url}&audience={urllib.parse.quote(CALLBACK_AUDIENCE)}",
            headers={"Authorization": f"bearer {request_token}"},
        )
        token = json.load(urllib.request.urlopen(token_req, timeout=30))["value"]
        body = json.dumps({"buildId": build_id, "stage": stage, "ok": ok}).encode()
        req = urllib.request.Request(
            f"{url}/api/deck-builds/{build_id}/callback",
            data=body,
            method="POST",
            headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
        )
        # The website writes the 組裝清單 inside this request, which takes a minute or two.
        with urllib.request.urlopen(req, timeout=290) as response:
            log(f"callback: {response.status}")
    except Exception as error:  # the website can still read result-<stage>.json
        status = getattr(error, "code", None)
        log(f"callback: failed ({status or type(error).__name__})")


def main():
    stage = sys.argv[1] if len(sys.argv) > 1 else ""
    build_id = os.environ.get("BUILD_ID", "")
    if stage not in STAGES or not BUILD_ID_RE.match(build_id):
        log("usage: BUILD_ID=<24 hex> run_job.py inventory|assemble")
        return 2
    store = Store(build_id)
    timings = {}
    started = time.time()
    result = {"stage": stage, "ok": False}
    try:
        with tempfile.TemporaryDirectory() as work:
            os.makedirs(os.path.join(work, "in"))
            details = stage_inventory(store, work, timings) if stage == "inventory" else stage_assemble(store, work, timings)
        result.update(ok=True, **details)
    except StepFailed as failure:
        result.update(step=failure.step, errors=failure.errors)
        log(f"{stage}: failed at {failure.step}" + (f" ({len(failure.errors)} problems, see result-{stage}.json)" if failure.errors else ""))
    except Exception as error:
        result.update(step="internal", errors=[type(error).__name__])
        log(f"{stage}: failed ({type(error).__name__})")
    result["seconds"] = round(time.time() - started, 1)
    result["timings"] = timings
    try:
        store.put_json(f"result-{stage}.json", result)
    except Exception as error:
        log(f"result: not saved ({type(error).__name__})")
    log(f"{stage}: {'ok' if result['ok'] else 'failed'} in {result['seconds']} s " + " ".join(f"{k}={v}" for k, v in timings.items()))
    callback(build_id, stage, result["ok"])
    return 0 if result["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
