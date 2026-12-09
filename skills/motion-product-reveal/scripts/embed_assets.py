#!/usr/bin/env python3
"""Pack product assets into assets.js so the piece loads them without a server.

  python embed_assets.py assets.js product=photo.png model=product.glb fontHead=Syne-800.woff2 \
         [--max 2000] [--no-trim] [--upscale 3] [--glow product]

  --upscale N  enlarge small images N× (Lanczos + sharpen) so a 400px render survives 1080p
  --glow NAME  also emit NAME_glow: just the emissive (bright, saturated) pixels of image NAME, for a pulsing additive layer

Produces `window.ASSETS = { product: "data:image/png;base64,...", ... }`; the piece reads ASSETS.product etc.
- PNG with transparency: auto-cropped to the visible pixels (so the product's bottom edge sits exactly on the floor)
  and downscaled so the longest side is <= --max (default 2000px). Use --no-trim to keep the canvas as is.
- JPG/WebP/GLB/GLTF: embedded as-is (a flat JPG has a background; cut the product out first, see SKILL.md).
Why a data URI: Chrome refuses to upload file:// images to WebGL, and a single self-contained file is also what
the live/standalone version needs.
"""
import base64, io, json, mimetypes, sys
from pathlib import Path

flags = sys.argv[1:]
def opt(name, default):
    """--name VALUE → VALUE (removed from the positional args)"""
    if name in flags:
        v = flags[flags.index(name) + 1]; flags.remove(name); flags.remove(v); return v
    return default
maxpx = int(opt("--max", 2000))
upscale = float(opt("--upscale", 1))        # Lanczos + light sharpen; use 2-3 for small source images
glow_of = opt("--glow", None)               # name of a PNG asset: also writes <name>_glow = only its bright, saturated (emissive) pixels
trim = "--no-trim" not in flags
args = [a for a in flags if not a.startswith("--")]
if len(args) < 2:
    sys.exit(__doc__)

out, pairs = Path(args[0]), args[1:]
assets, total = {}, 0
for p in pairs:
    name, _, path = p.partition("=")
    f = Path(path)
    if not name or not f.exists():
        sys.exit(f"bad asset spec '{p}' (expected name=path to an existing file)")
    ext = f.suffix.lower()
    if ext == ".png" or (ext in (".webp",) and trim):
        from PIL import Image, ImageFilter
        im = Image.open(f).convert("RGBA")
        note = ""
        if trim:
            box = im.getchannel("A").point(lambda v: 255 if v > 8 else 0).getbbox()
            if box:
                pad = int(0.01 * max(im.size))
                im = im.crop((max(0, box[0] - pad), max(0, box[1] - pad), min(im.width, box[2] + pad), min(im.height, box[3] + pad)))
                note = "trimmed"
            else:
                print(f"WARNING: {f.name} has no transparent pixels, so it is a flat photo and not a cutout")
        if upscale != 1:
            im = im.resize((round(im.width * upscale), round(im.height * upscale)), Image.LANCZOS).filter(ImageFilter.UnsharpMask(radius=2, percent=60, threshold=2)); note += f" upscaled x{upscale:g}"
        if max(im.size) > maxpx:
            k = maxpx / max(im.size); im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS); note += " downscaled"
        buf = io.BytesIO(); im.save(buf, "PNG", optimize=True); data, mime = buf.getvalue(), "image/png"
        print(f"{name}: {im.width}x{im.height} {note.strip()}")
        if glow_of == name:
            # Emissive pixels (LED strips, screens, neon): bright AND saturated. Computed from the FINAL image so the layer
            # lines up pixel-for-pixel; the piece draws it additively on top and pulses it, and bloom does the rest.
            import numpy as np
            a = np.asarray(im).astype(float); rgb, al = a[..., :3], a[..., 3] / 255
            mx, mn = rgb.max(-1), rgb.min(-1); sat = (mx - mn) / np.maximum(mx, 1)
            m = ((mx > 150) & (sat > 0.28) & (al > 0.5))          # bright + coloured; low sat cutoff keeps a LED line's whitish core
            # keep only the dominant hue (the LED's colour), so e.g. a gold sensor dot is not lit up with the LED
            hsv = np.asarray(Image.fromarray(np.asarray(im)[..., :3]).convert("HSV")).astype(float)
            ang = hsv[..., 0] / 255 * 2 * np.pi
            if m.any():
                mean = np.arctan2((np.sin(ang) * m).sum(), (np.cos(ang) * m).sum())
                m &= np.abs(np.angle(np.exp(1j * (ang - mean)))) < np.radians(40)
            # closing fills hollow cores (a near-white LED centre is not "saturated" but belongs to the LED)
            mi = Image.fromarray((m * 255).astype("uint8")).filter(ImageFilter.MaxFilter(7)).filter(ImageFilter.MinFilter(7))
            m = (np.asarray(mi) > 127).astype(float)
            mi = Image.fromarray((m * 255).astype("uint8")).filter(ImageFilter.GaussianBlur(0.8))
            m = np.asarray(mi).astype(float) / 255
            g = np.dstack([rgb, m * 255]).astype("uint8"); gb = io.BytesIO(); Image.fromarray(g, "RGBA").save(gb, "PNG", optimize=True)
            assets[name + "_glow"] = "data:image/png;base64," + base64.b64encode(gb.getvalue()).decode()
            print(f"{name}_glow: {int((m > 0.5).sum())} emissive px ({100 * (m > 0.5).mean():.2f}% of image)")
    else:
        data = f.read_bytes()
        mime = {".glb": "model/gltf-binary", ".gltf": "model/gltf+json", ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf", ".otf": "font/otf"}.get(ext) or mimetypes.guess_type(f.name)[0] or "application/octet-stream"
        print(f"{name}: {f.name} ({len(data) // 1024} KB)")
    assets[name] = f"data:{mime};base64," + base64.b64encode(data).decode()
    total += len(data)

out.write_text("window.ASSETS = " + json.dumps(assets) + ";\n")
print(f"wrote {out} ({out.stat().st_size / 1048576:.1f} MB)")
if out.stat().st_size > 12 * 1048576:
    print("WARNING: large. The standalone live version must stay under ~16 MB; lower --max or compress the model")
