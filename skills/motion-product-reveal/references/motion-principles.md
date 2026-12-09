# Motion principles (what separates "animated" from "professionally animated")

Read this once before designing. Each rule explains why, so you can break it on purpose.

## Timing and easing
- **Ease everything.** Linear motion looks mechanical. Use `outExpo`/`outCubic` for things *arriving* (fast start, soft landing), `inOutCubic` for things *travelling* between two resting points, `inQuad`-ish only for things leaving. Reserve `outBack` (overshoot) for playful emphasis — one or two moments per piece, not every element.
- **Arrive fast, leave faster.** Entrances 0.5–0.8s, exits 0.3–0.4s. Viewers read what is on screen; they don't need to watch it depart.
- **Stagger, don't sync.** Offsetting siblings by 0.05–0.15s (characters ~0.03–0.06s) reads as intentional choreography. Everything moving at once reads as a slideshow transition.
- **Overlap scenes.** Start the next scene's entrance while the previous exit finishes (~0.2–0.3s overlap). Hard cuts between fully empty frames feel like dead air.
- **Hold.** After a key element lands, give it 1–1.5s of stillness before anything else moves. Motion has meaning only against stillness.

## Hierarchy
- One hero per moment. Whatever is biggest/brightest/moving is what the viewer reads; make sure that's the point of the beat.
- Dim or shrink what is no longer the point instead of removing it abruptly.
- Text: ≥ 48px for anything meant to be read at 1920×1080 (≥ 64px for 1080×1920 vertical). Max ~7 words per beat for narration-paced video.

## Secondary motion (the "expensive" feel)
- Add a little **depth** to entrances: translate 30–60px + fade, optionally 8–12px blur that resolves to 0.
- Add **anticipation/settle** to dragged or bouncing objects (lift scale 1.05 + slight rotation, then settle).
- Add a slow, almost-imperceptible **drift** (1–2% scale or 10–20px over the scene) to static layouts so held frames never feel frozen. Drive it from `t`, e.g. `s: 1 + 0.015 * (t - sceneStart)`.

## Colour and type
- 1 background, 1 ink colour, 1 accent, 1 muted. A second accent only for data series.
- One typeface family, 2–3 weights. Tighten tracking on large headlines (`letter-spacing: -0.03em`); loosen slightly on small caps.
- Contrast ≥ 4.5:1 for body text. Don't put accent-on-accent.

## Determinism rules (so the video renders frame-perfect)
- `render(t)` must be a pure function of `t`. No CSS `transition`/`animation`, no `setTimeout`, no `Date.now()`, no `Math.random()` (use `M.rand(seed)`).
- Build DOM once at load; only change styles inside `render`. Creating elements per frame is slow and breaks stagger state.
- Set every animated property from `t` on every call — never "only when changed" — because the renderer may seek backwards (scrubbing, scene re-render).
- Fonts: the sandbox has no internet for web fonts. Installed and safe: **Inter**, DejaVu Sans/Serif, Carlito, Caladea. Use `font-family: Inter, system-ui, sans-serif`. Check with `fc-list : family` before using anything else.
