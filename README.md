# FLOP — Fish to Go

**[Play in your browser](https://ybelov27.github.io/FLOP/)**

The chef at Fin & Son has just written **SALMON / TO GO** on a ticket. Finn takes the last two words literally.

[![FLOP title screen with Finn on the cutting board](docs/title.webp)](https://ybelov27.github.io/FLOP/)

A short single-player physics game. Send a salmon across hot pans, moving rafts and springboards. Take the delivery cart out of the kitchen, hitch a ride through Porto Limone and outsmart the gulls at Sunset Bay.

| Off the menu | Market mayhem | Pier pressure |
| --- | --- | --- |
| [![Aiming a jump over the sushi counter](docs/kitchen.webp)](docs/kitchen.webp) | [![Jumping for a medal in the floating market](docs/market.webp)](docs/market.webp) | [![Leaping past a gull over the bay](docs/pier.webp)](docs/pier.webp) |

## Getting to the sea

Hold to charge. Power rises and falls, so you can wait for another chance. Release when the landing ring turns green. If you come up short, give your tail one flick in midair.

| Action | Keyboard and mouse | Touch | Standard controller |
| --- | --- | --- | --- |
| Charge and jump | Hold Space or the left mouse button, then release | Touch, hold and release | Hold A, then release |
| Aim | A and D, left and right arrows, or drag | Slide sideways | Left stick or D-pad |
| Steer in flight | WASD or arrow keys | Use the tail flick for extra distance | Left stick |
| Tail flick | Space or click | Tap | A |
| Retry checkpoint | R | Retry arrow | Y |
| Pause | Escape or P | Pause icon | Start |
| Photo mode | V | Pause → Photo mode | Pause → Photo mode |

Use the arrow keys or D-pad to move through menus. Press **Enter** or **A** to choose and **Escape** or **B** to go back. In Settings, left and right change the rendering preset or adjust a volume slider. Press **F** for fullscreen where the browser supports it.

Aim assist starts on for touch and can be changed in **Settings**. It follows moving rafts while you charge. You still choose the takeoff time and can aim off-centre to dodge the cleaver.

* **Save stations.** Land in a sink to set a checkpoint. Use Continue to return there. Checkpoints, medals, settings and ghosts live in the current browser profile. Closing a private window or clearing site data can erase them.
* **Fish locker.** Collect three different medals to unlock Gordon the goldfish and all nine for Sumi the koi. Move the pointer or use the arrow keys to preview any fish. Click, tap or press Enter to equip an unlocked one. Each has its own title artwork and shares Finn’s jump physics.
* **Chapter select.** Check each location for a saved checkpoint, best time and collected medals. Finish a chapter to open the next one. Your receipt marks a new personal best.
* **Ghost races.** Finish a chapter in one session to record a rival. Choose Race ghost on the chapter screen and try to beat it. The fastest complete run under six minutes is kept for each chapter. A run resumed from a browser save can earn medals but cannot produce a complete recording.
* **Photo mode.** Freeze a jump, drag to orbit, and scroll or pinch to zoom. Save photo exports a PNG without controls. Use H to hide controls, V or Escape to return to pause, and M in play to mute.

## Graphics and audio

WebGL 2 is required. Start with **Cinematic** on a desktop or **Balanced** on a phone. Settings shows the actual internal and output dimensions, filter and optional frame counter.

| Preset | Rendering on a browser with HDR targets |
| --- | --- |
| Native | Full output resolution up to 8.29 megapixels, up to 4× MSAA and sharpening |
| Cinematic | Up to 2.35 megapixels internally, up to 4× MSAA, bloom and kitchen light shafts |
| Balanced | Up to 77% linear resolution, up to 2× MSAA, FSR 1 spatial upscaling |
| Performance | Up to 59% linear resolution and FSR 1 spatial upscaling |

The [renderer](src/light.js) uses PBR materials, HDR sky lighting, PCF soft shadows, depth-based contact shading, reflective water, fog, depth of field and ACES filmic tone mapping. [EASU and RCAS](src/upscale.js) reconstruct and sharpen reduced-resolution frames. The interface stays at browser resolution. In the locker and chapter introductions, Balanced and Performance can draw close-ups at a higher scale within their existing pixel budgets. Play returns to the selected preset. All gameplay frames are rendered locally. The game uses no vendor-specific frame generation or ray tracing. Browsers without floating-point color targets use a simpler direct rendering path.

Music and sound effects have separate levels. The original score, three ambient loops and fourteen effects were made with OpenAI Sound and mixed for the game. Web Audio starts on interaction.

## Run locally

Use Node.js 22.12 or later and npm. All game assets are in the repository. The [Blender projects and rebuild guide](art/README.md) are for editing the art.

```sh
npm ci
npm run dev
```

To serve the same static build used on GitHub Pages, run the following commands.

```sh
npm run build
npm run preview
```

The build uses relative URLs so it can live at a subpath. Three compressed launch packs carry the models and preview surfaces. Full-resolution surface maps stream after launch. The original model and texture files provide a fallback if a pack is damaged or the browser cannot decompress it. The Pages site publishes the contents of `dist/` from the root of the `gh-pages` branch with a `.nojekyll` file.

For a self-contained copy, run `npm run offline` and open `outputs/FLOP.html` in a WebGL 2 browser. This edition includes all models, full-resolution textures, fonts and sound. Browsers can restrict storage for local files, and progress is separate from the hosted site.

## Verification

* `npm test` runs the simulation, save, ghost and controller tests.
* `npm run verify` builds the game, serves it on loopback and runs the Chrome suites. Install Google Chrome first. Coverage includes keyboard focus and touch defaults, decoded menu artwork, all 41 platform jumps by pointer and touch, both unlocks, a complete ghost race, reopening the save, photo downloads, audio, damaged downloads and an induced WebGL reset.
* `npx playwright-core install webkit` followed by `npm run verify:webkit` runs the menu, desktop, tap, save, photo and audio suites in Playwright WebKit. The Chromium suite also exercises swipe cancellation and midair touch input.
* `npm run test:offline` plays the generated HTML with network access disabled.

Tests use isolated browser profiles and a controlled animation clock. The campaign pilot controls the same buttons, aim and release inputs used in play. Touch tests use mobile browser emulation. The controller tests use simulated gamepads.

## Credits

The original [Blender sources](art/) include Finn, Gordon, Sumi, the chef, a gull, props, environment modules and the Cycles title scene. [Art credits](art/README.md#art-credits) list Poly Haven’s CC0 skies and wood surface.

The distribution includes license notices for [Three.js](public/licenses/Three.txt), [AMD FidelityFX Super Resolution](public/licenses/FSR.txt), [meshoptimizer](public/licenses/Meshoptimizer.txt), [Anton](public/licenses/Anton.txt), [Barlow Condensed](public/licenses/Barlow-Condensed.txt) and [Manrope](public/licenses/Manrope.txt).
