#!/usr/bin/env python3
"""列出 pptx 每頁的版面、圖片/影片數、隱藏頁、文字與講者備註（只用 Python 內建模組）。
用法：python3 scripts/extract_text.py 檔案.pptx"""
import sys, zipfile, re, posixpath
from xml.dom import minidom
def rels(z, part):
    d, b = posixpath.split(part)
    rp = f"{d}/_rels/{b}.rels"
    out = {}
    if rp in z.namelist():
        for r in minidom.parseString(z.read(rp)).getElementsByTagName("Relationship"):
            out[r.getAttribute("Id")] = (r.getAttribute("Type").split("/")[-1], posixpath.normpath(posixpath.join(d, r.getAttribute("Target"))), r.getAttribute("TargetMode"))
    return out
def texts(xml):
    dom = minidom.parseString(xml)
    paras = []
    for p in dom.getElementsByTagName("a:p"):
        t = "".join(n.firstChild.data for n in p.getElementsByTagName("a:t") if n.firstChild)
        if t.strip(): paras.append(t.strip())
    return paras
f = sys.argv[1]
z = zipfile.ZipFile(f)
pres = minidom.parseString(z.read("ppt/presentation.xml"))
pr = rels(z, "ppt/presentation.xml")
sz = pres.getElementsByTagName("p:sldSz")[0]
print(f"# {f}\nsize: {int(sz.getAttribute('cx'))/914400:.2f}x{int(sz.getAttribute('cy'))/914400:.2f}in")
ids = pres.getElementsByTagName("p:sldId")
print(f"slides: {len(ids)}")
# sections
for s in pres.getElementsByTagName("p14:section"):
    print("section:", s.getAttribute("name"), len(s.getElementsByTagName("p14:sldId")))
for i, s in enumerate(ids, 1):
    part = pr[s.getAttribute("r:id")][1]
    sr = rels(z, part)
    xml = z.read(part)
    hidden = b'show="0"' in xml[:500]
    media = [v[1].split("/")[-1] for v in sr.values() if v[0] in ("image","video","media","audio")]
    vids = [m for m in media if re.search(r"\.(mp4|mov|m4v|wmv|avi)$", m, re.I)]
    layout = [v[1] for v in sr.values() if v[0]=="slideLayout"]
    lname = ""
    if layout:
        m = re.search(rb'<p:cSld name="([^"]*)"', z.read(layout[0])); lname = m.group(1).decode() if m else ""
    links = [v[1] for v in sr.values() if v[2]=="External"]
    t = texts(xml)
    notes = [v[1] for v in sr.values() if v[0]=="notesSlide"]
    nt = texts(z.read(notes[0])) if notes else []
    nt = [x for x in nt if not x.isdigit()]
    print(f"\n## S{i} [{part.split('/')[-1]}]{' HIDDEN' if hidden else ''} layout={lname} imgs={len(media)-len(vids)} vids={len(vids)}{' links='+str(links) if links else ''}")
    for x in t: print("  ", x[:200])
    if nt: print("   NOTES:", " / ".join(nt)[:300])
