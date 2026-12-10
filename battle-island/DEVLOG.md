# Development log — Operation Battle Island

Persistent log so work can continue across sessions. Newest entries first.

## How to resume
    npm install
    npm run dev          # http://localhost:5173
    npm run typecheck
    npm run build && npm test    # builds dist/ then runs tests/smoke.mjs (Playwright, simulated gamepad)

Key files: `src/main.ts` (loop, menus, camera, HUD), `src/fighter.ts` (movement/combat/build/inventory),
`src/ai.ts` (bots), `src/world.ts` (island), `src/collision.ts`, `src/pieces.ts` (build grid),
`src/input.ts` + `src/settings.ts` (keyboard/mouse/gamepad), `src/audio.ts`, `src/storm.ts`, `src/loot.ts`, `src/fx.ts`.
Test hooks: `window.__game` (player, ctx, storm, pieces, setLook, startMatch). Bots with `frozen = true` skip AI.

## 2026-12-10 — Session 1: phases 1–12 first playable
- Built the whole first playable in one session (phases run back-to-back on the user's request).
- Fixed during testing:
  - Simulation ran in slow motion at low frame rates: added fixed sub-stepping (≤ 50 ms steps, up to 0.25 s per frame).
  - Menu button paused and immediately un-paused (held button seen as a new press by menu navigation): edge state is now primed on pause.
  - Xbox pads whose name contains "Wireless Controller" were shown PlayStation glyphs: Xbox ids are matched first.
  - Menu showcase stood behind a house: now picks an open lakeside spot automatically.
- Test result: `npm test` → 24/24 checks pass (see list below). Headless software rendering runs ~12 FPS; real GPU frame rate not measured.

## Feature acceptance checklist
Legend: ✅ works in browser + tested · 🟡 works, verified by observation/screenshot only · ⚠️ partial (see limitation)

| System | Status | Evidence / limitation |
|---|---|---|
| Rendering, sky, fog, shadows, water | 🟡 | screenshots 01, 02, 06 |
| Island: 7 named locations, roads, bridges, lake, river, mountain, forests | 🟡 | screenshots; minimap |
| Enterable buildings with interiors, 2-storey houses with ramps | 🟡 | towns are built from the build-piece system |
| Destructible trees/rocks/crates/cars/fences/house walls | 🟡 | harvesting and gunfire remove colliders |
| Movement: walk/run/sprint/jump/crouch/slide/fall/land, air control | ✅ | tests: move, jump, land, crouch |
| Camera orbit + collision + ADS zoom + sniper scope | ✅ | test: right stick turns camera; ADS |
| Procedural animation states incl. aim/shoot/reload/build/heal | 🟡 | original rig; no skeletal assets |
| Gamepad: detect, connect/disconnect, dead zone, analog, sensitivity, remap, vibration, glyphs, menu focus | ✅ | simulated pad; **no physical controller tested** |
| Weapons: AR, shotgun, SMG, sniper (projectile + drop), pistol; rarity, spread, bloom, recoil, reload, ammo | ✅ | tests: fire uses ammo, reload, damage |
| Health + shields, heals, eliminations, drops | ✅ | test: shots damage opponent |
| Building: wall/floor/ramp/roof, grid, preview, rotate, validation, cost, HP, destruction | ✅ | tests: wall + ramp placed with colliders |
| Editing: wall→door→window, floor→hole, ramp flip, reset | ✅ | test: edit changes piece |
| Loot: chests, ammo boxes, floor loot, rarity, pickup/drop/swap, inventory UI | 🟡 | |
| Storm phases, damage, timer, victory/defeat, end screen, career stats | ✅ | test: storm advances |
| Bots: drop, loot, roam, fight, strafe, build cover, heal, flee storm | ✅ | test: bots land; feed shows bot-vs-bot eliminations |
| Menus: main (live 3D showcase), locker, career, settings, controller, loading, pause, end | ✅ | test: menu, pause/resume |
| Audio: synthesized music, weapons, footsteps, reload, build, UI, storm, ambience, stingers; volume sliders | 🟡 | headless can't verify by ear |
| Performance: instancing, distance culling, adaptive resolution, quality presets, pooled FX | 🟡 | |

## Known limitations (honest list)
- **No React/R3F/Rapier**: plain DOM UI and a custom collision system (reasons in PROJECT_ROADMAP.md).
- **Building**: no structural-support collapse; roofs have no edits.
- **World damage persists** between matches in one page session; reload the page for a fresh island.
- **LOD**: distance culling, fog and quality presets; no mesh-swap LOD models.
- **Bots** steer directly and recover from getting stuck by jumping/detouring; there is no navmesh, so they can still snag in tight interiors.
- **Keyboard** bindings are fixed; controller buttons are remappable.
- **Inside the claude.ai viewer** pointer lock and the Gamepad API may be blocked by the frame's sandbox. Mouse falls back to drag-to-look. For controller play, run locally (`npm run dev`).
