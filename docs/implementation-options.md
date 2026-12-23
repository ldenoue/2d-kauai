# Giulia Saves Kauai — implementation recommendation

## Recommendation

Build the game with **Phaser 4.3 + TypeScript + Vite**, using Phaser Arcade Physics.

This project is a direct match for Phaser: a browser-first 2D platformer with sprite animations, simple rectangular collisions, collectibles, falling hazards, camera following, audio, keyboard/touch input, and layered parallax. Phaser provides all of those systems together. Keep ordinary website UI outside the game canvas only where useful (for example, a page shell or privacy links); keep moment-to-moment game state inside Phaser.

Suggested baseline:

- Logical viewport: 960 × 540, scaled to fit the browser while preserving 16:9.
- World width: 5,016 px for the three current 1,672 px panels.
- Physics: Arcade Physics; use hand-authored rectangles/polygons rather than collisions inferred from painted pixels.
- Camera: follow Giulia horizontally with a small dead zone and soft interpolation.
- Controls: arrows/WASD + space on desktop; left/right/jump touch controls on mobile.
- Art: nearest-neighbor filtering and integer camera pixels for the crisp pixel-art look.
- Deployment: a static Vite build works on Cloudflare Pages, Netlify, Vercel, GitHub Pages, or S3/CDN.

## Engine comparison

| Option | Fit | Trade-off |
| --- | --- | --- |
| **Phaser 4.3** | Best choice | Complete web-game framework: Arcade Physics, cameras, animations, input, scenes, tilemaps, and parallax scroll factors. |
| **PixiJS 8** | Excellent renderer, weaker fit | Fast and flexible rendering, but it is not a full game engine. We would need to choose/integrate physics, collision handling, scenes, input conventions, and level tooling. |
| **Excalibur.js** | Good second choice | Friendly TypeScript-first engine with physics and tilemaps, but it remains pre-1.0 and documents that breaking changes can occur. |
| **Kaboom.js** | Do not start a new project with it | Its own site says it is no longer maintained. |

## Using the supplied parallax layers

The `giulia_saves_kauai_parallax` art removes the original layering limitation. It supplies four aligned 1,672 × 941 px images: opaque sky plus transparent mountains, forest, and near foliage. Production copies and a layer manifest live in `assets/backgrounds/`.

For the prototype, render them as camera-sized Phaser `TileSprite`s fixed to the camera, and update each layer's horizontal `tilePositionX` from the camera position at a different rate. This keeps the viewport covered regardless of level length and separates decorative motion from physics coordinates.

The playable level is 5,016 px wide, but each parallax source is 1,672 px wide. Repeating it three times is fine for the prototype, although recognizable mountain and tree formations will recur and edge seams should be checked while moving. For the final art pass, either make every layer seamlessly tileable or create unique 5,016 px-wide versions.

Keep the original level-panel ground or separate terrain sprites at world speed for collisions. Never attach collisions to the parallax images.

Suggested final layer speeds:

| Layer | Camera scroll factor |
| --- | ---: |
| Sky/clouds | 0.08 |
| Mountains | 0.22 |
| Forest | 0.50 |
| Playable terrain, hazards, collectibles | 1.00 |
| Near decorative foliage | 1.00 (world-aligned so openings match holes) |

## Asset assessment

The supplied `giulia_character_sheet.png` already satisfies the character request: golden skin, warrior-style green top and shorts, coral headband, and 12 transparent frames covering idle/blink/crouch/jump/run/fall/land/collect/celebrate. The production copy and metadata live in `assets/characters/`.

At runtime, load it as a 4 × 3 sheet of 362 × 362 px cells, display it around 45% size, and horizontally flip it for left movement. Use a smaller stable physics body instead of the full transparent 362 px cell so hair and pose changes do not make collisions feel inconsistent.

## Gameplay model for the first playable build

- Plastic/paper pickup: score increase, short sparkle, pickup sound.
- Rooster or hen touch: score increase and a brief bird reaction; make birds overlap triggers, not solid obstacles.
- Coconut: warning cue, release, falling animation, then crack/despawn; damage or reset Giulia on contact.
- Logs/rocks: static colliders with slightly forgiving hitboxes.
- Checkpoints: one at each panel boundary so the 5,016 px level does not restart from the beginning.
- Win condition: reach the end after collecting a target percentage of litter; show collected/available counts rather than requiring a perfect run.

## Sources checked (December 22, 2026)

- Phaser overview and current documentation: https://www.phaser.io/oss/docs
- Phaser 4.3 release: https://phaser.io/news/2026/12/phaser-v4-3-0-arrakis-released
- Phaser Arcade Physics: https://phaser.io/oss/docs/phaser/concepts/physics/arcade
- Phaser cameras and parallax scroll factors: https://phaser.io/oss/docs/phaser/concepts/cameras
- PixiJS architecture: https://pixijs.com/8.x/guides/basics/architecture-overview/
- Excalibur overview and physics: https://excaliburjs.com/ and https://excaliburjs.com/docs/physics/
- Kaboom maintenance notice: https://kaboomjs.com/
