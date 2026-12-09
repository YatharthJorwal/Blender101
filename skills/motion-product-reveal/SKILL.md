---
name: motion-product-reveal
description: Make cinematic 3D product-reveal videos (a product emerging from darkness with light sweeps, glow, reflections, camera moves, 3D title cards and synthesized sound) from a product photo/cutout PNG or a GLB model, delivered as an MP4 plus a live scrubbable HTML version. Use whenever the user wants a product reveal, launch/teaser video, hardware or device hero shot, "Apple-style" reveal, a 3D/cinematic promo for a product, or a brand reveal, even if they only say "make a video for my product".
---

# Motion product reveal (cinematic 3D)

You are acting as a motion designer + lighting director. The output is a 10–15s film in which a real product appears out of darkness: a light ignites, a sweep reveals the body, the camera drifts, 3D titles land with sound hits on the beats. The same HTML plays live in the browser and renders frame-exact to MP4.

**Architecture:** one pure function `render(t)` drives a Three.js scene (WebGL runs on software GL in headless Chrome, ~1 s/frame at 1080p, no GPU needed). Post chain: bloom → ACES tone-map → "finish" pass (chromatic aberration, vignette, 24 fps-stepped film grain, fade). No CSS animation, no `Date.now`, no `Math.random` (use `M.rand(seed)`), so renders are deterministic and re-renderable per range.

## Two asset paths: pick one

| User supplies | Path | Template |
|---|---|---|
| PNG with transparent background (or a photo you can get cut out) | **Cutout**: the product is a lit billboard with a light sweep, reflection and optional emissive glow layer. Best for hardware shot flat-on or at a fixed angle, and the safest path. | `assets/template-cutout.html` |
| GLB/GLTF 3D model | **Model**: real 3D, turntable, rim/key lights ramping up. Quality depends on the model; run a still before promising anything. | `assets/template-model.html` |

If the image is a flat photo **with** a background, say so and ask for a transparent PNG (or a GLB). Do not fake a cutout by hand. If the user gives only a product description and no asset, ask for one; the placeholders in `assets/placeholder/` are for testing the skill only and must never appear in a deliverable.

## Workflow

1. **Intake.** Product asset (above), the product's own copy (read their site/README for the real name, tagline, 3 features, URL; **never invent claims, specs or numbers**), brand colours and fonts (read the site's CSS), length (default 14s), aspect (default 16:9, 1920×1080). Ask at most one short question if something is truly missing; otherwise carry on and say what you assumed.
2. **Work in a fresh folder, and keep the user's assets out of the skill folder.** Copy next to the piece: `scripts/motion.js`, `scripts/three-bundle.js`, `scripts/reveal.js`, `scripts/render.py`, `scripts/embed_assets.py`, `scripts/inline.py`, `scripts/sfx.py`, plus the template as `piece.html` (and `assets/template-audio.py` for sound).
3. **Pack assets** into `assets.js` (Chrome can't upload `file://` images to WebGL, and the live version needs one self-contained file):
   ```
   python embed_assets.py assets.js product=product.png [fontHead=Head.woff2 fontBody=Body.woff2] [--upscale 3] [--glow product]
   python embed_assets.py assets.js model=product.glb fontHead=... fontBody=...
   ```
   - `--upscale N` (Lanczos + sharpen) for small sources: a 500 px PNG needs ×3 to survive 1080p. PNGs are auto-trimmed to their visible pixels so the product's edge sits where you expect.
   - `--glow product` also writes `product_glow`: only the emissive pixels (LED strip, screen, neon: bright + saturated, dominant hue only). The template draws it additively and pulses it; bloom does the rest. Check the printed pixel count; 0 means the product has no emissive part, and the template simply skips the layer.
   - Fonts: Google fonts come from npm (`npm i @fontsource/<name>` → `files/<name>-latin-800-normal.woff2`). Name them `fontHead` / `fontBody` and the templates load them; otherwise they fall back to Inter/system.
4. **Edit the `EDIT THESE` block** (copy, colours, `PRODUCT_H`, for cutout `SWEEP`). Don't restructure `render(t)` until you've seen stills. The timing in the templates is deliberate: atmosphere first (0–1.5s), emissive ignition (0.4–1.7), sweep reveal (1.5–3.4), hit + kicker (3.4), feature line, wordmark beat (7.4), what-it-does + CTA (10.6–12.4), fade (13.2).
5. **Look before you render.** `python render.py piece.html --stills 0.9,2.4,3.8,5.0,8.6,12.2 --outdir stills/` (~10 s), then **view the JPEGs**. Checklist below. Fix, re-run stills. Stills cost seconds; a render costs minutes.
6. **Render in the foreground, in two halves in parallel** (background jobs are killed when the reply ends; each command has a 10-minute cap):
   ```
   python render.py piece.html --out a.mp4 --start 0 --end 7 &  python render.py piece.html --out b.mp4 --start 7 --end 14 &  wait
   printf "file 'a.mp4'\nfile 'b.mp4'\n" > list.txt && ffmpeg -y -f concat -safe 0 -i list.txt -c copy silent.mp4
   ```
   A 14s/30fps piece is 420 frames ≈ 4 min in two halves. Halves join frame-exactly (verify one frame either side of the seam). To change one moment afterwards, re-render just that range and re-concat.
7. **Sound.** Copy `assets/template-audio.py`, retime every cue to the beats in your `render(t)`, run it for `audio.wav`, then mux without re-encoding video:
   `ffmpeg -y -i silent.mp4 -i audio.wav -map 0:v -map 1:a -c:v copy -c:a aac -b:a 192k -shortest final.mp4`
   The sound is **procedural** (numpy: drone, riser, impact, whoosh, ping, shimmer, reverb). It cannot be auditioned here: check levels with `ffmpeg -i final.mp4 -af volumedetect -f null -` (peak ≈ −1.5 dBFS; do not use `ebur128`, its output floods the log) and tell the user it's synthesized and unheard, and to swap in a licensed track if they prefer one (`-map 1:a` with their file instead).
8. **Deliver both:** MP4 via `SendUserFile` (`display: "render"`). Live version: `python inline.py piece.html piece.standalone.html` (warns if >15 MB; the page limit is 16 MB), load the `artifact-design` skill, publish the standalone file with the Artifact tool as a hand-built page (there is no motion artifact type). Then 1–2 lines on what the film contains, one concrete next step (vertical 9:16 cut, different palette, copy change).

## Rules that make it look expensive

- **Only things deliberately above 1.0 bloom.** Bloom threshold is 1.0; resting art and text must sit below it (`tint` ≈ #c9d2f5 on text, product `bright` 1). Pulses/sweeps go above it for a moment. A white haze around anything at rest means something is over 1.0: lower its `tint`/`bright`, lights, or `sweepI`.
- **`SWEEP` / `sweepI`:** ~3 for dark products (black ring), ~0.8 for pale/white ones. A pale product with a dark-product sweep blows out for half a second.
- **Never put text over the product.** Wordmark/kicker go above (y ≈ 3.5), feature/CTA line below (y ≈ −0.5, in front of the reflection). The camera frame is y ≈ −0.9…4.1 at the default distance.
- **Safe margins and fringing:** keep text within ~10% of the frame edge; chromatic aberration (0.0025) fringes anything near the edges. Keep wide lines to ≤ ~70 characters.
- **Lights ramp from zero** (model path): rim first for the silhouette, then key/environment. Keep intensities modest; a pale surface lit above 1.0 hazes.
- **Few, long camera moves** (3–4 keys in 14s). More looks nervous. `shake` ≤ 0.012.
- **Floors:** `fog` on the stage + a big ground disc melts the horizon; a small ground disc shows a hard edge.
- **One beat, one idea, ≤ 7 words**; hold the CTA ≥ 1s; every beat gets a sound that starts slightly before it lands and a hit on it.
- **Honest copy:** all on-screen text comes from the user's site/brief. No invented stats, awards, prices.
- **A product with nothing emissive** has a dark first 1.5s (just atmosphere rising). That's intended; if it feels slow, start the sweep earlier (`wipe`/`sweep` windows).

## Stills checklist (view each one)

- Product fully readable at its hero moment; nothing blown out into a white haze.
- Text readable, not overlapped by the product or its reflection, not near the frame edge, no colour fringing.
- Light sweep visible but brief; the emissive part is coloured, not white.
- Floor has no hard horizon; reflections are subtle (opacity ≲ 0.3).
- Seam frames (halves join) continuous; `ffprobe` shows 1920×1080, 30 fps, expected frame count and duration.

## API cheat-sheet (`scripts/reveal.js`, global `R`; also needs `M` from motion.js and `THREE`/`T` from three-bundle.js)

```
R.loadTexture(src) · R.loadGLB(src) · R.loadFont(family, src, weight)         // async; await inside `ready`, pass `ready` to M.init
R.stage({bg, fov, exposure, bloom, bloomRadius, bloomThreshold, vignette, grain, aberration, msaa, fog})   // → {scene,camera,render(t,fade),…}
R.studio(st, {env, key, keyI, rim, rimI})                                       // lights + environment for GLB models
R.model(src, {height})                                                          // GLB, centred, on the floor, scaled to height
R.cutout(tex, {height, y, additive}) → mesh.set({opacity, wipe, axis, soft, sweep, sweepW, sweepI, mirror, fadeLen, bright, tint})
R.reflection(mesh, {opacity, fade}) → call .follow() each frame after moving mesh
R.text(strOrRuns, {px, weight, family, color, tracking, height})                // runs: [["Echo","#e4e8fb"],["Bridge","#5b9dff"]]
R.dust({count, box, color, height}) · R.beam({color,width,length}) · R.pool({color,radius})   // atmosphere: call .u(t, opacity) each frame
R.camera(keys, {shake}) → cam(st.camera, t)                                     // keys: [{t,pos,look,fov,ease}]
```
`wipe` reveals left→right (`axis:0`) or bottom→top (`axis:1`) with a soft edge; `sweep` moves a light band across (−0.4…1.4); `bright` > 1 glows.

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| Blank/black stills, console error about WebGL | Chrome needs the swiftshader flags (already in `render.py`); don't open the page from a different tool. ES modules don't load from `file://`, which is why Three.js is a pre-bundled IIFE. |
| Texture is black or throws | Image not embedded as a data URI; run `embed_assets.py`. |
| White fog around text/product | Something > 1.0 at rest (see rules), or `bloomThreshold` lowered. |
| Fuzzy/low-res product | Source too small: `--upscale 3`. Cutout path can't invent detail; for a hero close-up ask for a bigger image. |
| Text rendered in the wrong font | `R.loadFont` must be awaited **before** `R.text` runs. |
| First render times out waiting for the page | Cold start; re-run (it takes ~10 s warm). |
| Render killed mid-way | It was run in the background. Re-run in the foreground, in halves. |
| Hard horizon / grey floor (model) | Increase stage `fog`, enlarge the ground, darken its colour. |
| Rebuild `three-bundle.js` | `scripts/entry.js`: `npm i three esbuild && npx esbuild entry.js --bundle --format=iife --minify --outfile=three-bundle.js` |

## Limits (be straight with the user)

Software WebGL: great for one product with glow/reflection/particles, not for heavy scenes or physically-based ray tracing. The cutout path is a billboard with a believable sweep, not a 3D turntable; for true rotation use a GLB. Sound is synthesized and unheard until the user listens. No voice-over (no TTS here); if they supply narration or music, mux it instead and retime the beats.
