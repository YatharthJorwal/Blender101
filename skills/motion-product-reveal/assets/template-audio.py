"""Cue sheet for template-cutout.html — every time mirrors a beat in render(t). Edit alongside the piece, then:
    python template-audio.py            → audio.wav
    ffmpeg -i video_silent.mp4 -i audio.wav -map 0:v -map 1:a -c:v copy -c:a aac -b:a 192k -shortest final.mp4
(sfx.py lives in the skill's scripts/ folder: adjust the path or copy it next to this file.)"""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "scripts"))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sfx import *

DUR = 14
m = Mix(DUR)
m.add(0.0, drone(DUR, 55), gain=0.55, reverb=False)                 # low bed under everything
# 0.4–1.7  emissive part ignites alone in the dark: one tick per flicker step (amplitudes follow the flicker)
for tt, a in [(0.40, 0.25), (0.62, 0.45), (0.84, 0.18), (1.06, 0.55), (1.28, 0.3), (1.50, 0.7)]:
    m.add(tt, blip(2400 if a > 0.4 else 1800), gain=a, pan=0.1)
# 1.5–3.4  light sweep reveals the body: riser ENDS on the hit at 3.4, as the kicker starts
m.add(1.3, riser(2.1), gain=0.75)
m.add(2.6, shimmer(1.2), gain=0.35, pan=0.2)
m.add(3.4, impact(), gain=1.0, reverb=True)
m.add(2.5, pad(DUR - 2.5, 110), gain=0.28)                          # airy chord under the reveal
# copy beats: a soft whoosh slightly BEFORE each text wipe
for tt, pn, g in [(3.1, -0.2, 0.30), (4.0, 0.2, 0.25), (7.3, 0.0, 0.5), (8.4, 0.25, 0.28), (10.5, -0.2, 0.28), (11.3, 0.2, 0.25)]:
    m.add(tt, whoosh(0.5), gain=g, pan=pn)
m.add(7.5, impact(1.8), gain=0.55)                                  # wordmark lands: a smaller hit
m.add(8.2, shimmer(1.4), gain=0.35, pan=-0.2)                       # second glint across the product
m.add(12.0, ping(1760, 1.8), gain=0.4)                              # CTA lands
m.write("audio.wav", reverb=0.22)
print("wrote audio.wav")
