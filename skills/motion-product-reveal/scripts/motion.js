/* motion.js — tiny deterministic motion runtime.
 *
 * Contract: you write ONE pure function render(t) that positions everything for
 * time t (seconds). No CSS transitions/animations, no setTimeout, no Date.now().
 * Because the picture depends only on t, the same file plays live in a browser
 * AND renders frame-perfect to MP4 (scripts/render.py calls window.seek(t)).
 */
(function () {
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const lerp = (a, b, p) => a + (b - a) * p;

  const E = {
    linear: (t) => t,
    inQuad: (t) => t * t,
    outQuad: (t) => 1 - (1 - t) * (1 - t),
    outCubic: (t) => 1 - Math.pow(1 - t, 3),
    inOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
    outQuart: (t) => 1 - Math.pow(1 - t, 4),
    inOutQuart: (t) => (t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2),
    outExpo: (t) => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t)),
    outBack: (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
    outElastic: (t) => (t === 0 || t === 1 ? t : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1),
  };

  // prog(t, start, end, ease): 0→1 progress of an animation between two times.
  const prog = (t, a, b, ease = "outCubic") => E[ease](clamp((t - a) / (b - a)));

  // fade(t, inStart, inEnd, outStart, outEnd): opacity envelope for an element's lifetime.
  const fade = (t, a, b, c, d) => prog(t, a, b, "linear") * (c == null ? 1 : 1 - prog(t, c, d, "linear"));

  // set(el, {x,y,s,sx,sy,r,o,blur}) — one place that writes transform/opacity.
  const set = (el, p) => {
    if (!el) return;
    const x = p.x || 0, y = p.y || 0, r = p.r || 0;
    const sx = p.sx != null ? p.sx : p.s != null ? p.s : 1;
    const sy = p.sy != null ? p.sy : p.s != null ? p.s : 1;
    el.style.transform = `translate(${x}px,${y}px) rotate(${r}deg) scale(${sx},${sy})`;
    if (p.o != null) el.style.opacity = clamp(p.o);
    if (p.blur != null) el.style.filter = p.blur > 0.01 ? `blur(${p.blur}px)` : "none";
  };

  // Seeded random so "random" motion is identical on every frame and every render.
  const rand = (seed) => { const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

  // splitChars(el): wrap each character in a span (returns the spans). Spaces become non-breaking.
  const splitChars = (el) => {
    const text = el.textContent; el.textContent = "";
    return [...text].map((ch) => {
      const s = document.createElement("span");
      s.textContent = ch === " " ? " " : ch;
      s.style.display = "inline-block";
      el.appendChild(s);
      return s;
    });
  };

  const params = new URLSearchParams(location.search);
  const RENDER = params.has("render");

  // init({duration, render, width, height, loop, ready})  — ready: optional Promise (textures/models loaded) awaited before first frame
  function init(cfg) {
    const W = cfg.width || 1920, H = cfg.height || 1080;
    const stage = document.getElementById("stage");
    stage.style.width = W + "px"; stage.style.height = H + "px";
    document.body.style.margin = "0";
    let t = 0;

    const seek = (time) => { t = clamp(time, 0, cfg.duration); cfg.render(t); };
    window.seek = seek;
    window.__duration = cfg.duration;

    if (RENDER) {
      stage.style.transformOrigin = "0 0";
      document.body.style.background = "#000";
      if (!cfg.ready) seek(0);   // with async assets, nothing may render until ready resolves
      Promise.all([document.fonts.ready, cfg.ready || null]).then(() => { seek(0); window.__motionReady = true; });
      return;
    }

    // Live player: scaled stage + play/pause/scrub bar.
    document.body.style.cssText += ";background:#0b0b0f;height:100vh;overflow:hidden;display:flex;flex-direction:column;align-items:center;justify-content:center;font-family:Inter,system-ui,sans-serif";
    const wrap = document.createElement("div");
    stage.parentNode.insertBefore(wrap, stage); wrap.appendChild(stage);
    wrap.style.cssText = "position:relative;overflow:hidden;flex:none";
    stage.style.transformOrigin = "0 0";
    const bar = document.createElement("div");
    bar.style.cssText = "display:flex;gap:12px;align-items:center;margin-top:12px;color:#aaa;font-size:14px;width:min(92vw,900px)";
    bar.innerHTML = '<button id="pp" style="background:#222;color:#fff;border:0;border-radius:8px;padding:8px 14px;font-size:14px">Pause</button><input id="sc" type="range" min="0" max="1000" value="0" style="flex:1"><span id="tl" style="min-width:90px;text-align:right"></span>';
    document.body.appendChild(bar);
    const fit = () => {
      const k = Math.min(innerWidth / W, (innerHeight - 70) / H);
      stage.style.transform = `scale(${k})`;
      wrap.style.width = W * k + "px"; wrap.style.height = H * k + "px";
    };
    addEventListener("resize", fit); fit();

    let playing = true, last = null;
    const pp = bar.querySelector("#pp"), sc = bar.querySelector("#sc"), tl = bar.querySelector("#tl");
    pp.onclick = () => { playing = !playing; pp.textContent = playing ? "Pause" : "Play"; last = null; };
    sc.oninput = () => { playing = false; pp.textContent = "Play"; seek((sc.value / 1000) * cfg.duration); };
    const tick = (now) => {
      if (playing) {
        if (last != null) { let n = t + (now - last) / 1000; if (n >= cfg.duration) n = cfg.loop === false ? cfg.duration : 0; seek(n); }
        last = now;
      }
      sc.value = (t / cfg.duration) * 1000;
      tl.textContent = t.toFixed(1) + " / " + cfg.duration.toFixed(1) + "s";
      requestAnimationFrame(tick);
    };
    Promise.all([document.fonts.ready, cfg.ready || null]).then(() => { seek(0); requestAnimationFrame(tick); });
  }

  window.M = { E, clamp, lerp, prog, fade, set, rand, splitChars, init, RENDER };
})();
