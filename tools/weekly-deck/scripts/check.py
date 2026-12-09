#!/usr/bin/env python3
"""檢查 pptx 封裝結構：關聯目標是否存在、內容類型是否齊全、XML 內的 r:id 是否都有對應、ID 是否重複。
用法：python3 scripts/check.py 檔案.pptx"""
import posixpath, re, sys, zipfile
from lxml import etree

f = sys.argv[1]
z = zipfile.ZipFile(f)
names = set(z.namelist())
errs = []
ct = etree.fromstring(z.read("[Content_Types].xml"))
N = "{http://schemas.openxmlformats.org/package/2006/content-types}"
defaults = {e.get("Extension").lower() for e in ct.iter(N + "Default")}
overrides = {e.get("PartName").lstrip("/") for e in ct.iter(N + "Override")}
for o in overrides:
    if o not in names:
        errs.append(f"內容類型指到不存在的檔案：{o}")
for n in names:
    if n.endswith("/") or n == "[Content_Types].xml":
        continue
    if n not in overrides and n.rsplit(".", 1)[-1].lower() not in defaults:
        errs.append(f"缺內容類型：{n}")
RNS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
for n in sorted(names):
    if not n.endswith(".rels"):
        continue
    d = posixpath.dirname(posixpath.dirname(n))
    src = posixpath.join(d, posixpath.basename(n)[:-5]) if d else posixpath.basename(n)[:-5]
    ids = set()
    for e in etree.fromstring(z.read(n)):
        ids.add(e.get("Id"))
        if e.get("TargetMode") == "External":
            continue
        t = posixpath.normpath(posixpath.join(d, e.get("Target")))
        if t not in names:
            errs.append(f"{n}: {e.get('Id')} 指到不存在的 {t}")
    if src.endswith(".xml") and src in names:
        try:
            root = etree.fromstring(z.read(src))
        except Exception as ex:
            errs.append(f"XML 解析失敗 {src}: {ex}")
            continue
        for el in root.iter():
            for k, v in el.attrib.items():
                if k.startswith("{%s}" % RNS) and v and v not in ids:
                    errs.append(f"{src}: {etree.QName(k).localname}={v} 沒有對應關聯")
for n in names:
    if n.endswith(".xml") and n.startswith("ppt/slides/"):
        root = etree.fromstring(z.read(n))
        seen = {}
        for el in root.iter("{http://schemas.openxmlformats.org/presentationml/2006/main}cNvPr"):
            seen[el.get("id")] = seen.get(el.get("id"), 0) + 1
        dup = [k for k, v in seen.items() if v > 1]
        if dup:
            errs.append(f"{n}: 圖形 id 重複 {dup[:5]}")
p = z.read("ppt/presentation.xml").decode()
ids = re.findall(r'<p:sld(?:Master|Layout)?Id id="(\d+)"', p)
print(f"{f}\n投影片 {len(re.findall('<p:sldId ', p))} 頁")
if errs:
    print(f"發現 {len(errs)} 個問題：")
    for e in errs[:50]:
        print("  -", e)
    sys.exit(1)
print("結構檢查通過")
