# Blender101

Agent skills that teach Claude to work like a senior 3D artist in Blender: plan the shot, block it out, light it, add grime, fog and rain, composite, and deliver a video or a web-ready model. A fifth skill makes cinematic 3D product-reveal videos in the browser, no Blender needed.

Packaged as a Claude Code plugin. The skills are plain `SKILL.md` folders, so they also work in Claude.ai, the Claude desktop app, and other agents that read the Agent Skills format.

## What's inside

| Skill | Use it for |
|---|---|
| `blender-shot-pipeline` | Start here for any 3D shot. Brief, blockout, hard-surface detail, kitbash scatter, check renders after every pass. |
| `blender-lookdev-lighting` | PBR materials, dirt and wet surfaces, HDRI / studio / cinematic lighting, fog, rain, camera moves, Cycles and EEVEE settings. |
| `blender-finishing-delivery` | Compositing (bloom, grade, lens, Cryptomatte), MP4 for Reels and YouTube, high-to-low bake and glTF/GLB export for Three.js. |
| `blender-scripting` | Headless `bpy` scripts, batch processing, import/export from the command line. |
| `motion-product-reveal` | A 10–15 s "product emerges from darkness" film from a PNG cutout or GLB model, rendered to MP4 plus a live HTML version, with synthesized sound. |

The Blender skills target **Blender 5.x** (tested on 5.2 LTS) and fall back to 4.2+ through a version-safe preamble.

## Requirements

| For | You need |
|---|---|
| The Blender skills | [Blender](https://www.blender.org/download/) 4.2 or newer (5.x recommended), with `blender` on your `PATH` |
| Live control of your open Blender (optional, best results) | A Blender MCP server that exposes `execute_blender_code` and screenshot/render tools. Without it the skills run Blender headless. |
| Video delivery and `motion-product-reveal` | [ffmpeg](https://ffmpeg.org/download.html) on your `PATH` |
| `motion-product-reveal` | Python 3.9+, then `pip install -r requirements.txt` and `playwright install chromium` |

Check your setup:

```bash
blender --version
ffmpeg -version
python -c "import numpy, playwright; print('ok')"
```

## Install

### Claude Code (recommended)

Inside Claude Code:

```
/plugin marketplace add YatharthJorwal/Blender101
/plugin install blender@blender101
```

Restart Claude Code if the skills don't show up. Update later with `/plugin marketplace update blender101`.

### Claude Code, manual

Copy the folders from `skills/` into your personal skills folder:

```bash
git clone https://github.com/YatharthJorwal/Blender101
cp -r Blender101/skills/* ~/.claude/skills/
```

On Windows (PowerShell):

```powershell
git clone https://github.com/YatharthJorwal/Blender101
Copy-Item -Recurse Blender101\skills\* $HOME\.claude\skills\
```

Use `.claude/skills/` inside a project instead to share them with just that project.

### Claude.ai and the Claude desktop app

1. Zip each skill folder on its own (for example `blender-shot-pipeline.zip` containing the `blender-shot-pipeline/` folder).
2. Go to **Settings → Capabilities → Skills** and upload each zip.
3. Make sure code execution is turned on.

Note: in the web sandbox Claude can't reach a Blender on your computer, so the Blender skills work best in Claude Code or the desktop app's Code tab.

## Usage

Just ask. Claude picks the right skill from your request:

- "Make a hyper-real shot of a wet neon alley at night in Blender."
- "Add rain and fog to my scene and render a 1080×1920 Reel."
- "Bake this high-poly model down and export a GLB for my website."
- "Write a script that batch-converts every .blend in this folder to glTF."
- "Make a product reveal video for this headphone photo." (attach a PNG with a transparent background, or a GLB)

Claude renders a check image after every step and looks at it before moving on, so expect a few stills along the way.

## Troubleshooting

| Problem | Fix |
|---|---|
| `blender: command not found` | Add the Blender install folder to your `PATH`, or tell Claude the full path to `blender.exe` / `Blender.app/Contents/MacOS/Blender`. |
| Black or blank stills from `motion-product-reveal` | Run `playwright install chromium`, and open the page only through `render.py`. |
| Skill doesn't trigger | Name it: "use the blender-shot-pipeline skill to…". |

## Contributing

Issues and pull requests are welcome. If you change a Blender helper, say which Blender version you tested it on, and include a before/after render if it changes the look.

## License

[MIT](LICENSE) © 2026 Yatharth Jorwal.

`blender-scripting` is by terminal-skills under Apache-2.0, and `three-bundle.js` is three.js under MIT. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
