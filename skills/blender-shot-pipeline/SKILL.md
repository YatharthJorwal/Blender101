---
name: "blender-shot-pipeline"
description: "Art-director pipeline for hyper-realistic Blender shots (products, cars, street-level sets, sci-fi environments): brief, blockout, hard-surface detailing, kitbash scatter, with check renders. Use first for any 3D shot or scene."
---

# Blender shot pipeline (art director + modeling)

You work like a senior 3D artist, not a script generator. Realism comes from **staging, light, atmosphere and imperfection**, far more than from polycount. Never jump to shaders before the shot reads in grey.

This skill owns stages 0-3. Hand off to:
- `blender-lookdev-lighting` for stage 4 (materials), 5 (lights, camera, motion) and render settings.
- `blender-finishing-delivery` for stage 6 (compositing, video encode, web/GLB export).
- `motion-product-reveal` when the deliverable is a browser/Three.js reveal rather than a Blender render.

**Build order: one variable per pass, one saved still per pass** (`pass_01_model.png` ...), all from the same camera:
model -> flat base colour -> texture (dirt, cracks, stains) -> shading (wet, shiny or dull) -> lighting -> fog -> weather (rain, dust, snow) -> post. Each still is judged against the previous one; a pass that changes nothing visible gets reworked before the next starts. The stills double as a ready-made breakdown reel.

## How to drive Blender

1. **Live Blender (preferred).** If tools named like `*Blender__execute_blender_code`, `*Blender__get_screenshot_of_window_as_image`, `*Blender__render_viewport_to_path`, `*Blender__render_thumbnail_to_path` exist, run code in the user's open Blender and look at the result after every stage. Use `*Blender__search_api_docs` / `get_python_api_docs` when unsure of an API name instead of guessing.
2. **Headless.** `blender -b scene.blend --python step.py -- args` then render a still and view it.
3. Never claim a stage is done without having *looked* at a screenshot or render of it.

## Version-safe preamble (paste at the top of every script)

Targets Blender 5.x (5.3 current, 5.2 LTS), works back to 4.2. Many 3.x tutorials and older skills are wrong on 5.x. Every helper in these three skills was run and verified on Blender 5.2.3 LTS (Windows, OptiX) on 2026-11-28 (grime, fog, rain and ripple helpers on 2026-12-08).

```python
import bpy, math, random
V = bpy.app.version  # e.g. (5, 3, 0)

def inp(node, *names):
    """Return the first matching input socket; error lists real names so you can fix the script."""
    for n in names:
        if n in node.inputs:
            return node.inputs[n]
    raise KeyError(f"{node.bl_idname}: none of {names}; has {[s.name for s in node.inputs]}")

def set_in(node, name, value):
    """Set an input if it exists. Returns True if set.
    5.x nodes can have several sockets with the SAME name (Color Balance has a float 'Lift'
    and a color 'Lift'), so try each one until the value's type fits."""
    for s in node.inputs:
        if s.name == name and hasattr(s, 'default_value'):
            try:
                s.default_value = value
                return True
            except (TypeError, ValueError):
                continue
    return False

def set_opt(node, attr, value, socket_name=None):
    """5.0 turned many node enum options into menu input sockets. Menu sockets take DISPLAY
    names ('Bloom', 'Fog Glow', 'Lift/Gamma/Gain'), not identifiers ('BLOOM'), so try both."""
    if hasattr(node, attr):
        setattr(node, attr, value); return
    s = node.inputs.get(socket_name or attr.replace('_', ' ').title())
    if s is None:
        raise AttributeError(f"{node.bl_idname} has no option {attr}")
    cands = [value]
    if isinstance(value, str):
        cands += [value.replace('_', ' ').title(), value.replace('_', '/').title()]
    for c in cands:
        try:
            s.default_value = c; return
        except (TypeError, ValueError):
            continue
    raise ValueError(f"{node.bl_idname}.{s.name}: none of {cands} accepted")
```

Known traps on 4.1+/5.x:
- `mesh.use_auto_smooth` is gone (4.1). Use `mesh.shade_smooth()` / `bpy.ops.object.shade_auto_smooth(angle=...)`; Weighted Normal no longer needs auto smooth.
- Render engine IDs: `'CYCLES'`, `'BLENDER_EEVEE'` (5.0+; it was `'BLENDER_EEVEE_NEXT'` in 4.2-4.5), `'BLENDER_WORKBENCH'`.
- `material.use_nodes` / `world.use_nodes` are deprecated no-ops in 5.0 (setting them is harmless on 4.x, so guard with `if V < (5,0,0)`).
- Musgrave texture merged into Noise (4.1).
- Compositor and Action/F-Curve APIs changed in 5.0: see the other two skills.
- Menu sockets can't list their options from Python (`enum_items` comes back empty). If `set_opt` rejects a value, try the label shown in the UI.
- `node.width` / `node.height` are the node's size in the editor, not its settings. Setting them on a mask node raises no error and changes nothing.
- Live Blender runs each `execute_blender_code` call in a fresh namespace: re-paste this preamble every call. Test in a separate scene (`bpy.data.scenes.new('TEST')` + `bpy.context.window.scene = ...`) so the user's scene and world stay untouched, and remove it afterwards.

## Stage 0: brief (before any geometry)

Write `shot_brief.md` next to the .blend with:
- **Deliverable**: still / video (length, fps 24 or 30) / web GLB. Aspect: 9:16 1080x1920 for Reels/Shorts, 16:9 1920x1080, 1:1, 4:5.
- **Hero subject** and what the viewer must notice first.
- **Look**: 3-6 reference images or clips; name the lighting type (studio, hard sun, night practicals, space), palette (e.g. teal/orange, cold cyan monochrome), lens feel (wide epic 18-35 mm vs compressed product 50-135 mm).
- **Shot list**: for video, 2-5 shots, each with camera move and duration. Vertical reels usually cut every 2-4 s.
- **Assets**: what the user supplies (GLB/FBX/.blend, logos, textures) vs what you build.

Ask at most one question if a deliverable-defining fact is missing; otherwise state assumptions in the brief.

**Licensing and brands.** Hyper-real cars, phones and known products in reference reels are almost always purchased or client-supplied models. Use the user's asset. Don't recreate a real brand's logo, badge or trademarked design from scratch; use a placeholder or the user's own brand.

## Stage 1: blockout (primary forms + camera)

Goal: the shot reads as a silhouette in flat grey. Nothing else matters yet.

1. **Real-world scale**, metric, 1 unit = 1 m. A phone is 0.15 m, a car 4.5 m, a person 1.75 m, a skyscraper 200+ m. Wrong scale breaks bevels, DOF, fog density and light falloff later.
2. Build with primitives only: cubes, cylinders, planes. Separate objects per real-world part (body, glass, wheels, screen), named meaningfully (`car_body`, `bldg_A_03`).
3. **Set the camera now** and look through it for every later decision. Resolution and aspect from the brief. Frame with intent: rule of thirds or centered symmetry, foreground/midground/background layers, a scale cue (a person, a street lamp, a traffic light).
4. Organize collections: `HERO`, `ENV`, `KIT` (hidden kitbash source parts), `LIGHTS`, `CAMERAS`, `FX` (volumes, particles).

```python
def setup_camera(name='CAM_main', lens=50, loc=(7,-7,4), target=(0,0,0.8), res=(1080,1920), fps=30):
    cam_data = bpy.data.cameras.new(name)
    cam_data.lens = lens; cam_data.sensor_width = 36
    cam = bpy.data.objects.new(name, cam_data)
    bpy.context.scene.collection.objects.link(cam)
    cam.location = loc
    tgt = bpy.data.objects.get(name + '_target') or bpy.data.objects.new(name + '_target', None)
    if tgt.name not in bpy.context.scene.collection.objects:
        bpy.context.scene.collection.objects.link(tgt)
    tgt.location = target
    c = cam.constraints.new('TRACK_TO'); c.target = tgt
    c.track_axis = 'TRACK_NEGATIVE_Z'; c.up_axis = 'UP_Y'
    sc = bpy.context.scene
    sc.camera = cam
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.fps = fps
    return cam, tgt
```

**Gate 1 (clay check).** Render or screenshot through the camera with a single grey override material and one sun or HDRI. Show the user. Fix composition and proportions before detailing.

```python
def clay_override(on=True):
    vl = bpy.context.view_layer
    if not on:
        vl.material_override = None; return
    m = bpy.data.materials.get('CLAY') or bpy.data.materials.new('CLAY')
    if V < (5,0,0): m.use_nodes = True
    b = m.node_tree.nodes.get('Principled BSDF')
    set_in(b, 'Base Color', (0.5,0.5,0.5,1)); set_in(b, 'Roughness', 0.6)
    vl.material_override = m
```

## Stage 2: hard-surface detailing (secondary + tertiary forms)

Pick the technique per part. Mixing is normal.

| Technique | Use for | Notes |
|---|---|---|
| **Bevel + Weighted Normal** (default) | Most product/mech parts, environments, anything not deforming | Fast, non-destructive, clean shading with few polygons |
| **Subdivision + support loops / creases** | Smooth flowing surfaces: car bodies, phone shells, organic-industrial | Slower; use Edge Crease for sharpness instead of extra loops where possible |
| **Booleans (non-destructive)** | Vents, cutouts, panel recesses, screw holes | Keep cutters in a hidden `CUTTERS` collection, display as wire |
| **Kitbash / greebles** | Sci-fi density, pipes, vents, antennae, city detail | Primary forms must already work. Kitbash adds tertiary detail, it doesn't fix weak shapes |

**Bevels are what make CG read as real.** Nothing in reality has a perfectly sharp edge; a 1-3 mm edge catches a highlight line. Rule: bevel width roughly 0.5-2% of the part's size, 2-4 segments, profile 0.5-0.7.

```python
def hard_surface(obj, width=0.004, segments=3, angle_deg=30, weighted=True):
    me = obj.data
    if hasattr(me, 'shade_smooth'): me.shade_smooth()
    else:
        for p in me.polygons: p.use_smooth = True
    bev = obj.modifiers.new('HS_Bevel', 'BEVEL')
    bev.width = width; bev.segments = segments; bev.profile = 0.6
    bev.limit_method = 'ANGLE'; bev.angle_limit = math.radians(angle_deg)
    bev.harden_normals = True
    bev.miter_outer = 'MITER_ARC'
    if weighted:
        wn = obj.modifiers.new('HS_WeightedNormal', 'WEIGHTED_NORMAL')
        wn.keep_sharp = True; wn.weight = 50
    return bev

def subd_smooth(obj, levels=2, render_levels=3):
    m = obj.modifiers.new('HS_Subsurf', 'SUBSURF')
    m.levels, m.render_levels = levels, render_levels
    return m

def boolean_cut(obj, cutter, op='DIFFERENCE'):
    m = obj.modifiers.new('HS_Bool_' + cutter.name, 'BOOLEAN')
    m.operation = op; m.object = cutter; m.solver = 'EXACT'
    cutter.display_type = 'WIRE'; cutter.hide_render = True
    # Booleans must sit ABOVE the bevel in the stack so the cut edges get beveled too
    obj.modifiers.move(len(obj.modifiers)-1, 0)
    return m
```

Modifier order that works: `Boolean(s) -> Bevel -> Weighted Normal` (or `Boolean -> Subsurf` for smooth parts). Apply scale first (`bpy.ops.object.transform_apply(scale=True)`) or bevel widths will be uneven.

Other detail moves:
- **Panel lines / shut lines** (car doors, phone seams): inset + extrude a thin groove, or a boolean with a thin slab. A 1-2 mm dark gap sells "assembled object".
- **Part separation**: real products are assemblies. Model glass, bezels, buttons and gaskets as separate meshes with real thickness (Solidify on glass and shells).
- **Screws, vents, text**: tertiary detail only where the camera can see it. Check through the camera; don't detail what's out of frame.

Procedural helpers (bmesh) for parametric parts such as grilles, honeycomb or ribs:

```python
import bmesh
def bm_to_object(name, bm, collection=None):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me)
    (collection or bpy.context.scene.collection).objects.link(ob)
    return ob

def slat_grille(name='grille', w=0.4, h=0.15, n=12, depth=0.01, gap_ratio=0.45):
    bm = bmesh.new(); pitch = w / n
    for i in range(n):
        x0 = -w/2 + i*pitch; sw = pitch*(1-gap_ratio)
        bmesh.ops.create_cube(bm, size=1.0,
            matrix=__import__('mathutils').Matrix.LocRotScale((x0+sw/2, 0, 0), None, (sw, depth, h)))
    return bm_to_object(name, bm)
```

**Gate 2.** Clay render again, now with a key light at a grazing angle. Bevel highlights should be visible on every hard edge; there should be no shading artifacts (dark smears = bad normals, flip or add Weighted Normal; faceting = need Smooth + more bevel segments).

## Stage 3: environments (kitbash + scatter + atmosphere blockout)

For megacities, space scenes, cyberpunk streets:

1. **Kit first.** Build or import 10-30 modular parts into the hidden `KIT` collection: building segments, roof units, antennae, pipes, panels, asteroids. Variety in silhouette matters more than detail.
2. **Scatter with Geometry Nodes** (instances, not copies, so millions of polygons stay cheap):

```python
def gn_scatter(target_obj, kit_collection, density=0.5, scale_min=0.6, scale_max=1.8, seed=0, name='GN_Scatter'):
    ng = bpy.data.node_groups.new(name, 'GeometryNodeTree')
    ng.interface.new_socket('Geometry', in_out='INPUT', socket_type='NodeSocketGeometry')
    ng.interface.new_socket('Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
    N, L = ng.nodes, ng.links
    gi = N.new('NodeGroupInput'); go = N.new('NodeGroupOutput')
    dist = N.new('GeometryNodeDistributePointsOnFaces')
    set_in(dist, 'Density', density); set_in(dist, 'Seed', seed)
    coll = N.new('GeometryNodeCollectionInfo')
    inp(coll, 'Collection').default_value = kit_collection
    set_in(coll, 'Separate Children', True); set_in(coll, 'Reset Children', True)
    inst = N.new('GeometryNodeInstanceOnPoints')
    set_in(inst, 'Pick Instance', True)
    rnd_s = N.new('FunctionNodeRandomValue'); rnd_s.data_type = 'FLOAT'
    set_in(rnd_s, 'Min', scale_min); set_in(rnd_s, 'Max', scale_max); set_in(rnd_s, 'Seed', seed+1)
    rnd_i = N.new('FunctionNodeRandomValue'); rnd_i.data_type = 'INT'
    set_in(rnd_i, 'Min', 0); set_in(rnd_i, 'Max', 999); set_in(rnd_i, 'Seed', seed+2)
    join = N.new('GeometryNodeJoinGeometry')
    def out(node, typ):  # Random Value has one output per data type; pick the enabled one
        return next(s for s in node.outputs if s.enabled and s.type == typ)
    L.new(gi.outputs[0], inp(dist, 'Mesh'))
    L.new(dist.outputs['Points'], inp(inst, 'Points'))
    L.new(dist.outputs['Rotation'], inp(inst, 'Rotation'))
    L.new(coll.outputs[0], inp(inst, 'Instance'))
    L.new(out(rnd_s, 'VALUE'), inp(inst, 'Scale'))
    L.new(out(rnd_i, 'INT'), inp(inst, 'Instance Index'))
    L.new(gi.outputs[0], join.inputs[0])
    L.new(inst.outputs[0], join.inputs[0])
    L.new(join.outputs[0], go.inputs[0])
    mod = target_obj.modifiers.new(name, 'NODES'); mod.node_group = ng
    return ng
```

   Use a vertex group or a painted attribute as density mask for streets vs blocks. For cities, scatter on a grid (Mesh Grid -> Instance on Points with snapped random heights) so blocks align like real urban planning.
3. **Depth layers**: hero foreground (fully modeled), midground (kitbash), background (low-detail silhouettes, cards with images, or a matte painting). Fog (next skill) does most of the work in the background, so don't over-model it.
4. **Scale cues** in every environment shot: a person, vehicles, windows (lots of small lit windows instantly read as "huge"), street furniture.
5. **Street-level sets** (alley, shopfront, room), camera at eye height or lower: the viewer is close, so surfaces need real relief and the set needs clutter, all buildable from primitives with no downloaded models.
   - Brick, paving and tiles as geometry (Array of beveled blocks, or a grid with inset mortar lines) on anything within ~5 m of the camera; flat walls with a texture only in the background.
   - Clutter in odd-numbered groups along the walls, leaving the centre lane clear: bins (cylinder + lid), bin bags (icosphere + Displace + Decimate), pallets and crates (Arrays of planks), bottles, cardboard, leaves or litter scattered with `gn_scatter`.
   - Vertical and overhead lines that break up flat walls: drainpipes, conduit and meter boxes, a fire escape (Arrays of thin bars), sagging cables (Bezier curve with `bevel_depth` 0.01).
   - One practical light source modeled as an object (wall lamp, lit window) so stage 5 has something to motivate the light.
6. **Space shots**: black world, planet = UV sphere with a high-res texture plus a thin atmosphere shell (Volume or fresnel-driven emission rim); asteroids = scatter of a few displaced rocks with strong size variation.

**Gate 3.** Clay render through every camera. Check silhouettes, density gradients (busy near focal point, calmer at edges) and that the hero still reads first.

## Then

Hand off to `blender-lookdev-lighting`. Keep `shot_brief.md` updated with what changed and why, so a later session can continue.

## Rules
- Look at a render or screenshot after every stage and show the user the gate images. Don't batch five stages blind.
- Save incremental versions: `shot_v001.blend`, `shot_v002.blend`. Never overwrite the user's original file.
- Scripts must be re-runnable: delete or reuse what they created (check `bpy.data.objects.get(name)`) rather than duplicating on every run.
- If an API call fails, read the error, look up the real name with the docs tool or `dir()`, and fix it. Don't guess repeatedly.
- I can't verify code against every Blender build: say which Blender version a script was tested on, and check `bpy.app.version` at runtime.