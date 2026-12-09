#!/usr/bin/env python3
"""Inline every local <script src="..."></script> into ONE self-contained .html file.

  python inline.py piece.html piece.standalone.html

Looks for each script next to the piece first, then next to this script (so motion.js,
three-bundle.js, reveal.js, assets.js all work). Needed for the live version: a published
page or an emailed file can't load sibling files. render.py works on either form.
"""
import re, sys
from pathlib import Path

src, dst = Path(sys.argv[1]), Path(sys.argv[2])
html = src.read_text()
here = Path(__file__).parent

def sub(m):
    name = m.group(1)
    if re.match(r"^(https?:)?//", name):
        return m.group(0)                       # leave remote scripts alone
    for base in (src.parent, here):
        f = base / name
        if f.exists():
            js = f.read_text().replace("</script", "<\\/script")
            return "<script>\n" + js + "\n</script>"
    sys.exit(f"cannot find {name} next to {src} or {here}")

out, n = re.subn(r'<script src="([^"]+)"></script>', sub, html)
if n == 0:
    sys.exit("no <script src=...> tags found")
dst.write_text(out)
size = len(out) / 1048576
print(f"wrote {dst} ({size:.1f} MB, {n} scripts inlined)")
if size > 15:
    print("WARNING: over ~16 MB — too big to publish as an artifact; compress the images/model")
