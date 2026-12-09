#!/usr/bin/env python3
"""壓縮 pptx 內的圖片。

用法：python3 scripts/compress.py 輸入.pptx [輸出.pptx]   （不給輸出就覆蓋輸入）

規則：
- 長邊超過 2560 px → 縮到 2560（20 吋寬投影片投影已足夠）
- TIFF → 有透明用 PNG、沒透明用 JPEG
- 沒有透明的大 PNG（> 1 MB）→ JPEG（品質 85）
- 「標記有透明、其實全不透明」的 PNG 視為不透明
- 只有變小才替換；檔名、關聯、內容類型一併更新

影像處理：有 Pillow 用 Pillow（任何系統，pip3 install pillow）；沒有的話在 macOS 用內建 sips。
"""
import io, os, posixpath, re, shutil, subprocess, sys, tempfile, zipfile

MAX_PX, PNG_TO_JPG, MIN_SIZE, QUALITY = 2560, 1_000_000, 300_000, 85

try:
    from PIL import Image
    Image.MAX_IMAGE_PIXELS = None
except ImportError:
    Image = None


def plan(ext, w, h, alpha, size):
    """回傳目標格式（png / jpeg / tiff）與是否縮圖；不需處理回傳 None"""
    target = ext
    if ext in ("tif", "tiff"):
        target = "png" if alpha else "jpeg"
    elif ext == "png" and not alpha and size > PNG_TO_JPG:
        target = "jpeg"
    resize = max(w, h) > MAX_PX
    if target == ext and not resize:
        return None
    return target, resize


def convert_pil(data, ext, size):
    im = Image.open(io.BytesIO(data))
    im.load()
    w, h = im.size
    alpha = False
    if "A" in im.getbands():
        alpha = im.getchannel("A").getextrema()[0] < 255
    elif im.mode == "P" and "transparency" in im.info:
        alpha = True
    p = plan(ext, w, h, alpha, size)
    if not p:
        return None
    target, resize = p
    if resize:
        im.thumbnail((MAX_PX, MAX_PX), Image.LANCZOS)
    buf = io.BytesIO()
    if target == "jpeg":
        im.convert("RGB").save(buf, "JPEG", quality=QUALITY, optimize=True)
    else:
        if not alpha and im.mode in ("RGBA", "LA"):
            im = im.convert("RGB")
        im.save(buf, "PNG", optimize=True)
    return target, buf.getvalue()


def convert_sips(data, ext, size, tmp):
    p = os.path.join(tmp, f"in.{ext}")
    open(p, "wb").write(data)
    out = subprocess.run(["sips", "-g", "pixelWidth", "-g", "pixelHeight", "-g", "hasAlpha", p],
                         capture_output=True, text=True).stdout
    try:
        w = int(re.search(r"pixelWidth: (\d+)", out).group(1))
        h = int(re.search(r"pixelHeight: (\d+)", out).group(1))
    except AttributeError:
        return None
    pl = plan(ext, w, h, "hasAlpha: yes" in out, size)
    if not pl:
        return None
    target, resize = pl
    q = os.path.join(tmp, f"out.{target}")
    cmd = ["sips", "-s", "format", target]
    if target == "jpeg":
        cmd += ["-s", "formatOptions", str(QUALITY)]
    if resize:
        cmd += ["-Z", str(MAX_PX)]
    if subprocess.run(cmd + [p, "--out", q], capture_output=True).returncode or not os.path.exists(q):
        return None
    d = open(q, "rb").read()
    os.remove(q)
    return target, d


def main(src, dst):
    if Image is None and shutil.which("sips") is None:
        sys.exit("需要 Pillow（pip3 install pillow）或 macOS 的 sips")
    tmp = tempfile.mkdtemp()
    zin = zipfile.ZipFile(src)
    names = set(zin.namelist())
    renames, newdata = {}, {}
    before = after = 0
    for info in zin.infolist():
        n = info.filename
        m = re.match(r"ppt/media/(.+)\.(png|jpe?g|tiff?)$", n, re.I)
        if not m or info.file_size < MIN_SIZE:
            continue
        stem, orig_ext = m.group(1), m.group(2)
        ext = orig_ext.lower().replace("jpg", "jpeg")
        try:
            r = convert_pil(zin.read(n), ext, info.file_size) if Image else convert_sips(zin.read(n), ext, info.file_size, tmp)
        except Exception as e:
            print(f"  略過 {n}：{e}")
            continue
        if not r or len(r[1]) >= info.file_size:
            continue
        target, data = r
        new_ext = orig_ext if target == ext else target
        new_name = f"ppt/media/{stem}.{new_ext}"
        if new_name != n and (new_name in names or new_name in newdata):
            new_name = f"ppt/media/{stem}_c.{new_ext}"
        renames[n] = new_name
        newdata[new_name] = data
        before += info.file_size
        after += len(data)
    ext_types = {"png": "image/png", "jpeg": "image/jpeg", "jpg": "image/jpeg"}
    base_renames = {posixpath.basename(k): posixpath.basename(v) for k, v in renames.items()}
    src_size = os.path.getsize(src)
    out = dst + ".tmp"
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for info in zin.infolist():
            n = info.filename
            if n in renames:
                continue
            data = zin.read(n)
            if n == "[Content_Types].xml":
                s = data.decode("utf-8")
                for e, t in ext_types.items():
                    if f'Extension="{e}"' not in s:
                        s = s.replace("<Default ", f'<Default Extension="{e}" ContentType="{t}"/><Default ', 1)
                data = s.encode("utf-8")
            elif n.endswith(".rels") and base_renames:
                s = data.decode("utf-8")
                s2 = re.sub(r'Target="([^"]*/media/)([^"/]+)"',
                            lambda mm: f'Target="{mm.group(1)}{base_renames.get(mm.group(2), mm.group(2))}"', s)
                data = s2.encode("utf-8")
            z.writestr(info, data, zipfile.ZIP_STORED if n.startswith("ppt/media/") else zipfile.ZIP_DEFLATED)
        for n, data in newdata.items():
            z.writestr(n, data, zipfile.ZIP_STORED)
    zin.close()
    os.replace(out, dst)
    shutil.rmtree(tmp)
    print(f"使用 {'Pillow' if Image else 'sips'}；壓縮 {len(renames)} 張圖片：{before / 1e6:.1f} MB → {after / 1e6:.1f} MB")
    print(f"檔案：{src_size / 1e6:.1f} MB → {os.path.getsize(dst) / 1e6:.1f} MB")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else sys.argv[1])
