---
name: "blender-lookdev-lighting"
description: "Photoreal materials, lighting, camera and motion, and Cycles/EEVEE render setup for Blender 5.x. Use for shaders, PBR values, dirt and wet surfaces, HDRI and studio or cinematic lighting, fog, rain, AgX, camera moves, keyframes, or render settings."
---

# Lookdev, lighting, camera and render (Blender 5.x)

Stages 4-5 of `blender-shot-pipeline`. Paste that skill's version-safe preamble (`V`, `inp`, `set_in`, `set_opt`) at the top of every script. Look at a render after each step.

Order matters: **materials first under a neutral HDRI, then lighting.** If a material only looks right under one light setup, it's wrong.

## 0. Color management first

AgX has been the default since 4.0 and handles bright highlights far better than Standard; Filmic is legacy. For product colour accuracy (brand colours must match), use Khronos PBR Neutral.

```python
def color_management(mode='agx', look=None, exposure=0.0):
    vs = bpy.context.scene.view_settings
    vs.view_transform = {'agx': 'AgX', 'neutral': 'Khronos PBR Neutral', 'standard': 'Standard'}[mode]
    if look:
        try: vs.look = look   # e.g. 'AgX - Punchy', 'AgX - Medium High Contrast'
        except TypeError: pass
    vs.exposure = exposure
```

## 1. Lookdev HDRI (neutral test lighting)

```python
def world_hdri(path, strength=1.0, rotation_deg=0, visible=True):
    w = bpy.context.scene.world or bpy.data.worlds.new('World')
    bpy.context.scene.world = w
    if V < (5,0,0): w.use_nodes = True
    N, L = w.node_tree.nodes, w.node_tree.links
    N.clear()
    tc = N.new('ShaderNodeTexCoord'); mp = N.new('ShaderNodeMapping')
    env = N.new('ShaderNodeTexEnvironment'); env.image = bpy.data.images.load(path, check_existing=True)
    bg = N.new('ShaderNodeBackground'); out = N.new('ShaderNodeOutputWorld')
    inp(mp, 'Rotation').default_value[2] = math.radians(rotation_deg)
    inp(bg, 'Strength').default_value = strength
    L.new(tc.outputs['Generated'], inp(mp, 'Vector'))
    L.new(mp.outputs[0], inp(env, 'Vector'))
    L.new(env.outputs['Color'], inp(bg, 'Color'))
    L.new(bg.outputs[0], out.inputs['Surface'])
    if hasattr(w, 'cycles_visibility'):
        w.cycles_visibility.camera = visible   # Cycles only; there is no World.visibility
    return w
```

No HDRI file on hand? Use a dark world plus a few large area lights (section 3). Don't invent file paths. Ask the user for an HDRI or use one they already have (Poly Haven HDRIs are CC0).

## 2. Materials: physically plausible values

Principle: **nothing is perfectly clean, perfectly smooth or pure black/white.** Albedo (base colour) for non-metals stays roughly 0.02-0.85 linear. Variation in *roughness* sells realism more than variation in colour.

```python
def pbr(name, base=(0.5,0.5,0.5), metallic=0.0, rough=0.5, **extra):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    if V < (5,0,0): m.use_nodes = True
    b = m.node_tree.nodes.get('Principled BSDF')
    set_in(b, 'Base Color', (*base, 1)); set_in(b, 'Metallic', metallic); set_in(b, 'Roughness', rough)
    for k, v in extra.items():
        if not set_in(b, k.replace('_', ' '), v):
            print(f'[lookdev] {name}: input "{k}" not in this Blender build, skipped')
    return m
```

Principled BSDF input names, verified on 5.2.3: `Base Color, Metallic, Roughness, IOR, Alpha, Thin Wall, Normal, Weight, Diffuse Roughness, Subsurface Weight, Subsurface Radius, Subsurface Scale, Subsurface IOR, Subsurface Anisotropy, Specular IOR Level, Specular Tint, Anisotropic, Anisotropic Rotation, Tangent, Transmission Weight, Coat Weight, Coat Roughness, Coat IOR, Coat Tint, Coat Normal, Sheen Weight, Sheen Roughness, Sheen Tint, Emission Color, Emission Strength, Thin Film Thickness, Thin Film IOR`. `Dispersion` exists only from 5.3 (absent on both Principled and Glass BSDF in 5.2); `set_in` skips it and `pbr()` prints a note.

| Material | Settings |
|---|---|
| Car paint (gloss) | base colour; Metallic 0-0.5; Roughness 0.3-0.4; **Coat Weight 1, Coat Roughness 0.02-0.05**; metallic flakes = fine Noise/Voronoi into a Bump on the base Normal only, not the coat |
| Matte/satin wrap (like the black Porsche) | base 0.02-0.04; Roughness 0.35-0.5; Coat Weight 0.3-0.6 with Coat Roughness 0.2 |
| Aluminium (anodised/brushed) | Metallic 1; base (0.91,0.92,0.92); Roughness 0.2-0.35; Anisotropic 0.5-0.8 for brushed (needs a tangent) |
| Chrome | Metallic 1; base (0.55,0.56,0.55); Roughness 0.02-0.08 |
| Gold / copper | Metallic 1; gold (1.0,0.77,0.34), copper (0.95,0.64,0.54); Roughness 0.15-0.3 |
| Steel / iron | Metallic 1; base (0.56,0.57,0.58); Roughness 0.3-0.5 |
| Glass | Transmission Weight 1; IOR 1.5; Roughness 0-0.03; real thickness (Solidify), never a single plane; Dispersion 0.02-0.05 for gems/prisms (5.3+) |
| Plastic (glossy/matte) | IOR 1.46; Roughness 0.15-0.25 / 0.45-0.6 |
| Rubber / tyres | base 0.02-0.03; Roughness 0.65-0.85; Specular IOR Level 0.3 |
| Concrete / asphalt | base 0.15-0.35; Roughness 0.8-0.95; wet: Roughness 0.05-0.2 with noise-masked puddles |
| Screen (on) | dark base; Emission Color = screen texture; Emission Strength 2-8; Coat Weight 1 for the glass layer |
| Neon / LED / signage | Emission Strength 10-60 in saturated colour; base black. Glow comes from bloom + light haze, not from cranking strength |
| Skin / wax / marble | Subsurface Weight 0.2-1; Subsurface Radius tinted red for skin |

### Imperfection layer (do this on every hero material)

Three passes per material, each checked in a still: **flat colour** (`pbr`, one colour per material, judge the palette), **texture** (`add_grime`: stains and cracks), **shading** (`add_roughness_variation`: what is wet, shiny or dull). Textures use Object coordinates, so scale is in metres and no UVs are needed.

```python
def add_bump(mat, height, strength=0.3, distance=0.01):
    """Chain a Bump in front of whatever already feeds the Principled Normal."""
    nt = mat.node_tree; b = nt.nodes.get('Principled BSDF')
    bump = nt.nodes.new('ShaderNodeBump')
    set_in(bump, 'Strength', strength); set_in(bump, 'Distance', distance)
    nrm = inp(b, 'Normal')
    if nrm.is_linked:
        nt.links.new(nrm.links[0].from_socket, inp(bump, 'Normal'))
    nt.links.new(height, inp(bump, 'Height'))
    nt.links.new(bump.outputs['Normal'], nrm)

def add_grime(mat, amount=0.7, scale=1.5, crack_scale=3.0, crack_depth=0.5):
    """Texture pass: noise stains darken the flat base colour; Voronoi cell edges become crack
    lines (straight, so they read as cracked slabs or joints: raise crack_scale for finer crazing)."""
    nt = mat.node_tree; N, L = nt.nodes, nt.links
    b = N.get('Principled BSDF')
    base = tuple(inp(b, 'Base Color').default_value)
    tc = N.new('ShaderNodeTexCoord')
    noise = N.new('ShaderNodeTexNoise')
    set_in(noise, 'Scale', scale); set_in(noise, 'Detail', 8.0); set_in(noise, 'Roughness', 0.7)
    L.new(tc.outputs['Object'], inp(noise, 'Vector'))
    ramp = N.new('ShaderNodeValToRGB')
    e = ramp.color_ramp.elements
    e[0].position, e[1].position = 0.35, 0.75
    e[0].color = base
    e[1].color = (*[c * (1 - amount) for c in base[:3]], 1)
    L.new(noise.outputs['Fac'], ramp.inputs[0])
    L.new(ramp.outputs['Color'], inp(b, 'Base Color'))
    vor = N.new('ShaderNodeTexVoronoi'); vor.feature = 'DISTANCE_TO_EDGE'
    set_in(vor, 'Scale', crack_scale)
    L.new(tc.outputs['Object'], inp(vor, 'Vector'))
    mr = N.new('ShaderNodeMapRange')            # only the thin band next to a cell edge dips
    set_in(mr, 'From Max', 0.02)
    L.new(vor.outputs['Distance'], inp(mr, 'Value'))
    add_bump(mat, mr.outputs['Result'], crack_depth)

def add_roughness_variation(mat, lo=0.25, hi=0.42, scale=8.0, detail=6.0, sharp=None):
    """Shading pass. sharp=0.03-0.1 turns the soft variation into puddles: flat `lo` patches with a
    hard edge, e.g. wet asphalt = (lo=0.03, hi=0.9, scale=0.6, detail=3, sharp=0.05)."""
    nt = mat.node_tree; N, L = nt.nodes, nt.links
    b = N.get('Principled BSDF')
    tc = N.new('ShaderNodeTexCoord')
    noise = N.new('ShaderNodeTexNoise')
    set_in(noise, 'Scale', scale); set_in(noise, 'Detail', detail); set_in(noise, 'Roughness', 0.6)
    L.new(tc.outputs['Object'], inp(noise, 'Vector'))
    mr = N.new('ShaderNodeMapRange')
    if sharp:
        set_in(mr, 'From Min', 0.5 - sharp); set_in(mr, 'From Max', 0.5 + sharp)
    set_in(mr, 'To Min', lo); set_in(mr, 'To Max', hi)
    L.new(noise.outputs['Fac'], inp(mr, 'Value'))
    L.new(mr.outputs['Result'], inp(b, 'Roughness'))

def add_bevel_shader(mat, radius=0.002):
    """Cycles-only micro edge rounding. Catches highlights on edges you didn't model."""
    nt = mat.node_tree; b = nt.nodes.get('Principled BSDF')
    bev = nt.nodes.new('ShaderNodeBevel'); set_in(bev, 'Radius', radius)
    nt.links.new(bev.outputs['Normal'], inp(b, 'Normal'))
```

More imperfection: smudge/fingerprint textures (greyscale image) into roughness on glossy surfaces; dust in cavities (Ambient Occlusion node, inverted, as a mask); edge wear on painted metal (Pointiness in Cycles or a Bevel-vs-Geometry normal difference); colour variation per instance in kitbashed cities (Object Info > Random into a ColorRamp, plus `Attribute` reading GN random values).

Anything procedural won't survive glTF export: bake it first (see `blender-finishing-delivery`).

**Gate 4.** Render the hero under 2-3 different HDRIs (or rotate one 0/120/240 deg). Materials must read correctly in all of them.

## 3. Lighting recipes

Lighting is the most creative part of the job and where hyper-real shots are won. Every recipe: start from black, add one light at a time, look after each.

```python
def area_light(name, loc, rot_deg, size=(2,0.5), power=500, color=(1,1,1), shape='RECTANGLE', spread_deg=None):
    ld = bpy.data.lights.get(name) or bpy.data.lights.new(name, 'AREA')
    ld.shape = shape; ld.size, ld.size_y = size; ld.energy = power; ld.color = color
    if spread_deg is not None: ld.spread = math.radians(spread_deg)  # narrow = softbox with grid
    ob = bpy.data.objects.get(name) or bpy.data.objects.new(name, ld)
    if ob.name not in bpy.context.scene.collection.objects: bpy.context.scene.collection.objects.link(ob)
    ob.location = loc; ob.rotation_euler = [math.radians(a) for a in rot_deg]
    return ob

def sun(name='SUN', rot_deg=(50,0,30), strength=4.0, angle_deg=0.5, color=(1,0.97,0.92)):
    ld = bpy.data.lights.get(name) or bpy.data.lights.new(name, 'SUN')
    ld.energy = strength; ld.angle = math.radians(angle_deg); ld.color = color
    ob = bpy.data.objects.get(name) or bpy.data.objects.new(name, ld)
    if ob.name not in bpy.context.scene.collection.objects: bpy.context.scene.collection.objects.link(ob)
    ob.rotation_euler = [math.radians(a) for a in rot_deg]
    return ob

def light_link(light_obj, receivers_collection):
    """Light only affects objects in receivers_collection (Cycles + EEVEE 4.2+)."""
    light_obj.light_linking.receiver_collection = receivers_collection
```

**Make reflections look like real studio lights.** Plain area lights reflect as hard white rectangles and look cheap. Give them character: textured/gradient emission (Cycles: light node tree with a gradient or HDR light-texture image), `spread` < 180 deg for gridded softboxes, or use emissive planes (`Emission`, ray visibility camera off) shaped as strip boxes. Glossy products are lit by what they *reflect*, so place long strips to draw highlight lines along the form.

### Studio product (phones, rings, accessories, bottles)
- Background: seamless sweep (curved plane), dark or brand-tone.
- Key: large soft area light 45 deg front-side, slightly above.
- Top: big softbox overhead for the gradient on top surfaces.
- Rims: 1-2 narrow strip lights behind left/right to cut the silhouette off the background.
- Reflection cards: emissive strips placed only to put a highlight line on a curved edge; camera-invisible.
- Light-link rims to the product only so the backdrop stays clean.
- Lens 70-135 mm, f/4-f/11 equivalent; slight top-down angle.

### Hard light, space (car in space, satellites)
- World pure black (strength 0) plus a starfield texture at low strength if wanted.
- One sun as "the star": strength 3-10, angle 0.3-0.6 deg (crisp shadows). No fill: the drama is the darkness.
- A huge soft area light behind/below in the planet's colour as planet-shine bounce (strength low, blue).
- One long strip light for a body-line reflection, light-linked to the hero only.
- Planet: emission-only texture at strength 1-3 so it isn't affected by the sun direction mismatch; atmosphere rim via Layer Weight > Fresnel into Emission.
- Optional sun glint in comp (Glare Streaks/Sun Beams).

### Daylight megacity / sci-fi environment
- Sky Texture with `sky.sky_type = 'MULTIPLE_SCATTERING'` (the old 'NISHITA' identifier is gone in 5.x; other types: SINGLE_SCATTERING, PREETHAM, HOSEK_WILKIE). Its settings are node properties (`sun_elevation`, `sun_rotation`, `altitude`, `air_density`, `aerosol_density`, `ozone_density`, `sun_disc`), not input sockets. Pair it with a Sun lamp. In 5.3 the Sky Texture's sun disc lights the scene, so avoid double-counting with a separate sun lamp, or disable one of them.
- **Atmosphere does the realism**: big volume box around the city (`fog_box`, section 3b), Principled Volume Density 0.002-0.02 (scale-dependent!), Anisotropy 0.3-0.6, slightly blue. Distant buildings must fade to haze (aerial perspective). Height fog: drive density with a Gradient along Z.
- Cool overall palette, one warm or saturated accent at the focal point (a glowing core, a lit window band).
- Lens 18-35 mm for scale, or 85-200 mm from far away for compressed stacked skylines.

### Night / cyberpunk (neon city, wet streets)
- World nearly black with a faint blue-teal sky (strength 0.02-0.1).
- Practicals do the lighting: neon signs, windows, street lamps as emissive meshes, plus a hidden area/point light at each big sign so it actually lights the surroundings (emission alone is noisy in Cycles).
- Wet ground: `add_roughness_variation(..., sharp=0.05)` puddles; reflections of the practicals are the shot, so put a puddle between the camera and each light and drop the camera low.
- Warm against cool: one warm practical (street lamp, 2700-3200 K orange) and one cool one (window, screen, moonlight) so the two colours meet on the wet ground.
- `fog_box` haze (section 3b) for glow halos and light shafts, then `rain_streaks` and `add_rain_rings` if it rains.
- Split palette: teal/cyan vs magenta/red. Silhouette characters against bright backgrounds.

## 3b. Fog and weather (after the lights, each its own pass)

Fog comes after lighting because its job is to make the light itself visible: beams, halos and depth. Weather comes after fog because rain only shows where a light sits behind it. These helpers also need `bmesh`, `from mathutils import Matrix`, `bm_to_object` (shot-pipeline) and `fcurves_of` (section 4).

```python
def fog_box(name='FX_fog', size=(20, 20, 10), center=(0, 0, 5), density=0.02, anisotropy=0.4, color=(0.8, 0.85, 1.0)):
    """Volume box. Density is per metre: 0.01-0.05 for an alley or room, 0.002-0.02 for a city.
    The box must contain the camera and every light that should show a beam."""
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    if V < (5,0,0): m.use_nodes = True
    N, L = m.node_tree.nodes, m.node_tree.links
    N.clear()
    vol = N.new('ShaderNodeVolumePrincipled'); out = N.new('ShaderNodeOutputMaterial')
    set_in(vol, 'Color', (*color, 1)); set_in(vol, 'Density', density); set_in(vol, 'Anisotropy', anisotropy)
    L.new(vol.outputs[0], out.inputs['Volume'])
    old = bpy.data.objects.get(name)
    if old: bpy.data.objects.remove(old)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.LocRotScale(center, None, size))
    ob = bm_to_object(name, bm)
    ob.data.materials.append(m); ob.display_type = 'WIRE'
    return ob

def rain_streaks(name='FX_rain', box=(8, 8, 6), center=(0, 0, 3), count=3000, length=(0.15, 0.4),
                 width=0.003, speed=9.0, seed=0):
    """Falling rain as one mesh of thin streaks (their length is the motion blur), looping
    seamlessly every box_height/speed seconds. Place the box between camera and lights."""
    old = bpy.data.objects.get(name)
    if old: bpy.data.objects.remove(old)
    rnd = random.Random(seed); bm = bmesh.new()
    for _ in range(count):
        p = [rnd.uniform(-s / 2, s / 2) for s in box]
        bmesh.ops.create_cube(bm, size=1.0,
            matrix=Matrix.LocRotScale(p, None, (width, width, rnd.uniform(*length))))
    ob = bm_to_object(name, bm)
    ob.data.materials.append(pbr('MAT_rain', base=(1, 1, 1), rough=0.0, IOR=1.33, Transmission_Weight=1.0))
    arr = ob.modifiers.new('loop', 'ARRAY'); arr.count = 2     # two stacked copies make the fall loop
    arr.use_relative_offset = False; arr.use_constant_offset = True
    arr.constant_offset_displace = (0, 0, box[2])
    sc = bpy.context.scene
    frames = max(2, round(box[2] / speed * sc.render.fps / sc.render.fps_base))
    for f, z in ((1, center[2]), (1 + frames, center[2] - box[2])):
        ob.location = (center[0], center[1], z)
        ob.keyframe_insert('location', frame=f)
    for fc in fcurves_of(ob):
        for kp in fc.keyframe_points: kp.interpolation = 'LINEAR'
        fc.modifiers.new('CYCLES')
    return ob

def add_rain_rings(mat, scale=5.0, speed=1.5, strength=0.4):
    """Animated ripple rings in the normal of a wet material: one expanding, fading ring per
    Voronoi cell (scale = rings per metre). Run after add_grime / add_roughness_variation."""
    nt = mat.node_tree; N, L = nt.nodes, nt.links
    def m(op, a, b=None):
        n = N.new('ShaderNodeMath'); n.operation = op
        for i, v in enumerate((a, b)):
            if v is None: continue
            if isinstance(v, (int, float)): n.inputs[i].default_value = v
            else: L.new(v, n.inputs[i])
        return n.outputs[0]
    tc = N.new('ShaderNodeTexCoord')
    vor = N.new('ShaderNodeTexVoronoi'); vor.voronoi_dimensions = '2D'; set_in(vor, 'Scale', scale)
    L.new(tc.outputs['Object'], inp(vor, 'Vector'))
    sep = N.new('ShaderNodeSeparateColor'); L.new(vor.outputs['Color'], sep.inputs[0])
    time = N.new('ShaderNodeValue')
    sc = bpy.context.scene
    drv = time.outputs[0].driver_add('default_value').driver
    drv.expression = f'frame/{sc.render.fps / sc.render.fps_base:.3f}*{speed}'
    t = m('FRACT', m('ADD', time.outputs[0], sep.outputs[0]))      # 0..1 life of each cell's ring
    r = m('MULTIPLY', t, 0.5)                                      # ring radius in cell units
    d = vor.outputs['Distance']
    wave = m('SINE', m('MULTIPLY', m('SUBTRACT', d, r), 60.0))
    h = m('MULTIPLY', m('MULTIPLY', wave, m('SUBTRACT', 1.0, t)), m('LESS_THAN', d, r))
    add_bump(mat, h, strength, distance=0.005)
```

- Splashes: a second `rain_streaks` call hugging the ground (`box` height 0.1, `length=(0.01,0.04)`, `speed=2`, a few hundred) reads as spray where drops land.
- Rings and cracks bump the whole surface, puddles included. For mirror-flat puddles, multiply the height by the puddle mask before `add_bump`.
- Volumes and thin rain are noisy: raise samples or keep the denoiser on, and check a 3-frame strip for flicker before an animation render.

**Gate 5a.** Still render at final framing. Check: clear focal point, values not clipping (AgX shows highlight rolloff), blacks not muddy, haze separates depth layers.

## 4. Camera and motion

- Physical defaults: sensor 36 mm. Product 50-135 mm; hero car 35-85 mm; epic environment 14-35 mm.
- DOF: `cam.data.dof.use_dof = True`, `focus_object = target`, `aperture_fstop` 1.4-4 for product macro feel; 5.6-11 for big environments (huge scenes need *less* blur, or they read as miniatures).
- Motion blur: `scene.render.use_motion_blur = True`, shutter 0.5 (180 deg).
- Moves: few, long and eased. 2-4 keys per shot. Slow push-in, orbit, crane up, or dolly past a foreground element (parallax sells depth).

```python
def key_move(obj, keys, interp='BEZIER'):
    """keys: [(frame, (x,y,z)), ...]. keyframe_insert works the same on 4.x and 5.x."""
    for f, loc in keys:
        obj.location = loc
        obj.keyframe_insert('location', frame=f)
    for fc in fcurves_of(obj):
        for kp in fc.keyframe_points:
            kp.interpolation = interp
            kp.handle_left_type = kp.handle_right_type = 'AUTO_CLAMPED'

def fcurves_of(id_data):
    """5.0 removed Action.fcurves (layered/slotted actions, 4.4+). Read through the channelbag."""
    ad = id_data.animation_data
    if not ad or not ad.action:
        return []
    if V >= (4,4,0):
        from bpy_extras.anim_utils import action_get_channelbag_for_slot
        cb = action_get_channelbag_for_slot(ad.action, ad.action_slot)
        return list(cb.fcurves) if cb else []
    return list(ad.action.fcurves)

def handheld(obj, strength=0.004, scale=40):
    """Subtle camera shake via Noise F-Curve modifiers on rotation. Needs a rotation key first."""
    obj.keyframe_insert('rotation_euler', frame=bpy.context.scene.frame_start)
    for fc in fcurves_of(obj):
        if fc.data_path == 'rotation_euler':
            m = fc.modifiers.new('NOISE'); m.strength = strength; m.scale = scale
```

For objects, the same `keyframe_insert` pattern applies (spinning wheels: drive `rotation_euler.x` with a driver `frame*0.2`; floating asteroids: Noise modifiers on location). For character rigs and armatures, script poses with `pose.bones[...].keyframe_insert`, and read curves via `fcurves_of`. Never use `action.fcurves` directly on 5.x.

## 5. Render settings

```python
def cycles_final(samples=512, threshold=0.01, gpu=True, denoise=True, clamp_indirect=10.0):
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; c = sc.cycles
    c.samples = samples; c.use_adaptive_sampling = True; c.adaptive_threshold = threshold
    c.use_denoising = denoise; c.denoiser = 'OPENIMAGEDENOISE'
    c.sample_clamp_indirect = clamp_indirect   # kills fireflies
    c.caustics_reflective = c.caustics_refractive = False  # enable only for glass hero shots
    if gpu:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        for t in ('OPTIX', 'CUDA', 'HIP', 'METAL', 'ONEAPI'):
            try:
                prefs.compute_device_type = t; prefs.get_devices()
                if any(d.type == t for d in prefs.devices):
                    for d in prefs.devices: d.use = (d.type == t)
                    c.device = 'GPU'; break
            except TypeError:
                continue

def eevee_preview(samples=64):
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_EEVEE' if V >= (5,0,0) else 'BLENDER_EEVEE_NEXT'
    sc.eevee.taa_render_samples = samples
    if hasattr(sc.eevee, 'use_raytracing'): sc.eevee.use_raytracing = True
```

- **Cycles** for finals (glass, caustic-ish highlights, volumes, deep reflections). 256-1024 samples with adaptive sampling and OIDN; volumes need more.
- **EEVEE** for lookdev iteration, previews and stylised or motion-graphics work; it's good enough for many dark/neon reels and is 10-50x faster.
- Test renders at 50% resolution with 64-128 samples; finals only after the gates pass.
- The first Cycles GPU render or bake in a session compiles OptiX/CUDA kernels and can take a minute or more; it isn't hung. Bakes use `scene.cycles.samples`, so drop it to 8-32 for normal/AO bakes and restore it after.
- Enable passes needed for comp *before* the final render: Mist, Z, Cryptomatte Object/Material, Emission, Volume. See `blender-finishing-delivery`.
- Output an image sequence (EXR multilayer for comp, or PNG 16-bit), never straight to MP4: sequences survive crashes and can be re-rendered per frame range.

**Gate 5b.** Final-quality still of the key frame. Show the user before committing to an animation render.