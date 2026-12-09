#!/usr/bin/env python3
"""sfx.py — tiny procedural sound-design kit (numpy only) for motion pieces.

Build a cue sheet that mirrors the timings in render(t), mix it, mux it onto the silent MP4:

    from sfx import Mix, drone, riser, impact, whoosh, blip, pad, shimmer, ping
    m = Mix(duration=14)
    m.add(0.0, drone(14), gain=0.5)
    m.add(1.3, riser(2.1), gain=0.7)            # builds up to...
    m.add(3.4, impact(), gain=1.0)              # ...the hit when the reveal lands
    m.add(7.4, whoosh(0.5), gain=0.4, pan=-0.3)
    m.write("audio.wav", reverb=0.22)           # normalised to -1.5 dBFS with a soft limiter

    ffmpeg -i silent.mp4 -i audio.wav -map 0:v -map 1:a -c:v copy -c:a aac -b:a 192k -shortest final.mp4

Design rules baked in (what separates "cinematic" from "stock whoosh"): every visual event gets a sound that
starts slightly BEFORE the visual lands (riser/whoosh) and a hit ON it; a continuous low bed carries the
silence between events; reverb glues everything; nothing is louder than the hit. All of it is synthesised,
so there are no licensing issues, but it is also not music; if the user supplies a track, mix that instead.
Cannot be auditioned here: check levels with `ffmpeg -i f.mp4 -af volumedetect -f null -` and ask the user to listen.
"""
import wave
import numpy as np

SR = 44100
_rng = lambda seed: np.random.default_rng(seed)
_t = lambda d: np.arange(int(d * SR)) / SR


def _fade(x, a=0.01, r=0.05):
    n = len(x); ia, ir = max(1, int(a * SR)), max(1, int(r * SR))
    e = np.ones(n); e[:ia] = np.linspace(0, 1, ia); e[-ir:] = np.minimum(e[-ir:], np.linspace(1, 0, ir))
    return x * e


def _band(x, lo=None, hi=None):
    """FFT band-pass (smooth edges) — fast and click-free for noise shaping."""
    X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR); g = np.ones_like(f)
    if lo: g *= 1 / (1 + (lo / np.maximum(f, 1e-3)) ** 4)
    if hi: g *= 1 / (1 + (f / hi) ** 4)
    return np.fft.irfft(X * g, len(x))


def noise(d, seed=1):
    return _rng(seed).standard_normal(int(d * SR))


def drone(d, f=55.0, seed=3):
    """Low evolving bed: stacked detuned sines + a breath of filtered noise. Fades in 2 s, out 1.5 s."""
    t = _t(d); x = np.zeros_like(t)
    for k, (m, a) in enumerate([(1, 1.0), (1.5, 0.55), (2, 0.35), (3.01, 0.15)]):
        lfo = 1 + 0.004 * np.sin(2 * np.pi * (0.07 + 0.03 * k) * t + k)
        x += a * np.sin(2 * np.pi * f * m * lfo * t + k)
    x += 0.25 * _band(noise(d, seed), 60, 400) / 3
    return _fade(x / 2.2, 2.0, 1.5)


def pad(d, root=110.0, seed=5):
    """Airy minor-9 chord pad for the 'reveal' section."""
    t = _t(d); x = np.zeros_like(t)
    for k, r in enumerate([1, 1.5, 2, 2.378, 3, 3.564]):   # root, 5th, oct, m3, 5th+oct, m7
        x += np.sin(2 * np.pi * root * r * t * (1 + 0.002 * np.sin(0.3 * t + k)) + k * 1.7) / (1 + 0.4 * k)
    return _fade(x / 3.0, 2.5, 2.0)


def riser(d, f0=180.0, f1=2600.0, seed=7):
    """Rising tone + noise swell that accelerates to its end. Place so it ENDS on the visual hit."""
    t = _t(d); u = t / d
    f = f0 * (f1 / f0) ** u
    ph = 2 * np.pi * np.cumsum(f) / SR
    tone = np.sin(ph) + 0.5 * np.sin(ph * 2.01)
    air = _band(noise(d, seed), 800, 9000)
    env = u ** 2.2
    return _fade((0.55 * tone + 0.9 * air) * env, 0.02, 0.04) * 0.8


def impact(d=2.6, seed=9):
    """Sub boom (pitch-dropping sine) + low thud noise + a short bright crack and a long tail."""
    t = _t(d)
    f = 42 + 70 * np.exp(-t * 9)
    boom = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 1.5)
    thud = _band(noise(d, seed), None, 260) * np.exp(-t * 6) * 3
    crack = _band(noise(d, seed + 1), 2500, 12000) * np.exp(-t * 28) * 0.6
    tail = _band(noise(d, seed + 2), 150, 1800) * np.exp(-t * 2.2) * 0.25
    return _fade(boom + thud + crack + tail, 0.001, 0.2)


def whoosh(d=0.5, seed=11, lo=900, hi=5000):
    """Short filtered-noise pass with a rise-and-fall envelope."""
    t = _t(d); u = t / d
    env = np.sin(np.pi * u) ** 2 * (0.4 + 0.6 * u)
    return _fade(_band(noise(d, seed), lo, hi) * env, 0.01, 0.05) * 1.6


def blip(f=2200.0, d=0.06):
    t = _t(d); return _fade(np.sin(2 * np.pi * f * t) * np.exp(-t * 60), 0.0005, 0.01)


def ping(f=1760.0, d=1.6):
    """Soft bell: fundamental + inharmonic partials, long decay. Good for CTA / final tag."""
    t = _t(d); x = np.zeros_like(t)
    for m, a, dec in [(1, 1, 2.6), (2.76, 0.4, 3.5), (5.4, 0.2, 5.0)]:
        x += a * np.sin(2 * np.pi * f * m * t) * np.exp(-t * dec)
    return _fade(x, 0.002, 0.3) * 0.7


def shimmer(d=1.4, seed=13):
    """High sparkle wash for highlights / light sweeps."""
    t = _t(d); u = t / d
    return _fade(_band(noise(d, seed), 5000, 14000) * np.sin(np.pi * u) ** 2, 0.02, 0.1) * 0.9


class Mix:
    def __init__(self, duration):
        self.n = int(duration * SR); self.L = np.zeros(self.n); self.R = np.zeros(self.n); self.dry_only = np.zeros((2, self.n))

    def add(self, at, x, gain=1.0, pan=0.0, reverb=True):
        """at = seconds. pan -1..1. reverb=False keeps it dry (use for sub-bass so the tail stays clean)."""
        i = int(at * SR)
        if i >= self.n: return
        x = x[: self.n - i] * gain
        l, r = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)   # equal-power pan
        tgt = (self.L, self.R) if reverb else (self.dry_only[0], self.dry_only[1])
        tgt[0][i:i + len(x)] += x * l; tgt[1][i:i + len(x)] += x * r

    def write(self, path, reverb=0.22, rt=1.5, peak_db=-1.5):
        wet = []
        for ch, seed in ((self.L, 101), (self.R, 202)):
            n = int(rt * SR); t = np.arange(n) / SR
            ir = _band(_rng(seed).standard_normal(n), 200, 6000) * np.exp(-t * (6.9 / rt))   # ~60 dB decay in rt seconds
            ir[: int(0.012 * SR)] *= np.linspace(0, 1, int(0.012 * SR))
            N = 1 << int(np.ceil(np.log2(len(ch) + n)))
            w = np.fft.irfft(np.fft.rfft(ch, N) * np.fft.rfft(ir, N), N)[: len(ch)]
            wet.append(w * (reverb / np.sqrt(np.sum(ir ** 2) + 1e-9)) * 12)
        L = self.L + wet[0] + self.dry_only[0]; R = self.R + wet[1] + self.dry_only[1]
        st = np.stack([L, R], 1); peak = np.abs(st).max() + 1e-9
        st = np.tanh(st / peak * 1.25) / np.tanh(1.25)                 # soft limiter: peaks round off instead of clipping
        st *= 10 ** (peak_db / 20) / np.abs(st).max()
        pcm = (st * 32767).astype("<i2")
        with wave.open(path, "wb") as w:
            w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
        return path
