#!/usr/bin/env python3
"""做一份比較小、好下載的簡報（檔案大小優化版）。

用法：python3 scripts/shrink.py 成品.pptx 壓縮版.pptx

和 compress.py 一樣只換媒體檔，投影片、版面、動畫、講者備註都不動，只是壓得更多：
- 圖片：長邊縮到 1920 px（投影機和手機都夠用）；沒有透明、或每一點都至少 90% 不透明的 PNG
  （> 200 KB，多半是整頁背景）轉 JPEG；大於 300 KB 的 JPEG 以品質 75 重存。只有變小才換。
  真的有透明的 PNG（去背人像、Logo）只縮尺寸，不轉格式，免得出現色帶或黑邊。
- 影片（mp4、m4v、mov）：用 ffmpeg 轉成最多 1280×720、H.264（CRF 28）、AAC 96 kbps，
  檔名不變。小了 10% 以上才換；沒有 ffmpeg 就跳過影片。

成品本身不動，所以 PowerPoint 播放時想要原畫質就用成品。
"""
import os, re, shutil, subprocess, sys, tempfile, zipfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import compress  # noqa: E402

VIDEO_RE = re.compile(r"^ppt/media/.+\.(mp4|m4v|mov)$", re.I)
NEARLY_OPAQUE = 230  # alpha 0-255: every pixel at least 90% opaque counts as opaque


def shrink_images(src, dst):
    compress.MAX_PX, compress.PNG_TO_JPG, compress.QUALITY, compress.MIN_SIZE = 1920, 200_000, 75, 100_000
    original_plan = compress.plan

    def plan(ext, w, h, alpha, size):
        found = original_plan(ext, w, h, alpha, size)
        if found is None and ext == "jpeg" and size > 300_000:
            return "jpeg", False  # re-save at quality 75
        return found

    def convert_pil(data, ext, size):
        im = compress.Image.open(compress.io.BytesIO(data))
        im.load()
        alpha = False
        if "A" in im.getbands():
            alpha = im.getchannel("A").getextrema()[0] < NEARLY_OPAQUE
        elif im.mode == "P" and "transparency" in im.info:
            alpha = True
        found = compress.plan(ext, im.size[0], im.size[1], alpha, size)
        if not found:
            return None
        target, resize = found
        if resize:
            im.thumbnail((compress.MAX_PX, compress.MAX_PX), compress.Image.LANCZOS)
        buf = compress.io.BytesIO()
        if target == "jpeg":
            im.convert("RGB").save(buf, "JPEG", quality=compress.QUALITY, optimize=True)
        else:
            if not alpha and im.mode in ("RGBA", "LA"):
                im = im.convert("RGB")
            im.save(buf, "PNG", optimize=True)
        return target, buf.getvalue()

    compress.plan = plan
    if compress.Image is not None:
        compress.convert_pil = convert_pil
    compress.main(src, dst)


def transcode(src, dst):
    args = ["ffmpeg", "-loglevel", "error", "-y", "-i", src,
            "-vf", "scale='min(1280,iw)':'min(720,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "28", "-pix_fmt", "yuv420p",
            "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", dst]
    return subprocess.run(args, timeout=900).returncode == 0 and os.path.exists(dst)


def shrink_videos(path):
    if shutil.which("ffmpeg") is None:
        print("沒有 ffmpeg，影片不壓縮")
        return
    tmp = tempfile.mkdtemp()
    replaced, before, after = {}, 0, 0
    with zipfile.ZipFile(path) as zin:
        for info in zin.infolist():
            if not VIDEO_RE.match(info.filename):
                continue
            ext = info.filename.rsplit(".", 1)[-1].lower()
            src = os.path.join(tmp, f"in{len(replaced)}.{ext}")
            dst = os.path.join(tmp, f"out{len(replaced)}.{ext}")
            with open(src, "wb") as handle:
                handle.write(zin.read(info.filename))
            try:
                ok = transcode(src, dst)
            except subprocess.SubprocessError:
                ok = False
            if ok and os.path.getsize(dst) < info.file_size * 0.9:
                replaced[info.filename] = dst
                before += info.file_size
                after += os.path.getsize(dst)
            os.remove(src)
        if replaced:
            out = path + ".tmp"
            with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zout:
                for info in zin.infolist():
                    if info.filename in replaced:
                        zout.write(replaced[info.filename], info.filename, compress_type=zipfile.ZIP_STORED)
                    else:
                        zout.writestr(info, zin.read(info.filename), compress_type=info.compress_type)
    if replaced:
        os.replace(path + ".tmp", path)
    shutil.rmtree(tmp)
    print(f"壓縮 {len(replaced)} 支影片：{before / 1e6:.1f} MB → {after / 1e6:.1f} MB")


def main(src, dst):
    size = os.path.getsize(src)
    shrink_images(src, dst)
    shrink_videos(dst)
    print(f"優化版：{size / 1e6:.1f} MB → {os.path.getsize(dst) / 1e6:.1f} MB")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit("用法：python3 scripts/shrink.py 成品.pptx 壓縮版.pptx")
    main(sys.argv[1], sys.argv[2])
