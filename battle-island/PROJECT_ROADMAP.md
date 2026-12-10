# Operation Battle Island: build a playable browser 3D battle royale

## Context

An original single-player battle royale (player vs AI bots) running in a desktop browser:
third-person movement, combat, building/editing, loot, storm, bots, menus, audio and full
gamepad support. All art, audio and names are original and procedural; no external assets.

**Stack (verified installed):** Node 22, Vite 5.4.11, TypeScript 5.6.3, three 0.170.0, zustand 4.5.5.
Plan format follows the `plan-pipeline` skill (Chevis-Zhou/agent-skills): phases with
verification steps and a State Sync log. The skill contains only instructions; no scripts were run.

**Deliberate deviations from the preferred stack (and why):**
- **No React / React Three Fiber.** Menus and HUD are plain DOM + CSS; the game loop is
  imperative Three.js. This avoids per-frame React reconciliation and keeps gamepad focus
  navigation simple. React can be added later for menus without touching gameplay code.
- **No Rapier.** Collision is a custom, deterministic system: terrain heightfield + axis-aligned
  boxes in a spatial hash + sloped surfaces for ramps/roofs. Building pieces are grid-aligned, so
  AABBs are exact for walls/floors; ramps use an analytic slope. This is cheaper than a WASM
  physics world, and identical logic is used by player, bots, bullets and camera.
- **zustand (vanilla store)** holds UI-facing match state (HUD, menus); simulation state lives in
  plain objects for speed.
- **Post-processing:** ACES tone mapping, fog and a CSS vignette only. A full EffectComposer
  bloom pass was dropped for frame-rate stability.

**Multiplayer readiness:** every actor (player and bots) is a `Fighter` driven by an `Intent`
object (move, look, fire, build…). The player's intent comes from input, bots' from `ai.ts`.
A network client would supply remote intents the same way. Bots are labelled as bots in the UI.

Execution discipline (adapted): the user asked for continuous building in one session, so phases
run back-to-back; each still ends with verification and a State Sync entry.

## Phase 1 — Foundation and rendering
Vite + TS project, renderer, loop, resize, quality settings, store, debug handle `window.__game`.
**Accept:** `npm run build` passes; `npx tsc --noEmit` passes; page loads with zero console errors.

## Phase 2 — Island and environment
Heightfield island (hills, mountain, lake, river), water, roads + bridges, 6 named locations with
enterable buildings, instanced forests/rocks, destructible trees/rocks/crates, sky + sun + fog.
**Accept:** player can walk between all named locations; buildings have interiors and colliders;
trees/rocks lose health and disappear when harvested.

## Phase 3 — Player movement and camera
Walk/sprint/jump/crouch/slide/fall/land, accel/decel, air control, ground detection, step-up,
camera orbit with collision, procedural animation state machine (idle, walk, run, sprint, jump,
fall, land, crouch, slide, aim, shoot, reload, build).
**Accept:** automated test moves player with keys and position changes; jump leaves ground and
lands; camera never goes through walls (camera ray vs colliders).

## Phase 4 — Controller integration
Gamepad API polling, connect/disconnect, radial dead zones, analog move, sensitivity, remapping,
vibration, menu focus navigation, live button prompts (Xbox / PlayStation / keyboard glyphs).
**Accept:** simulated gamepad (stubbed `navigator.getGamepads`) can: navigate menu and start a
match, move, look, jump, fire, aim, switch weapon, enter build mode and place a piece.

## Phase 5 — Weapons and combat
AR, shotgun, SMG, sniper (projectile with drop), pistol; rarity; spread/bloom, recoil, reload,
ammo types, headshots, health + shields, eliminations, weapon drop/pickup.
**Accept:** firing reduces ammo, reload refills from reserve, hits damage bots, shields absorb
first, elimination drops loot.

## Phase 6 — Building and editing
4 m grid wall/floor/ramp/roof; preview (valid/invalid colour); rotation; overlap validation;
material cost (wood/stone/metal with different HP); damage/destruction; edit (wall→door→window,
floor→hole, ramp flip) and reset.
**Accept:** placed pieces block movement and bullets; ramp can be walked up; destroyed pieces
remove colliders; edits change colliders.

## Phase 7 — Loot and inventory
5 slots + harvest tool, ammo, heals, shields, materials, floor loot, chests, ammo boxes,
rarity colours, randomized distribution, pickup prompts, drop.
**Accept:** opening a chest spawns items in world; picking up changes inventory and HUD.

## Phase 8 — Storm and match logic
Sky-drop spawn with glider, storm phases (wait/shrink), damage ramp, timer, elimination feed,
players left, victory/defeat, end screen, career stats (localStorage).
**Accept:** storm shrinks over time; outside damages; last alive wins; end screen shows stats.

## Phase 9 — AI opponents
States: drop, loot, roam, fight (strafe, cover, reload), heal, flee storm; perception with
line of sight; bots fight each other.
**Accept:** in an unattended simulated match bots loot, fight, and the match ends.

## Phase 10 — Menus, HUD, audio, polish
Main menu with live 3D background and character showcase, Locker, Career, Settings, Controller
menu, matchmaking/loading screen, HUD, pause, victory/defeat. Synthesized music + SFX, volumes.

## Phase 11 — Optimization and testing
Instancing, distance culling, shadow camera following player, adaptive resolution, pooled
effects; Playwright smoke + gamepad tests.
**Accept:** tests pass; no console errors; frame time recorded in headless run.

## Phase 12 — Integration and release
Production build, publish, README with controls and known limitations.

## Feature acceptance checklist
A feature is ticked only when it works in the browser, changes real game state, keeps other
systems working, has working controls (keyboard + gamepad), has visual feedback, and its test passes.
See `DEVLOG.md` for the live checklist.

## State Sync
(append after each phase)

**Phases 1–12: DONE (2026-12-10)** — first playable release built in one session.
- Verification: `npx tsc --noEmit` clean; `npm run build` OK; `npm test` 24/24 checks pass with zero console errors
  (Playwright + simulated standard gamepad; no physical controller was available).
- Deviations: no React/R3F/Rapier (see Context); animation is procedural; LOD is distance culling + quality presets.
- Fixes found by testing: fixed-step catch-up for low frame rates; pause-button carry-over; Xbox/PS glyph detection; menu showcase placement.
- Outstanding: see DEVLOG.md "Known limitations". Suggested next phases: navmesh for bots, structural support for builds,
  physical-controller pass, real-GPU frame-time profiling, multiplayer transport behind the Intent interface.
