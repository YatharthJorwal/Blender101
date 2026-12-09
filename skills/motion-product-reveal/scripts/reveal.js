/* reveal.js — product-reveal toolkit on top of three-bundle.js + motion.js.
 *
 * Load order in the piece:  motion.js, three-bundle.js, reveal.js, assets.js
 * Everything is driven by t: build the scene once, then in render(t) set uniforms/positions
 * and call stage.render(t). Nothing here uses real time or Math.random().
 *
 * Units: 1 world unit ≈ 1 metre-ish. Floor is y = 0. A 2.4-high product with the camera
 * ~8 units away at fov 32 fills about half the frame height.
 */
(function () {
  const { clamp, lerp, prog, rand } = M;
  const R = {};

  /* ───────── loading ───────── */
  R.loadTexture = (src) => new Promise((res, rej) =>
    new THREE.TextureLoader().load(src, (t) => {
      t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; res(t);
    }, undefined, () => rej(new Error("texture failed to load"))));
  R.loadGLB = (src) => new Promise((res, rej) =>
    new T.GLTFLoader().load(src, res, undefined, (e) => rej(new Error("glb failed to load: " + (e && e.message)))));
  // Brand fonts: R.loadFont("Syne", ASSETS.fontSyne, 800) BEFORE calling R.text (canvas text needs the face loaded).
  R.loadFont = async (family, src, weight = 400) => {
    const f = new FontFace(family, `url(${src})`, { weight: String(weight) });
    await f.load(); document.fonts.add(f); return f;
  };

  /* ───────── stage: renderer + camera + post chain ─────────
   * chain: render → bloom → tone-map/sRGB → finish (chromatic aberration, vignette, film grain, fade)
   * o: {width,height,bg,fov,exposure,bloom,bloomRadius,bloomThreshold,vignette,grain,aberration,msaa,fog}
   */
  R.stage = function (o = {}) {
    const W = o.width || 1920, H = o.height || 1080;
    const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1); renderer.setSize(W, H, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = o.exposure != null ? o.exposure : 1;
    const cv = renderer.domElement;
    cv.style.cssText = `position:absolute;left:0;top:0;width:${W}px;height:${H}px`;
    document.getElementById("stage").prepend(cv);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(o.bg || "#050507");
    if (o.fog) scene.fog = new THREE.FogExp2(o.bg || "#050507", o.fog);
    const camera = new THREE.PerspectiveCamera(o.fov || 32, W / H, 0.1, 200);

    const rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: o.msaa != null ? o.msaa : 4 });
    const composer = new T.EffectComposer(renderer, rt);
    composer.setPixelRatio(1); composer.setSize(W, H);
    composer.addPass(new T.RenderPass(scene, camera));
    const bloom = new T.UnrealBloomPass(new THREE.Vector2(W, H),
      o.bloom != null ? o.bloom : 0.4, o.bloomRadius != null ? o.bloomRadius : 0.55, o.bloomThreshold != null ? o.bloomThreshold : 1.0);
    composer.addPass(bloom);
    composer.addPass(new T.OutputPass());
    const finish = new T.ShaderPass({
      uniforms: {
        tDiffuse: { value: null }, time: { value: 0 }, fade: { value: 1 },
        vignette: { value: o.vignette != null ? o.vignette : 0.55 },
        grain: { value: o.grain != null ? o.grain : 0.035 },
        aberration: { value: o.aberration != null ? o.aberration : 0.0025 },
      },
      vertexShader: "varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
      fragmentShader: `
        uniform sampler2D tDiffuse; uniform float time, fade, vignette, grain, aberration; varying vec2 vUv;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
        void main(){
          vec2 c = vUv - .5; float d = dot(c, c);
          vec2 off = c * aberration * d * 6.;
          vec3 col = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
          col *= 1. - vignette * smoothstep(.2, .8, length(c) * 1.25);
          col += (hash(vUv * 1000. + time) - .5) * grain;
          gl_FragColor = vec4(col * fade, 1.);
        }`,
    });
    composer.addPass(finish);

    const st = { renderer, scene, camera, composer, bloom, finish, W, H };
    // fade: 0 = black, 1 = normal. Grain is stepped at 24 fps so it looks filmic and stays deterministic.
    st.render = (t, fade) => {
      finish.uniforms.time.value = Math.floor(t * 24) * 0.137;
      if (fade != null) finish.uniforms.fade.value = clamp(fade);
      composer.render();
    };
    return st;
  };

  /* ───────── lighting for 3D models ───────── */
  R.studio = function (st, o = {}) {
    const pm = new THREE.PMREMGenerator(st.renderer);
    st.scene.environment = pm.fromScene(new T.RoomEnvironment(), 0.04).texture;
    st.scene.environmentIntensity = o.env != null ? o.env : 0.45;
    const key = new THREE.DirectionalLight(o.key || "#ffffff", o.keyI != null ? o.keyI : 1.4); key.position.set(-3, 4, 5);
    const rim = new THREE.DirectionalLight(o.rim || "#7c9cff", o.rimI != null ? o.rimI : 4); rim.position.set(4, 2.5, -4);
    st.scene.add(key, rim);
    return { key, rim };
  };

  /* A GLB, normalised: centred on x/z, sitting on y=0, scaled to o.height. Rotate the returned group for turntables. */
  R.model = async function (src, o = {}) {
    const gltf = await R.loadGLB(src);
    const obj = gltf.scene;
    const box = new THREE.Box3().setFromObject(obj), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
    obj.position.set(-c.x, -box.min.y, -c.z);
    const inner = new THREE.Group(); inner.add(obj);
    inner.scale.setScalar((o.height || 2.4) / size.y);
    const pivot = new THREE.Group(); pivot.add(inner);
    if (o.envIntensity != null) obj.traverse((m) => { if (m.isMesh && m.material) m.material.envMapIntensity = o.envIntensity; });
    return pivot;
  };

  /* ───────── flat things: product cutouts and text share one shader ─────────
   * uniforms (set with mesh.set({...})):
   *  opacity 0..1 · wipe 0..1 reveal progress (axis 0 = left→right, 1 = bottom→top) · soft edge softness
   *  NOTE bloom only catches values above 1.0 (bloomThreshold): resting art stays crisp, sweeps/pulses (bright>1) glow.
   *  sweep: position of a moving light band across the product (-0.4 … 1.4; off-screen when < -0.3 or > 1.3)
   *  sweepW band width · sweepI band strength · bright >1 makes it glow (bloom picks it up) · tint colour multiplier
   */
  const CUT_FS = `
    uniform sampler2D map; uniform float opacity, wipe, axis, soft, sweep, sweepW, sweepI, mirror, fadeLen, bright; uniform vec3 tint;
    varying vec2 vUv;
    void main(){
      vec4 c = texture2D(map, vUv);
      float coord = mix(vUv.x, vUv.y, axis);
      float edge = wipe * (1. + soft);
      float m = 1. - smoothstep(edge - soft, edge, coord);
      float band = exp(-pow((vUv.x * .55 + vUv.y * .45 - sweep) / sweepW, 2.));
      vec3 col = c.rgb * tint * bright * (1. + band * sweepI);
      float a = c.a * opacity * m;
      if (mirror > .5) a *= 1. - smoothstep(0., fadeLen, vUv.y);
      gl_FragColor = vec4(col, a);
    }`;
  R.cutout = function (tex, o = {}) {
    const h = o.height || 2.4, asp = tex.image.width / tex.image.height;
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        map: { value: tex }, opacity: { value: 1 }, wipe: { value: 1 }, axis: { value: 0 }, soft: { value: 0.15 },
        sweep: { value: -1 }, sweepW: { value: 0.1 }, sweepI: { value: 1.1 }, mirror: { value: 0 }, fadeLen: { value: 0.45 },
        bright: { value: 1 }, tint: { value: new THREE.Color(1, 1, 1) },
      },
      vertexShader: "varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
      fragmentShader: CUT_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: o.additive ? THREE.AdditiveBlending : THREE.NormalBlending,   // additive = glow layers (LEDs, light strips)
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(h * asp, h), mat);
    mesh.position.y = (o.y || 0) + h / 2;                     // bottom edge sits on o.y (floor by default)
    mesh.userData = { h, w: h * asp, floorY: o.y || 0 };
    mesh.set = (u) => { for (const k in u) { const v = mat.uniforms[k]; if (v.value && v.value.isColor) v.value.set(u[k]); else v.value = u[k]; } };
    return mesh;
  };

  /* Mirror image on the floor that fades with distance. Call refl.follow() each frame after moving/animating the product. */
  R.reflection = function (mesh, o = {}) {
    const m = mesh.clone(); m.material = mesh.material.clone();
    m.material.uniforms.mirror.value = 1; m.material.uniforms.fadeLen.value = o.fade != null ? o.fade : 0.4;
    m.scale.y = -1; m.renderOrder = mesh.renderOrder - 1;
    const strength = o.opacity != null ? o.opacity : 0.3, fy = mesh.userData.floorY;
    m.follow = () => {
      const u = m.material.uniforms, s = mesh.material.uniforms;
      for (const k of ["wipe", "axis", "soft", "sweep", "sweepW", "sweepI", "bright"]) u[k].value = s[k].value;
      u.opacity.value = s.opacity.value * strength;
      m.position.set(mesh.position.x, 2 * fy - mesh.position.y, mesh.position.z);
      m.rotation.y = mesh.rotation.y; m.scale.x = mesh.scale.x;
    };
    m.follow();
    return m;
  };

  /* Crisp 3D text. str is a string, or runs for a multi-colour wordmark: [["Echo","#f0f2ff"],["Bridge","#60a5fa"]].
   * o: {px, weight, family, color, tracking, height (world units of the plane)} */
  R.text = function (str, o = {}) {
    const px = o.px || 240, family = o.family || "Inter, system-ui, sans-serif";
    const runs = Array.isArray(str) ? str : [[str, o.color || "#ffffff"]];
    const font = `${o.weight || 800} ${px}px ${family}`, track = (o.tracking != null ? o.tracking : -0.03) * px;
    const c = document.createElement("canvas"), g = c.getContext("2d");
    g.font = font; g.letterSpacing = track + "px";
    const widths = runs.map((r) => g.measureText(r[0]).width), total = widths.reduce((a, b) => a + b, 0);
    c.width = Math.min(8192, Math.ceil(total + px * 0.4)); c.height = Math.ceil(px * 1.4);   // resizing resets the context…
    g.font = font; g.letterSpacing = track + "px"; g.textAlign = "left"; g.textBaseline = "middle";   // …so set state again
    let x = (c.width - total) / 2;
    runs.forEach((r, i) => { g.fillStyle = r[1]; g.fillText(r[0], x, c.height * 0.54); x += widths[i]; });
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const mesh = R.cutout(tex, { height: o.height || 1, y: -((o.height || 1) / 2) });   // centred on its own origin
    mesh.position.y = 0; mesh.userData.floorY = 0;
    return mesh;
  };

  /* ───────── atmosphere ───────── */
  /* Floating dust motes. Update each frame: dust.u(t, opacity). */
  R.dust = function (o = {}) {
    const n = o.count || 500, box = o.box || [10, 6, 10], pos = new Float32Array(n * 3), ph = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (rand(i * 3 + 1) - 0.5) * box[0]; pos[i * 3 + 1] = rand(i * 3 + 2) * box[1]; pos[i * 3 + 2] = (rand(i * 3 + 3) - 0.5) * box[2];
      ph[i * 3] = rand(i * 5 + 7); ph[i * 3 + 1] = rand(i * 5 + 8); ph[i * 3 + 2] = rand(i * 5 + 9);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("phase", new THREE.BufferAttribute(ph, 3));
    const mat = new THREE.ShaderMaterial({
      uniforms: { t: { value: 0 }, size: { value: o.size || 1 }, opacity: { value: 1 }, boxY: { value: box[1] }, color: { value: new THREE.Color(o.color || "#ffffff") }, scale: { value: (o.height || 1080) / 1080 } },
      vertexShader: `attribute vec3 phase; uniform float t, size, boxY, scale; varying float tw;
        void main(){
          vec3 p = position;
          p.x += sin(t * .25 + phase.x * 6.28) * .35; p.z += cos(t * .2 + phase.z * 6.28) * .35;
          p.y = mod(position.y + t * .08 * (.4 + phase.y), boxY);
          tw = .35 + .65 * (.5 + .5 * sin(t * (.6 + phase.z) + phase.x * 20.));
          vec4 mv = modelViewMatrix * vec4(p, 1.);
          gl_PointSize = size * scale * 30. * (.5 + phase.z) / -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `uniform vec3 color; uniform float opacity; varying float tw;
        void main(){ float d = length(gl_PointCoord - .5); float a = smoothstep(.5, .0, d); gl_FragColor = vec4(color, a * a * tw * opacity); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const pts = new THREE.Points(g, mat); pts.frustumCulled = false;
    pts.u = (t, opacity) => { mat.uniforms.t.value = t; mat.uniforms.opacity.value = opacity != null ? opacity : 1; };
    return pts;
  };

  /* Soft light shaft (additive). uv.y = 1 is the source end. Position/rotate it like any mesh; beam.u(t, opacity). */
  R.beam = function (o = {}) {
    const mat = new THREE.ShaderMaterial({
      uniforms: { color: { value: new THREE.Color(o.color || "#9db4ff") }, opacity: { value: 1 }, t: { value: 0 } },
      vertexShader: "varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
      fragmentShader: `uniform vec3 color; uniform float opacity, t; varying vec2 vUv;
        void main(){ float x = abs(vUv.x - .5) * 2.; float a = pow(1. - x, 2.) * pow(vUv.y, 1.6) * (.88 + .12 * sin(vUv.y * 18. + t * .6)); gl_FragColor = vec4(color, a * opacity); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(o.width || 1.8, o.length || 9), mat);
    m.u = (t, opacity) => { mat.uniforms.t.value = t; mat.uniforms.opacity.value = opacity != null ? opacity : 1; };
    return m;
  };

  /* Pool of light on the floor under the product. pool.u(opacity) */
  R.pool = function (o = {}) {
    const mat = new THREE.ShaderMaterial({
      uniforms: { color: { value: new THREE.Color(o.color || "#6f8cff") }, opacity: { value: 1 } },
      vertexShader: "varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
      fragmentShader: "uniform vec3 color; uniform float opacity; varying vec2 vUv; void main(){ float d = clamp(1. - length(vUv - .5) * 2., 0., 1.); gl_FragColor = vec4(color, d * d * opacity); }",
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(o.radius ? o.radius * 2 : 7, o.radius ? o.radius * 2 : 7), mat);
    m.rotation.x = -Math.PI / 2; m.position.y = 0.002;
    m.u = (opacity) => { mat.uniforms.opacity.value = opacity; };
    return m;
  };

  /* ───────── camera ─────────
   * keys: [{t, pos:[x,y,z], look:[x,y,z], fov, ease}] — each segment eases with the *later* key's ease (default inOutCubic).
   * Few, long moves look expensive; many short ones look nervous. opts.shake adds subtle handheld drift (world units).
   * usage: const cam = R.camera(keys, {shake:0.012}); … in render(t): cam(st.camera, t);
   */
  R.camera = function (keys, opts = {}) {
    const shake = opts.shake || 0;
    return (cam, t) => {
      let i = 0; while (i < keys.length - 2 && t > keys[i + 1].t) i++;
      const a = keys[i], b = keys[i + 1], p = prog(t, a.t, b.t, b.ease || "inOutCubic");
      const L = (u, v) => lerp(u, v, p);
      let x = L(a.pos[0], b.pos[0]), y = L(a.pos[1], b.pos[1]);
      const z = L(a.pos[2], b.pos[2]);
      if (shake) { x += (Math.sin(t * 1.3) + Math.sin(t * 2.7 + 1)) * shake; y += (Math.sin(t * 1.1 + 2) + Math.sin(t * 2.3)) * shake * 0.7; }
      cam.position.set(x, y, z);
      cam.lookAt(L(a.look[0], b.look[0]), L(a.look[1], b.look[1]), L(a.look[2], b.look[2]));
      cam.fov = L(a.fov || 32, b.fov || 32); cam.updateProjectionMatrix();
    };
  };

  window.R = R;
})();
