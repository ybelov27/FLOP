# FLOP! Blender sources

Open [salmon.blend](salmon.blend) in Blender 5.3 to work on Finn, or [cover.blend](cover.blend) for the title shot. Press **F12** for a camera render. The browser uses the exports in [public](../public/), so players need only the game build.

Keep `art/` and `public/models/` together when moving the sources. The prop and world projects read their WebP maps from `public/models/props/` and `public/models/world/`. A plain filename holds base color, `-n` holds the tangent-space normal and `-r` holds roughness. The other projects embed any image textures they use. To check a move, open **File → External Data → Report Missing Files**.

## Find a model

The last column is relative to `public/models/` for GLBs. The two world files contain 38 objects marked as assets. In Blender's Asset Browser, choose **Current File** to browse the open library.

| Project | Generator | Contents | Browser export |
| --- | --- | --- | --- |
| [salmon.blend](salmon.blend) | [salmon.py](salmon.py) | Finn, wild salmon | `salmon.glb` |
| [fish.blend](fish.blend) | [fish.py](fish.py) | Gordon, goldfish | `fish.glb` |
| [koi.blend](koi.blend) | [koi.py](koi.py) | Sumi, longfin koi | `koi.glb` |
| [herring_gull.blend](herring_gull.blend) | [herring_gull.py](herring_gull.py) | Gull with separate wing pivots | `herring_gull.glb` |
| [chef.blend](chef.blend) | [chef.py](chef.py) | Chef | `chef.glb` |
| [hardware.blend](hardware.blend) | [hardware.py](hardware.py) | Cleaver and medal | `hardware.glb` |
| [props_garnish.blend](props_garnish.blend) | [props_garnish.py](props_garnish.py) | Kitchen props | `props/garnish.glb` |
| [props_coast.blend](props_coast.blend) | [props_coast.py](props_coast.py) | Coastal props | `props/coast.glb` |
| [world-kitchen.blend](world-kitchen.blend) | [world_kitchen.py](world_kitchen.py) | 20 kitchen modules | `world-kitchen.glb` |
| [world-coast.blend](world-coast.blend) | [world_coast.py](world_coast.py) | 18 coastal modules | `world-coast.glb` |
| [cover.blend](cover.blend) | [cover.py](cover.py) | Cycles title shot | `public/cover.webp` and `public/cover-phone.webp` |

## Make an edit

**Save manual edits under a new name before rebuilding.** The Python scripts construct the scenes from scratch and replace the matching Blender files and game exports. Put repeatable geometry and material edits in the generator. [fish_mesh.py](fish_mesh.py) shares mesh and material code across the fish, gull and hardware. [portable_blend.py](portable_blend.py) keeps file references relative when saving.

Preserve object names and origins. Finn faces −Z with +Y up in the exported model. [stage.js](../src/stage.js) bends his tail by local Z. The gull faces +X and its wings rotate around the roots of `WingL` and `WingR`. The hardware exporter applies modifiers and combines the parts into `Cleaver` and `Medal`. The prop exporters omit the studio floor. [props.js](../src/props.js) and [world.js](../src/world.js) apply shared textures and place the models along each route.

## Rebuild

Run these commands from the repository root in a POSIX shell. The examples use Blender 5.3.0 with its bundled Python and glTF exporter. Set `BLENDER=/Applications/Blender.app/Contents/MacOS/Blender` on macOS if Blender is outside your PATH.

Rebuild just Finn with this command.

```sh
"${BLENDER:-blender}" -b --factory-startup --disable-autoexec --python-exit-code 1 -P art/salmon.py
```

To regenerate all shared maps and ten game models, use a separate Python environment for the WebP generators. The versions below were tested with Python 3.12.

```sh
set -e
python3 -m venv .cache/art-env
.cache/art-env/bin/python -m pip install numpy==2.3.5 pillow==13.0.0
for name in world_textures props_textures props_garnish_maps props_coast_maps
do
  .cache/art-env/bin/python "art/$name.py"
done

for name in salmon fish koi herring_gull chef hardware props_garnish props_coast world_kitchen world_coast
do
  "${BLENDER:-blender}" -b --factory-startup --disable-autoexec --python-exit-code 1 -P "art/$name.py"
done
```

Use `npm run dev` to check the exports in the game after installing the project dependencies. Run `npm run build` to update the distribution packs.

## Render the title

Keep the checked-in `cover.blend` for its packed wood textures and build `salmon.blend` first. The cover script appends Finn from that file. For a quick lighting check, render a draft and read the output path printed by Blender.

```sh
"${BLENDER:-blender}" -b --factory-startup --disable-autoexec --python-exit-code 1 -P art/cover.py -- draft
```

| Arguments after `--` | Result |
| --- | --- |
| `draft` | 1152 × 648 PNG in the system temporary directory under `cover3d/` |
| `final setup` | Rebuilds the desktop `cover.blend` and skips rendering |
| `final` | Saves the scene and writes a 3840 × 2160 `public/cover.webp` |
| `final phone` | Writes a 1440 × 3120 `public/cover-phone.webp` and keeps the desktop scene |

Append `cpu` to force CPU rendering. Rendering a final image replaces its file in `public/`.

## Alternate covers

The two unlockable fish have individual poses, eye focus, lighting and portrait lens settings. Build Gordon from `fish.blend` and Sumi from `koi.blend`. Their WebP covers in `src/ui/` share the packed board textures from `cover.blend`. The following commands render the desktop and phone images in sequence and leave Finn's editable cover project untouched.

```sh
for fish in gordon sumi
do
  "${BLENDER:-blender}" -b --factory-startup --disable-autoexec --python-exit-code 1 -t 5 -P art/cover.py -- final "$fish"
  "${BLENDER:-blender}" -b --factory-startup --disable-autoexec --python-exit-code 1 -t 5 -P art/cover.py -- final "$fish" phone
done
```

## Menu artwork

The title lettering and brush masks are original paths textured with a deterministic grain pass. [ink.mjs](ink.mjs) prints the masks. [portraits.py](portraits.py) renders transparent close-ups of the three fish and the minted medal in Cycles. [icons.mjs](icons.mjs) packs the renders as WebP files.

Run these commands at the repository root after installing the npm dependencies. The portrait script reads the checked-in Blender projects and writes intermediate images under `.cache/cast-ui/final/`.

```sh
node art/ink.mjs
"${BLENDER:-blender}" -b --factory-startup --disable-autoexec --python-exit-code 1 -P art/portraits.py -- final
node art/icons.mjs
```

The chapter stills in [src/ui](../src/ui/) use the game's 3D scenes with cameras and lighting set up for the menu. The market sailboat was repositioned for this shot. The browser crops the same images into vertical chapter panels or wide strips on a phone. After replacing a chapter still, run `node art/chapter-previews.mjs` to update the embedded previews shown while larger images download. The fish locker uses the live game models.

## Art credits

The Blender generators in this directory create the models and procedural surfaces. The chopping block in the title uses Rob Tuytel's [Fine Grained Wood](https://polyhaven.com/a/fine_grained_wood) from Poly Haven, released under CC0. The game uses Poly Haven's CC0 [Kloofendal 48d Partly Cloudy Pure Sky](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) and [Industrial Sunset Pure Sky](https://polyhaven.com/a/industrial_sunset_puresky) for outdoor lighting in [light.js](../src/light.js).
