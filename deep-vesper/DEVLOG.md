# Deep Vesper — Dev Log

An original open-world underwater survival game for the browser (TypeScript, Vite, Three.js).
The world, creatures, story and audio are all generated in code.

## Status: work in progress — NOT finished

### Done and checked in a headless browser
- Boots to the main menu with no console errors (about 0.8 s).
- New Game puts you in Escape Pod 7. You can leave the pod and swim.
- The HUD shows health, oxygen, food, water, depth, temperature, the compass and quick slots.
- Fixed a caustic shader overflow that blew the screen out to white.

### Written, compiles, NOT yet tested in play
- Six biomes, the Glassstone Caverns (cave tunnels under sinkholes), and the Rimward Drop at the world's edge.
- Survival rules: oxygen, food, water, heat near vents, and crush depth.
- 12 original species. AI covers schooling, lurking, hunting, territory, fleeing and feeding, with spawn pooling and AI level of detail.
- Resources, a drag-and-drop inventory, crafting that shows missing materials, a scanner that unlocks blueprints from fragments, and the PDA databank and logs.
- Base building (modules, hatches, power, oxygen, integrity, lockers, fabricator, bunk, deconstruction).
- Vehicles: the Driftjet tool, the Skipper and Ardent subs, the Wayfarer vessel, and the Vehicle Cradle.
- Story sites, the Lumen Array ending, versioned save slots with backups, settings, and controller menu navigation.

### Next
- A full Playwright gameplay test: crafting, scanning, building, vehicles, save and load, death, and the ending.
- Fix whatever that test finds.
- FEATURES.md with checkboxes.
- Packaging for a game launcher, probably Electron or Tauri to make a Windows .exe.
