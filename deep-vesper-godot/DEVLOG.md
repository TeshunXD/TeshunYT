# Deep Vesper (Godot) — dev log

## Why Godot
The first version (`../deep-vesper/`) was written in TypeScript with Three.js for the browser. It was rebuilt in Godot 4.7 so it can ship as a Windows `.exe` for a game launcher and still export to the web. Unreal and Unity could not be used in this environment (no editor, no licence activation).

## Architecture
| Script | Role |
| --- | --- |
| `data.gd` (autoload `Data`) | Items, recipes, base pieces, species, databank, fragments |
| `world.gd` (autoload `World`) | Baked heightfield, biomes, caves, solids grid, collision, raycasts |
| `game.gd` (autoload `Game`) | Global state, inventory, unlocks, story flags, versioned saves, settings, input map |
| `audio.gd` (autoload `Sfx`) | Every sound synthesised into `AudioStreamWAV`; 2D and 3D player pools; ambience |
| `ocean.gd` | Terrain mesh, water, caves, decor MultiMeshes, particles, lighting and fog |
| `entities.gd` | Resource nodes, fragments, pod, story sites, terminals, crates, interaction registry |
| `creatures.gd` | 12 species, procedural bodies, state machine, boids, pooling, AI level of detail |
| `player.gd` | Swimming, interior walking, piloting, survival stats |
| `interior.gd` | Walkable interiors made of AABBs, in a parent node's space, so they can move |
| `base.gd` | Grid habitat building, power, integrity, flooding, interior items |
| `vehicles.gd` | Skipper, Ardent, Wayfarer, Cradle, docking, upgrades |
| `ui.gd`, `slot.gd` | HUD, PDA, menus, crafting, drag-and-drop slots |
| `main.gd` | Boot, title, game loop, tools, interaction, story, autosave |

Rendering uses the Compatibility (OpenGL 3 / WebGL 2) renderer so the same project runs on low-end PCs and in browsers.

## Testing
- `tests/play_test.tscn` runs a full scripted session against the real game scene:
  1. Boot and title screen.
  2. Crafting, swimming, harvesting and scanning.
  3. Building a habitat, then entering it and placing interior items.
  4. Skipper driving and upgrades, then boarding and piloting the Wayfarer.
  5. Deploying the Cradle and spawning creatures in four biomes.
  6. Death and respawn, then the ending.
  7. Saving, reloading the scene and loading the save.

  It writes screenshots to `tests/out/play_*.png` and prints PASS/FAIL lines.
- `tests/render_test.tscn` renders six biome views.
- Headless runs use `xvfb-run` with llvmpipe software rendering, so screenshots show real output, not just a successful parse.

## Status (honest)
This is a playable vertical slice, not a finished commercial game. Every system in `FEATURES.md` marked `[x]` exists and was run by the automated test. Things that still need a person playing it:
- Balance: resource counts, drain rates, creature damage and power numbers are first guesses.
- Feel: swim and vehicle handling, and camera sway, have not been tuned by a human.
- Art: everything is procedural primitives and flat colours.
- Audio: synthesised placeholders.
- Long play sessions: there has been no multi-hour soak test for memory or performance.

## Log
- Rebuilt all systems from the web version in GDScript. The world bake takes about 1.5 s, the ocean build about 1 s.
- Fixed a caustic overflow (from the web build), base cell snapping, interior pools ejecting the player, and the Skipper hull hiding the cockpit view.
- Added automatic resolution scaling for slow GPUs.
