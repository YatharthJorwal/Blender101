# Sound and beat timing for reveals

Sound is half of why a reveal feels expensive. Build the cue sheet from the beats in `render(t)`, not from taste.

| Visual event | Sound | Timing |
|---|---|---|
| Whole film | `drone(DUR, 55)` low bed, dry (`reverb=False`) | 0 → end |
| Emissive part flickers on | `blip()` per flicker step, amplitude follows the flicker | on each step |
| Light sweep reveals the body | `riser(2.1)` that ENDS on the hit; `shimmer()` during the sweep | riser starts ~2 s before the hit |
| Kicker / first text lands | `impact()` | exactly on the wipe start |
| Each text wipe | `whoosh(0.5)`, slightly before the wipe, alternate pan ±0.2 | 0.1-0.3 s early |
| Wordmark lands | smaller `impact(1.8)` | on the wipe |
| Second glint | `shimmer(1.4)` | on the sweep |
| CTA | `ping(1760, 1.8)` | on the wipe |
| Under the reveal | `pad()` airy chord | from the first hit, out by the end |

Rules: nothing louder than the first hit; reverb glues (0.22 wet), but keep sub-bass dry; hits land ON the visual frame, risers and whooshes lead it. Peak ends at -1.5 dBFS through a soft limiter.

You can't listen in this environment. Verify only levels (`volumedetect`), and tell the user the track is procedural and unheard. If they have a licensed track, mux it with `-map 1:a` and shift the visual beats to its hits instead.

# Timeline used by both templates (14 s)

0.0-1.5 atmosphere rises (beams, pool, dust) · 0.4-1.7 emissive ignition · 1.5-3.4 sweep reveal · 3.4 hit + kicker · 4.1-5.5 feature line · 6.7-7.3 clear · 7.4-8.8 wordmark · 8.5-10.8 tagline · 8.2-9.4 second glint · 10.6-12.4 what-it-does + CTA · 13.2-14 fade out. Hold the CTA at least 1 s.
