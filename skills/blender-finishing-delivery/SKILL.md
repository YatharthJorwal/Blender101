---
name: "blender-finishing-delivery"
description: "Blender 5.x compositing (bloom, grade, lens, fog, Cryptomatte), MP4 delivery for Reels and YouTube, and web 3D export (high-to-low bake, glTF/GLB, Draco/KTX2, Three.js). Use for post-processing, encoding renders, or putting a model on a website."
---

# Finishing and delivery

Stage 6 of `blender-shot-pipeline`. Paste that skill's version-safe preamble (`V`, `inp`, `set_in`, `set_opt`). Three lanes: **A. compositing**, **B. video delivery**, **C. web 3D export.**

## A. Compositing (Blender 5.x API)

What changed in 5.0 (old tutorials and old skills break here):
- `scene.node_tree` is **gone**; the compositor is a standalone node group at `scene.compositing_node_group`. `scene.use_nodes` is a deprecated no-op.
- The **Composite node was removed**: final output is a **Group Output** node whose first input must be a Color socket.
- `CompositorNodeGamma` removed (use `ShaderNodeGamma`). Z Combine renamed Depth Combine. Alpha Over inputs are now Background / Foreground. Many node options became menu input sockets (use `set_opt`). Menu values are display names (`'Bloom'`, `'Fog Glow'`, `'Streaks'`, `'Sun Beams'`, `'Lift/Gamma/Gain'`, `'Gaussian'`), not identifiers. Glare `Size` is now a 0-1 value, not 6-9. Color Balance has duplicate socket names (a float and a color `Lift`, `Gamma`, `Gain`), which the preamble's `set_in` handles.
- Deprecated 4.5 compositor nodes were removed; some colour/math nodes are shared shader-node types now. Create nodes through `new_node(...)` with fallbacks.

```python
def comp_tree(scene=None, reset=False):
    sc = scene or bpy.context.scene
    if V >= (5,0,0):
        t = sc.compositing_node_group
        if t is None:
            t = bpy.data.node_groups.new('Compositor', 'CompositorNodeTree')
            sc.compositing_node_group = t
    else:
        sc.use_nodes = True; t = sc.node_tree
    if reset:
        t.nodes.clear()
    return t

def new_node(tree, *idnames):
    for idn in idnames:
        try: return tree.nodes.new(idn)
        except RuntimeError: continue
    raise RuntimeError(f'none of {idnames} exist in this build')

def comp_output(tree):
    if V >= (5,0,0):
        if not any(s.in_out == 'OUTPUT' for s in tree.interface.items_tree if hasattr(s, 'in_out')):
            tree.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
        return tree.nodes.get('Group Output') or tree.nodes.new('NodeGroupOutput')
    return tree.nodes.new('CompositorNodeComposite')

def mix_color(tree, blend='MIX', fac=1.0):
    """Returns (node, in_a, in_b, out) across versions."""
    n = new_node(tree, 'ShaderNodeMix', 'CompositorNodeMixRGB')
    if n.bl_idname == 'ShaderNodeMix':
        n.data_type = 'RGBA'; n.blend_type = blend
        ins = [s for s in n.inputs if s.enabled]
        fac_s = ins[0]; a = next(s for s in ins if s.type == 'RGBA'); b = [s for s in ins if s.type == 'RGBA'][1]
        out = next(s for s in n.outputs if s.enabled and s.type == 'RGBA')
    else:
        set_opt(n, 'blend_type', blend); fac_s, a, b, out = n.inputs[0], n.inputs[1], n.inputs[2], n.outputs[0]
    fac_s.default_value = fac
    return n, a, b, out
```

### Passes to enable before rendering

```python
def enable_passes(mist=True, z=True, crypto=True, emission=True, volume=False, mist_start=5, mist_depth=200):
    vl = bpy.context.view_layer
    vl.use_pass_z = z; vl.use_pass_mist = mist
    vl.use_pass_cryptomatte_object = crypto; vl.use_pass_cryptomatte_material = crypto
    vl.use_pass_emit = emission
    if volume and hasattr(vl.cycles, 'use_pass_volume_direct'):
        vl.cycles.use_pass_volume_direct = True
    w = bpy.context.scene.world
    if mist and w: w.mist_settings.start = mist_start; w.mist_settings.depth = mist_depth
```

### The "expensive" grade chain (order matters)

`Render Layers -> (Mist fog) -> Glare bloom -> Color Balance -> Lens Distortion (tiny CA) -> Vignette -> Output`, with film grain added at encode time (lane B).

```python
def cinematic_grade(bloom_threshold=1.0, bloom_size=0.6, bloom_strength=1.0, fog_color=(0.55,0.65,0.75,1), fog_amount=0.0,
                    lift=(1.0,1.0,1.03), gain=(1.03,1.0,0.97), ca=0.004, vignette=0.25):
    t = comp_tree(reset=True); N, L = t.nodes, t.links
    rl = N.new('CompositorNodeRLayers')
    cur = rl.outputs['Image']

    if fog_amount > 0 and 'Mist' in rl.outputs:   # aerial perspective from the Mist pass
        m, a, b, out = mix_color(t, 'MIX', 1.0)
        L.new(cur, a); b.default_value = fog_color
        mul = new_node(t, 'ShaderNodeMath', 'CompositorNodeMath'); set_opt(mul, 'operation', 'MULTIPLY')
        L.new(rl.outputs['Mist'], mul.inputs[0]); mul.inputs[1].default_value = fog_amount
        fac = next(s for s in m.inputs if s.enabled)
        L.new(mul.outputs[0], fac); cur = out

    glare = N.new('CompositorNodeGlare')
    set_opt(glare, 'glare_type', 'BLOOM', 'Type')   # 5.x menu value 'Bloom'
    set_in(glare, 'Threshold', bloom_threshold) or setattr(glare, 'threshold', bloom_threshold)
    set_in(glare, 'Strength', bloom_strength)
    if not set_in(glare, 'Size', bloom_size) and hasattr(glare, 'size'):
        glare.size = 9 if bloom_size <= 1 else int(bloom_size)   # pre-5.0 used an integer 6-9
    L.new(cur, inp(glare, 'Image')); cur = glare.outputs['Image']

    cb = N.new('CompositorNodeColorBalance')
    set_opt(cb, 'correction_method', 'LIFT_GAMMA_GAIN', 'Type')   # 5.x menu value 'Lift/Gamma/Gain'
    if hasattr(cb, 'lift'): cb.lift = lift; cb.gain = gain        # pre-5.0 properties
    else: set_in(cb, 'Lift', (*lift,1)); set_in(cb, 'Gain', (*gain,1))  # 5.x: lands on the color socket
    L.new(cur, inp(cb, 'Image')); cur = cb.outputs['Image']

    if ca:
        ld = N.new('CompositorNodeLensdist')
        set_in(ld, 'Dispersion', ca)
        L.new(cur, inp(ld, 'Image')); cur = ld.outputs['Image']

    if vignette:
        em = N.new('CompositorNodeEllipseMask')
        # Socket first. em.width is the node's editor width: setting it raises nothing and leaves the mask at 0.2 x 0.1
        if not set_in(em, 'Size', (0.9, 0.9)) and hasattr(em, 'mask_width'):
            em.mask_width = em.mask_height = 0.9   # 4.x
        blur = N.new('CompositorNodeBlur')
        if not set_in(blur, 'Size', (200, 200)):
            blur.size_x = blur.size_y = 200
        L.new(em.outputs[0], inp(blur, 'Image'))
        m, a, b, out = mix_color(t, 'MULTIPLY', vignette)
        L.new(cur, a); L.new(blur.outputs[0], b); cur = out

    o = comp_output(t)
    L.new(cur, o.inputs[0])
    return t
```

Node option and socket names keep shifting between 4.5 and 5.x. If any line raises, print `[s.name for s in node.inputs]` plus `dir(node)` and adapt; the docs tool (`*Blender__search_api_docs`) beats guessing.

### Looks that match the reference reels
- **Space hero:** crushed blacks, Glare Streaks (4-6 streaks, Strength 0.3-0.5) on the sun glint, tiny CA, heavy vignette, slight teal shadows.
- **Megacity daylight:** Mist-pass fog to blue-grey, gentle bloom on the glowing core, low contrast in the distance, high at the focal point. Desaturate the background slightly.
- **Cyberpunk night:** bloom threshold 0.8-1.0 with Size 0.7-0.85 (0-1 scale in 5.x), teal lift and magenta gain, grain, strong vignette.
- **Isolations:** Cryptomatte node (`CompositorNodeCryptomatteV2`) for a matte of the hero to grade or relight it separately.

Keep the grade subtle. If it looks graded, it's overdone; toggle the chain on/off to compare.

## B. Video delivery

Render an image sequence (PNG 16-bit or EXR), then encode with ffmpeg. Film grain is added here (cheap, temporally random):

```bash
# Vertical reel 1080x1920, 30 fps, H.264 for Instagram/Shorts
ffmpeg -y -framerate 30 -i render/frame_%04d.png \
  -vf "noise=alls=5:allf=t,format=yuv420p" \
  -c:v libx264 -preset veryfast -crf 17 -profile:v high -movflags +faststart reel_1080x1920.mp4

# Add music or sound
ffmpeg -y -i reel_1080x1920.mp4 -i track.wav -map 0:v -map 1:a -c:v copy -c:a aac -b:a 192k -shortest reel_final.mp4
```

- Stills get the same grain: `ffmpeg -y -i still.png -vf "noise=alls=5" still_grain.png`.
- EXR sequences: encode via a PNG or ProRes intermediate, or let Blender's compositor output 16-bit PNG.
- Resolution targets: Reels/Shorts 1080x1920; YouTube 3840x2160 or 1920x1080; web hero loops 1280-1920 wide, CRF 22-26, under ~5 MB, no audio, `-an`.
- Web hero loop (autoplay): also export a WebM (`-c:v libvpx-vp9 -crf 32 -b:v 0`) and a poster JPG of the first frame.
- Check levels and length with `ffprobe` before delivering. Send the file to the user, don't just describe it.

## C. Web 3D export (interactive products on a website)

A path-traced hero render and a real-time web model are two different assets. Don't ship the render mesh to the browser.

### 1. Make the low-poly (game-res) version
- Duplicate the hero; apply modifiers; reduce to a web budget: product 20k-100k triangles; full scene under ~300k. Use Decimate (Collapse, ratio 0.1-0.5) on dense parts, keep silhouettes. Retopologise by hand only for hero curvature that decimation ruins.
- UV unwrap: `bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.02)` in Edit Mode, or proper seams for hero parts. One atlas per material set.
- Merge objects that share a material (fewer draw calls).

### 2. Bake high -> low
Everything procedural (noise roughness, bevel shader, AO masks, flakes) must become textures: glTF only carries image textures and the standard PBR channels.

```python
def bake_selected_to_active(high, low, img_name, size=2048, bake_type='NORMAL', extrusion=0.02):
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'
    img = bpy.data.images.new(img_name, size, size, alpha=False, float_buffer=(bake_type=='NORMAL'))
    if bake_type == 'NORMAL': img.colorspace_settings.name = 'Non-Color'
    mat = low.active_material
    tex = mat.node_tree.nodes.new('ShaderNodeTexImage'); tex.image = img
    mat.node_tree.nodes.active = tex          # bake target = active image node
    bpy.ops.object.select_all(action='DESELECT')
    high.select_set(True); low.select_set(True); bpy.context.view_layer.objects.active = low
    b = sc.render.bake
    b.use_selected_to_active = True; b.cage_extrusion = extrusion; b.margin = 16
    bpy.ops.object.bake(type=bake_type)
    img.filepath_raw = f'//textures/{img_name}.png'; img.file_format = 'PNG'; img.save()
    return img
```
Bake: NORMAL (from high-poly bevels and details), and for procedural looks DIFFUSE (colour only, no lighting), ROUGHNESS, EMIT; AO optional. Then rebuild the low-poly material from the baked images only.

### 3. Export glTF/GLB
```python
bpy.ops.export_scene.gltf(filepath='//web/product.glb', export_format='GLB',
                          use_selection=True, export_apply=True, export_yup=True,
                          # Draco + WebP are built into Blender's exporter (5.2 verified), no Node needed:
                          export_draco_mesh_compression_enable=True, export_image_format='WEBP')
# Alternatives: export_meshopt_compression_enable=True instead of Draco. Use gltf-transform (below) only for KTX2 or texture resizing.
# Check material slots before export: boolean cutters can leave a stray 'Material' slot that ships in the GLB.
```
Supported material features: base colour, metallic/roughness, normal, emission (with strength), transmission, IOR, clearcoat, sheen, specular, volume, alpha. Anything else (custom node math, volumes as fog, bevel shader) is dropped.

### 4. Compress
```bash
npx @gltf-transform/cli inspect product.glb
npx @gltf-transform/cli optimize product.glb product.web.glb --compress draco --texture-compress webp --texture-size 2048
```
- `--texture-compress ktx2` gives the best GPU memory use (UASTC for normal/ORM, ETC1S for colour), but needs the KTX-Software `ktx`/`toktx` CLI installed. Fall back to WebP if it's missing, and say so.
- Targets: hero product GLB under ~3-5 MB; textures 2048 desktop, 1024 mobile.

### 5. Load in Three.js (matches Blender's look)
```js
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.toneMapping = THREE.AgXToneMapping;           // same family as Blender's AgX
renderer.outputColorSpace = THREE.SRGBColorSpace;
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; // or the shot's HDRI
const loader = new GLTFLoader()
  .setDRACOLoader(new DRACOLoader().setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/'))
  .setKTX2Loader(new KTX2Loader().setTranscoderPath('/basis/').detectSupport(renderer));
const gltf = await loader.loadAsync('product.web.glb');
scene.add(gltf.scene);
```
Use the same HDRI as lookdev for `scene.environment` so the web model matches the renders. For a cinematic browser reveal or launch film from this GLB, hand off to `motion-product-reveal` (model path). For a landing page, embed the scene in the site and keep the pre-rendered MP4 as the poster or fallback on low-end phones.

## Rules
- Compositing is for finishing, not rescue. Fix lighting in 3D if the grade has to fight it.
- Always look at the composited frame and the encoded MP4 frame (extract one with `ffmpeg -ss 2 -i out.mp4 -frames:v 1 check.jpg`) before delivering.
- Deliver files with SendUserFile. Name outputs with aspect and resolution (`porsche_space_9x16_1080.mp4`).
- Say which Blender version the comp script ran on; API details in this area change every release.