#!/usr/bin/env python3
"""
週會簡報組裝工具

用法：python3 scripts/assemble.py 2026-11-12/組裝清單.json

組裝清單（JSON）格式：
{
  "base": "2026-10-29/第24屆20261029.pptx",      # 母版：提供尺寸、講者備註母片、簡報設定
  "output": "2026-11-12/03_成品/第24屆20261112.pptx",
  "decks": { "來賓": "2026-11-12/01_投稿原檔/02+09+15_來賓_261112.pptx", ... },
  "slides": [
    ["base", "1-3"],             # 來源代號, 頁碼範圍（"1-3,5,7-9"）
    ["來賓", "2"],
    ["pdf:主題", "all"],          # 以 pdf: 開頭 → 每頁轉成整頁圖片
    ["video:引薦", "1"],          # 以 video: 開頭 → 一頁黑底、整頁播放這支影片（點一下播放）
    ["來賓", "4-10", {"replace": [["20 SECONDS", "15 SECONDS"], ["20秒", "15秒"]]}]
                                  # 第三欄可選：這幾頁（含講者備註）的文字取代，以段落為單位比對
  ],
  "pdfs": { "主題": "2026-11-12/01_投稿原檔/12_主題簡報_講者.pdf" },
  "videos": { "引薦": "2026-12-17/01_投稿原檔/BOD影片.mp4" }
}

做法：
- 每張投影片連同它自己的版面配置、母片、佈景主題一起複製（等同 PowerPoint「保留來源格式」），外觀不變。
- 來源尺寸與母版不同時（同為 16:9），自動等比縮放座標、字級、線寬、內距。
- 只保留實際用到的版面配置與母片；圖片依內容去重。
"""
import copy, hashlib, json, os, posixpath, re, subprocess, sys, tempfile, zipfile
from lxml import etree

NS = {
    "a": "http://schemas.openxmlformats.org/drawingml/2006/main",
    "p": "http://schemas.openxmlformats.org/presentationml/2006/main",
    "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
    "pr": "http://schemas.openxmlformats.org/package/2006/relationships",
    "ct": "http://schemas.openxmlformats.org/package/2006/content-types",
}
RT = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/"
VIDEO_TYPES = {"mp4": "video/mp4", "m4v": "video/mp4", "mov": "video/quicktime"}
A = "{%s}" % NS["a"]
R_ID = "{%s}id" % NS["r"]


# ---------------------------------------------------------------- package I/O
class Pkg:
    def __init__(self, path):
        self.path = path
        self.z = zipfile.ZipFile(path)
        self.names = set(self.z.namelist())
        ct = etree.fromstring(self.z.read("[Content_Types].xml"))
        self.defaults = {e.get("Extension").lower(): e.get("ContentType") for e in ct.findall("ct:Default", NS)}
        self.overrides = {e.get("PartName").lstrip("/"): e.get("ContentType") for e in ct.findall("ct:Override", NS)}
        pres = etree.fromstring(self.z.read("ppt/presentation.xml"))
        sz = pres.find("p:sldSz", NS)
        self.cx, self.cy = int(sz.get("cx")), int(sz.get("cy"))
        prels = self.rels("ppt/presentation.xml")
        self.slides = [prels[s.get(R_ID)]["target"] for s in pres.find("p:sldIdLst", NS)]

    def read(self, part):
        return self.z.read(part)

    def ctype(self, part):
        if part in self.overrides:
            return self.overrides[part]
        return self.defaults.get(part.rsplit(".", 1)[-1].lower())

    def rels(self, part):
        d, b = posixpath.split(part)
        rp = f"{d}/_rels/{b}.rels"
        out = {}
        if rp in self.names:
            for e in etree.fromstring(self.z.read(rp)).findall("pr:Relationship", NS):
                ext = e.get("TargetMode") == "External"
                tgt = e.get("Target") if ext else posixpath.normpath(posixpath.join(d, e.get("Target")))
                out[e.get("Id")] = {"type": e.get("Type"), "target": tgt, "external": ext}
        return out


class Out:
    def __init__(self):
        self.parts = {}      # partname -> bytes
        self.ctypes = {}     # partname -> content type
        self.rels = {}       # partname -> list of (id, type, target(abs or url), external)
        self.defaults = {"rels": "application/vnd.openxmlformats-package.relationships+xml",
                         "xml": "application/xml"}
        self.counters = {}
        self.media_by_hash = {}

    def new_name(self, folder, stem, ext):
        key = (folder, stem)
        n = self.counters.get(key, 0) + 1
        while f"{folder}/{stem}{n}.{ext}" in self.parts:
            n += 1
        self.counters[key] = n
        return f"{folder}/{stem}{n}.{ext}"

    def add(self, part, data, ctype, is_default_ext=False):
        self.parts[part] = data
        ext = part.rsplit(".", 1)[-1].lower()
        if is_default_ext:
            self.defaults.setdefault(ext, ctype)
        else:
            self.ctypes[part] = ctype

    def write(self, path):
        ct = etree.Element("{%s}Types" % NS["ct"], nsmap={None: NS["ct"]})
        for ext, t in sorted(self.defaults.items()):
            etree.SubElement(ct, "{%s}Default" % NS["ct"], Extension=ext, ContentType=t)
        for part, t in sorted(self.ctypes.items()):
            etree.SubElement(ct, "{%s}Override" % NS["ct"], PartName="/" + part, ContentType=t)
        tmp = path + ".tmp"
        with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as z:
            z.writestr("[Content_Types].xml", etree.tostring(ct, xml_declaration=True, encoding="UTF-8", standalone=True))
            for part, rels in self.rels.items():
                d, b = posixpath.split(part)
                root = etree.Element("{%s}Relationships" % NS["pr"], nsmap={None: NS["pr"]})
                for rid, typ, tgt, ext in rels:
                    e = etree.SubElement(root, "{%s}Relationship" % NS["pr"], Id=rid, Type=typ,
                                         Target=tgt if ext else posixpath.relpath(tgt, d or "."))
                    if ext:
                        e.set("TargetMode", "External")
                z.writestr(f"{d}/_rels/{b}.rels" if d else f"_rels/{b}.rels",
                           etree.tostring(root, xml_declaration=True, encoding="UTF-8", standalone=True))
            for part, data in self.parts.items():
                media = part.startswith("ppt/media/")
                z.writestr(zipfile.ZipInfo(part, (2026, 1, 1, 0, 0, 0)), data,
                           zipfile.ZIP_STORED if media else zipfile.ZIP_DEFLATED)
        os.replace(tmp, path)


# ---------------------------------------------------------------- scaling
SCALE_ATTRS = {
    "off": ("x", "y"), "chOff": ("x", "y"), "chExt": ("cx", "cy"),
    "rPr": ("sz", "spc", "kern"), "defRPr": ("sz", "spc", "kern"), "endParaRPr": ("sz", "spc", "kern"),
    "spcPts": ("val",), "buSzPts": ("val",),
    "pPr": ("marL", "marR", "indent", "defTabSz"), "defPPr": ("marL", "marR", "indent", "defTabSz"),
    "tab": ("pos",), "bodyPr": ("lIns", "tIns", "rIns", "bIns"), "ln": ("w",),
    "outerShdw": ("dist", "blurRad"), "innerShdw": ("dist", "blurRad"), "prstShdw": ("dist",),
    "glow": ("rad",), "softEdge": ("rad",), "reflection": ("dist", "blurRad"),
    "gridCol": ("w",), "tr": ("h",), "sp3d": ("extrusionH", "contourW"),
}
for i in range(1, 10):
    SCALE_ATTRS[f"lvl{i}pPr"] = SCALE_ATTRS["pPr"]


def scale_xml(data, f):
    if abs(f - 1) < 1e-9:
        return data
    root = etree.fromstring(data)
    for el in root.iter():
        if not isinstance(el.tag, str) or not el.tag.startswith(A):
            continue
        name = el.tag[len(A):]
        attrs = SCALE_ATTRS.get(name, ())
        if name == "ext" and el.get("cx") is not None:
            attrs = ("cx", "cy")
        for at in attrs:
            v = el.get(at)
            if v is not None and re.fullmatch(r"-?\d+", v):
                el.set(at, str(int(round(int(v) * f))))
    return etree.tostring(root, xml_declaration=True, encoding="UTF-8", standalone=True)


# ---------------------------------------------------------------- importer
class Builder:
    def __init__(self, base_path):
        self.base = Pkg(base_path)
        self.out = Out()
        self.memo = {}           # (src path, part) -> out part
        self.masters = []        # out master parts, in order
        self.master_layouts = {} # out master -> [out layouts]
        self.slides = []
        self.notes_master = None

    # generic recursive import
    def imp(self, src, part, f, parent_slide=None):
        key = (src.path, part)
        if key in self.memo:
            return self.memo[key]
        ctype = src.ctype(part)
        data = src.read(part)
        folder, fname = posixpath.split(part)
        ext = fname.rsplit(".", 1)[-1]
        is_media = folder == "ppt/media"
        if is_media:
            h = hashlib.sha1(data).hexdigest()
            if h in self.out.media_by_hash:
                self.memo[key] = self.out.media_by_hash[h]
                return self.memo[key]
            stem = re.sub(r"\d+$", "", fname.rsplit(".", 1)[0]) or "media"
            new = self.out.new_name(folder, stem, ext)
            self.out.media_by_hash[h] = new
            self.memo[key] = new
            self.out.add(new, data, ctype or "application/octet-stream", is_default_ext=part not in src.overrides)
            return new
        stem = re.sub(r"\d+$", "", fname.rsplit(".", 1)[0])
        new = self.out.new_name(folder, stem, ext)
        self.memo[key] = new
        kind = folder.split("/")[-1]
        if kind in ("slides", "slideLayouts", "slideMasters") and ext == "xml":
            data = scale_xml(data, f)
        rels = []
        for rid, r in src.rels(part).items():
            t = r["type"].rsplit("/", 1)[-1]
            if r["external"]:
                rels.append((rid, r["type"], r["target"], True))
                continue
            if kind == "slideMasters" and t == "slideLayout":
                continue  # rebuilt later with only used layouts
            if kind == "notesSlides" and t == "slide":
                rels.append((rid, r["type"], parent_slide, False)); continue
            if t == "notesMaster":
                rels.append((rid, r["type"], self.notes_master, False)); continue
            if kind == "slides" and t == "slide":
                continue  # drop slide-to-slide jumps
            if r["target"] not in src.names:
                continue
            tgt = self.imp(src, r["target"], f, parent_slide=new if kind == "slides" else parent_slide)
            rels.append((rid, r["type"], tgt, False))
            if kind == "slideLayouts" and t == "slideMaster":
                if tgt not in self.master_layouts:
                    self.masters.append(tgt)
                    self.master_layouts[tgt] = []
                self.master_layouts[tgt].append(new)
        if kind == "slides" and ext == "xml":
            # drop references to relationships we removed (slide jumps)
            kept = {r[0] for r in rels}
            root = etree.fromstring(data)
            dead = [el for el in root.iter(A + "hlinkClick", A + "hlinkHover")
                    if el.get(R_ID, "").startswith("rId") and el.get(R_ID) not in kept]
            for el in dead:
                el.getparent().remove(el)
            # 圖形 id 重複（來源檔本身的問題）→ 重新編號，避免 PowerPoint 要求修復
            P = "{%s}" % NS["p"]
            cnv = [e for e in root.iter() if isinstance(e.tag, str) and e.tag.endswith("}cNvPr")]
            ids = [e.get("id") for e in cnv]
            dups = {i for i in ids if ids.count(i) > 1}
            anim = {e.get("spid") for e in root.iter(P + "spTgt")}
            if dups and not (dups & anim):
                used = {int(i) for i in ids if i and i.isdigit()}
                nxt = max(used) + 1
                seen = set()
                for e in cnv:
                    if e.get("id") in dups and e.get("id") in seen:
                        e.set("id", str(nxt)); nxt += 1
                    seen.add(e.get("id"))
            elif dups:
                print(f"  ! {part} 圖形 id 重複且有動畫引用，未自動修正")
            data = etree.tostring(root, xml_declaration=True, encoding="UTF-8", standalone=True)
        self.out.add(new, data, ctype)
        self.out.rels[new] = rels
        return new

    def setup_base(self):
        b = self.base
        prels = b.rels("ppt/presentation.xml")
        for rid, r in prels.items():
            t = r["type"].rsplit("/", 1)[-1]
            if t == "notesMaster":
                # notes master: import without its back-links
                nm = r["target"]
                self.notes_master = "ppt/notesMasters/notesMaster1.xml"
                self.memo[(b.path, nm)] = self.notes_master
                self.out.add(self.notes_master, b.read(nm), b.ctype(nm))
                self.out.rels[self.notes_master] = [
                    (i, x["type"], self.imp(b, x["target"], 1), False) for i, x in b.rels(nm).items() if not x["external"]]
        self.pres_rels_other = []
        for rid, r in prels.items():
            t = r["type"].rsplit("/", 1)[-1]
            if t in ("viewProps", "presProps", "tableStyles", "theme", "handoutMaster"):
                self.pres_rels_other.append((t, r["type"], self.imp(b, r["target"], 1)))

    def add_slide(self, src, part, replace=None):
        f = self.base.cx / src.cx
        if abs(self.base.cy / src.cy - f) > 0.01:
            print(f"  ! 長寬比不同：{src.path}，以寬度縮放")
        new = self.imp(src, part, f)
        self.slides.append(new)
        count = 0
        if replace:
            targets = [new] + [r[2] for r in self.out.rels.get(new, []) if r[1].endswith("/notesSlide")]
            for target in targets:
                self.out.parts[target], n = replace_in_xml(self.out.parts[target], replace)
                count += n
        return count

    def add_image_slide(self, img_path, layout_src, layout_part):
        """整頁圖片投影片（PDF 轉圖用）"""
        data = open(img_path, "rb").read()
        h = hashlib.sha1(data).hexdigest()
        media = self.out.new_name("ppt/media", "pdfpage", "jpeg")
        self.out.media_by_hash[h] = media
        self.out.add(media, data, "image/jpeg", is_default_ext=True)
        layout = self.imp(layout_src, layout_part, 1)
        slide = self.out.new_name("ppt/slides", "slide", "xml")
        cx, cy = self.base.cx, self.base.cy
        name = os.path.basename(img_path)
        xml = f'''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="{NS['a']}" xmlns:r="{NS['r']}" xmlns:p="{NS['p']}"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr><p:pic><p:nvPicPr><p:cNvPr id="2" name="{name}" descr="{name}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="{cx}" cy="{cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>'''
        self.out.add(slide, xml.encode("utf-8"), "application/vnd.openxmlformats-officedocument.presentationml.slide+xml")
        self.out.rels[slide] = [("rId1", RT + "slideLayout", layout, False), ("rId2", RT + "image", media, False)]
        self.slides.append(slide)

    def add_video_slide(self, video_path, poster_path, layout_src, layout_part):
        """一頁黑底、整頁的影片（點一下播放），和 PowerPoint「插入 → 視訊」一樣嵌在檔案裡"""
        ext = video_path.rsplit(".", 1)[-1].lower()
        ctype = VIDEO_TYPES.get(ext, "video/mp4")
        data = open(video_path, "rb").read()
        h = hashlib.sha1(data).hexdigest()
        media = self.out.media_by_hash.get(h)
        if not media:
            media = self.out.new_name("ppt/media", "video", ext)
            self.out.media_by_hash[h] = media
            self.out.add(media, data, ctype, is_default_ext=True)
        poster = self.out.new_name("ppt/media", "poster", "jpeg")
        self.out.add(poster, open(poster_path, "rb").read(), "image/jpeg", is_default_ext=True)
        layout = self.imp(layout_src, layout_part, 1)
        slide = self.out.new_name("ppt/slides", "slide", "xml")
        cx, cy = self.base.cx, self.base.cy
        vw, vh = (cx, cx * 9 // 16) if cx * 9 // 16 <= cy else (cy * 16 // 9, cy)
        x, y = (cx - vw) // 2, (cy - vh) // 2
        xml = f'''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="{NS['a']}" xmlns:r="{NS['r']}" xmlns:p="{NS['p']}"><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="000000"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr><p:pic><p:nvPicPr><p:cNvPr id="2" name="video"><a:hlinkClick r:id="" action="ppaction://media"/></p:cNvPr><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr><a:videoFile r:link="rId3"/><p:extLst><p:ext uri="{{DAA4B4D4-6D71-4841-9C94-3DE7FCFB9230}}"><p14:media xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main" r:embed="rId2"/></p:ext></p:extLst></p:nvPr></p:nvPicPr><p:blipFill><a:blip r:embed="rId4"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="{x}" y="{y}"/><a:ext cx="{vw}" cy="{vh}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr><p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst><p:video><p:cMediaNode vol="80000"><p:cTn id="2" fill="hold" display="0"><p:stCondLst><p:cond delay="indefinite"/></p:stCondLst></p:cTn><p:tgtEl><p:spTgt spid="2"/></p:tgtEl></p:cMediaNode></p:video></p:childTnLst></p:cTn></p:par></p:tnLst></p:timing></p:sld>'''
        self.out.add(slide, xml.encode("utf-8"), "application/vnd.openxmlformats-officedocument.presentationml.slide+xml")
        self.out.rels[slide] = [
            ("rId1", RT + "slideLayout", layout, False),
            ("rId2", "http://schemas.microsoft.com/office/2007/relationships/media", media, False),
            ("rId3", RT + "video", media, False),
            ("rId4", RT + "image", poster, False),
        ]
        self.slides.append(slide)

    def finish(self, output):
        o, b = self.out, self.base
        # masters: rebuild layout lists with fresh ids
        next_id = 2147483648
        master_ids = []
        for m in self.masters:
            root = etree.fromstring(o.parts[m])
            lst = root.find("p:sldLayoutIdLst", NS)
            if lst is None:
                lst = etree.Element("{%s}sldLayoutIdLst" % NS["p"])
                root.find("p:clrMap", NS).addnext(lst)
            for c in list(lst):
                lst.remove(c)
            master_ids.append(next_id); next_id += 1
            rels = [r for r in o.rels[m]]
            used = {r[0] for r in rels}
            for lay in self.master_layouts[m]:
                k = 1
                while f"rId{k}" in used:
                    k += 1
                rid = f"rId{k}"; used.add(rid)
                rels.append((rid, RT + "slideLayout", lay, False))
                e = etree.SubElement(lst, "{%s}sldLayoutId" % NS["p"]); e.set("id", str(next_id)); e.set(R_ID, rid)
                next_id += 1
            o.rels[m] = rels
            o.parts[m] = etree.tostring(root, xml_declaration=True, encoding="UTF-8", standalone=True)
        # presentation.xml
        pres = etree.fromstring(b.read("ppt/presentation.xml"))
        prels, n = [], 0
        def rid():
            nonlocal n; n += 1; return f"rId{n}"
        ml = pres.find("p:sldMasterIdLst", NS)
        for c in list(ml): ml.remove(c)
        for m, mid in zip(self.masters, master_ids):
            r = rid(); prels.append((r, RT + "slideMaster", m, False))
            e = etree.SubElement(ml, "{%s}sldMasterId" % NS["p"]); e.set("id", str(mid)); e.set(R_ID, r)
        sl = pres.find("p:sldIdLst", NS)
        for c in list(sl): sl.remove(c)
        for i, s in enumerate(self.slides):
            r = rid(); prels.append((r, RT + "slide", s, False))
            e = etree.SubElement(sl, "{%s}sldId" % NS["p"]); e.set("id", str(256 + i)); e.set(R_ID, r)
        nml = pres.find("p:notesMasterIdLst", NS)
        if nml is not None:
            r = rid(); prels.append((r, RT + "notesMaster", self.notes_master, False))
            nml[0].set(R_ID, r)
        for t, typ, tgt in self.pres_rels_other:
            r = rid(); prels.append((r, typ, tgt, False))
            if t == "handoutMaster":
                pres.find("p:handoutMasterIdLst", NS)[0].set(R_ID, r)
        for tag in ("p:custShowLst", "p:embeddedFontLst"):
            el = pres.find(tag, NS)
            if el is not None: pres.remove(el)
        o.add("ppt/presentation.xml", etree.tostring(pres, xml_declaration=True, encoding="UTF-8", standalone=True),
              b.ctype("ppt/presentation.xml"))
        o.rels["ppt/presentation.xml"] = prels
        # docProps
        o.add("docProps/core.xml", b.read("docProps/core.xml"), b.ctype("docProps/core.xml"))
        app = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Properties xmlns="http://schemas.openxmlformats.org/'
               'officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">'
               f'<Application>Microsoft Office PowerPoint</Application><Slides>{len(self.slides)}</Slides></Properties>')
        o.add("docProps/app.xml", app.encode(), "application/vnd.openxmlformats-officedocument.extended-properties+xml")
        o.rels[""] = [("rId1", RT + "officeDocument", "ppt/presentation.xml", False),
                      ("rId2", "http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties", "docProps/core.xml", False),
                      ("rId3", RT + "extended-properties", "docProps/app.xml", False)]
        o.write(output)


def replace_in_xml(data, pairs):
    """在每個段落（a:p）裡取代文字；跨好幾個文字段（run）也找得到，取代後的字放在第一個字所在的 run。回傳 (xml, 次數)"""
    root = etree.fromstring(data)
    count = 0
    for para in root.iter(A + "p"):
        ts = [t for t in para.iter(A + "t")]
        if not ts:
            continue
        for old, new in pairs:
            texts = [t.text or "" for t in ts]
            full = "".join(texts)
            if not old or old not in full:
                continue
            owner = [i for i, s in enumerate(texts) for _ in s]
            out = [""] * len(ts)
            pos = 0
            while pos < len(full):
                if full.startswith(old, pos):
                    out[owner[pos]] += new
                    pos += len(old)
                    count += 1
                else:
                    out[owner[pos]] += full[pos]
                    pos += 1
            for t, s in zip(ts, out):
                t.text = s
    return etree.tostring(root, xml_declaration=True, encoding="UTF-8", standalone=True), count


def video_poster(video, stem):
    """影片第 3 秒的畫面當封面；沒有 ffmpeg 就用黑底"""
    out = stem + ".jpg"
    try:
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-ss", "3", "-i", video, "-frames:v", "1", "-q:v", "3", out],
                       check=True, timeout=120)
        if os.path.exists(out) and os.path.getsize(out) > 0:
            return out
    except (OSError, subprocess.SubprocessError):
        pass
    from PIL import Image
    Image.new("RGB", (1920, 1080)).save(out, "JPEG")
    return out


def layout_of(deck, number):
    return [r["target"] for r in deck.rels(deck.slides[number - 1]).values() if r["type"].endswith("/slideLayout")][0]


def parse_range(spec, total):
    if spec == "all":
        return list(range(1, total + 1))
    out = []
    for part in spec.split(","):
        a, _, c = part.partition("-")
        out += list(range(int(a), int(c or a) + 1))
    return out


def main(recipe_path):
    root = os.getcwd()
    rc = json.load(open(recipe_path, encoding="utf-8"))
    bld = Builder(rc["base"])
    bld.setup_base()
    decks = {"base": bld.base}
    for k, p in rc.get("decks", {}).items():
        decks[k] = Pkg(p)
    pdf_layout = rc.get("pdf_layout", None)  # ["base", 111] → 借用該頁的版面配置
    tmpdir = tempfile.mkdtemp()
    for src_key, spec, *rest in rc["slides"]:
        options = rest[0] if rest and isinstance(rest[0], dict) else {}
        if src_key.startswith("video:"):
            code = src_key[6:]
            video = rc["videos"][code]
            lay = pdf_layout if pdf_layout and pdf_layout[0] in decks else ["base", 1]
            poster = video_poster(video, os.path.join(tmpdir, f"{code}_poster"))
            bld.add_video_slide(video, poster, decks[lay[0]], layout_of(decks[lay[0]], lay[1]))
            print(f"  {src_key:12s} {spec:10s} → 1 頁（影片 {os.path.getsize(video) / 1e6:.1f} MB）")
            continue
        if src_key.startswith("pdf:"):
            pdf = rc["pdfs"][src_key[4:]]
            pages = int(re.search(r"Pages:\s+(\d+)", subprocess.run(["pdfinfo", pdf], capture_output=True, text=True).stdout).group(1))
            ls = decks[pdf_layout[0]]
            lay_part = [r["target"] for r in ls.rels(ls.slides[pdf_layout[1] - 1]).values() if r["type"].endswith("/slideLayout")][0]
            for pg in parse_range(spec, pages):
                stem = os.path.join(tmpdir, f"{src_key[4:]}_p{pg:02d}")
                subprocess.run(["pdftoppm", "-jpeg", "-jpegopt", "quality=90", "-f", str(pg), "-l", str(pg),
                                "-scale-to-x", "2560", "-scale-to-y", "1440", "-singlefile", pdf, stem], check=True)
                bld.add_image_slide(stem + ".jpg", ls, lay_part)
            print(f"  {src_key:12s} {spec:10s} → {len(parse_range(spec, pages))} 頁（PDF 轉圖）")
            continue
        src = decks[src_key]
        nums = parse_range(spec, len(src.slides))
        replace = options.get("replace") or None
        replaced = sum(bld.add_slide(src, src.slides[n - 1], replace) for n in nums)
        f = bld.base.cx / src.cx
        print(f"  {src_key:12s} {spec:10s} → {len(nums)} 頁" + (f"（縮放 ×{f:.2f}）" if abs(f - 1) > 1e-6 else "")
              + (f"（取代文字 {replaced} 處）" if replace else ""))
    os.makedirs(os.path.dirname(rc["output"]), exist_ok=True)
    bld.finish(rc["output"])
    print(f"\n完成：{rc['output']}  共 {len(bld.slides)} 頁，母片 {len(bld.masters)} 個，"
          f"版面配置 {sum(len(v) for v in bld.master_layouts.values())} 個，"
          f"{os.path.getsize(rc['output']) / 1e6:.1f} MB")


if __name__ == "__main__":
    main(sys.argv[1])
