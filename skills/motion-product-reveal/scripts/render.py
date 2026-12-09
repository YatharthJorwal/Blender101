#!/usr/bin/env python3
"""Render a motion.js HTML piece to MP4 (or preview stills).

  # 1) Look at a few stills first (cheap) — pick the busiest moments
  python render.py piece.html --stills 0.5,3,6.5 --outdir stills/

  # 2) Full render
  python render.py piece.html --out piece.mp4

  # Re-render only one scene's time range (same settings so it can be re-joined)
  python render.py piece.html --out scene2.mp4 --start 4 --end 8

Frames are screenshotted at exact times via window.seek(t) and piped straight
into one ffmpeg process, so there is a single encode (no PNG-per-frame on disk).
The file is written to a temporary .mp4 name and renamed only if ffmpeg exits 0,
so a stopped render never leaves a short file that looks finished.
"""
import argparse, os, subprocess, sys
from pathlib import Path
from playwright.sync_api import sync_playwright

CHROME = next((p for p in ("/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser") if os.path.exists(p)), None)

ap = argparse.ArgumentParser()
ap.add_argument("html")
ap.add_argument("--out", default="out.mp4")
ap.add_argument("--fps", type=int, default=30)
ap.add_argument("--width", type=int, default=1920)
ap.add_argument("--height", type=int, default=1080)
ap.add_argument("--start", type=float, default=0.0)
ap.add_argument("--end", type=float, default=None)
ap.add_argument("--crf", type=int, default=18)
ap.add_argument("--stills", help="comma-separated times in seconds; writes JPEGs instead of a video")
ap.add_argument("--outdir", default="stills")
a = ap.parse_args()

url = Path(a.html).resolve().as_uri() + "?render=1"
with sync_playwright() as p:
    launch = dict(args=["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--force-device-scale-factor=1", "--hide-scrollbars"])
    if CHROME:
        launch["executable_path"] = CHROME
    browser = p.chromium.launch(**launch)
    page = browser.new_page(viewport={"width": a.width, "height": a.height})
    page.on("pageerror", lambda e: print("PAGE ERROR:", e, file=sys.stderr))
    page.on("console", lambda m: m.type == "error" and print("CONSOLE ERROR:", m.text, file=sys.stderr))
    page.goto(url)
    page.wait_for_function("window.__motionReady === true", timeout=180000)
    duration = page.evaluate("window.__duration")

    if a.stills:
        os.makedirs(a.outdir, exist_ok=True)
        for s in a.stills.split(","):
            t = float(s)
            page.evaluate(f"window.seek({t})")
            f = os.path.join(a.outdir, f"t{t:06.2f}.jpg")
            page.screenshot(path=f, type="jpeg", quality=92)
            print(f)
        browser.close(); sys.exit(0)

    end = min(a.end if a.end is not None else duration, duration)
    n = max(1, round((end - a.start) * a.fps))
    out = Path(a.out)
    tmp = out.with_name(out.stem + ".part.mp4")
    ff = subprocess.Popen(
        ["ffmpeg", "-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", str(a.fps), "-c:v", "mjpeg", "-i", "-",
         "-c:v", "libx264", "-crf", str(a.crf), "-preset", "veryfast", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(tmp)],
        stdin=subprocess.PIPE)
    try:
        for i in range(n):
            page.evaluate(f"window.seek({a.start + i / a.fps})")
            ff.stdin.write(page.screenshot(type="jpeg", quality=92))
            if i % (a.fps * 2) == 0:
                print(f"\r{i}/{n} frames", end="", file=sys.stderr, flush=True)
        ff.stdin.close()
        code = ff.wait()
    except BrokenPipeError:
        code = ff.wait() or 1
    browser.close()
    if code == 0:
        os.replace(tmp, out); print(f"\nwrote {out} ({n} frames, {n / a.fps:.1f}s)", file=sys.stderr)
    else:
        sys.exit("ffmpeg failed; partial file left at " + str(tmp))
