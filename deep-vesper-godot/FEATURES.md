# Deep Vesper (Godot 4) — feature checklist

`[x]` = implemented and exercised by `tests/play_test.gd` or a render check.
`[~]` = implemented but only lightly tested, or simpler than a full version.
`[ ]` = not done yet.

All names, creatures, places, story and art are original to Deep Vesper. There are no imported assets: every mesh, material and sound is generated in code.

## World
- [x] 2.2 km ocean with 6 surface biomes plus caves and a rim zone: Sunlit Expanse, Kelp Maze, Forgotten Reefs, Crimson Shelf, Thermal Basin, Abyssal Trench, Glassstone Caverns, Rimward Drop
- [x] Baked heightfield seafloor with biome blending; three sinkhole entrances into tunnel caves
- [x] Caustics, depth- and biome-based fog, sunlight fading with depth, marine snow, bubbles
- [x] Swaying kelp, grass, fronds and anemones (vertex sway shader)
- [x] Day/night cycle (20 min) that drives sun, ambient light, caustics and solar power
- [x] Hazards: thermal vents (heat damage), crush depth, the rim predator, cave darkness
- [~] Performance: chunked MultiMesh decor with visibility ranges, pooled creatures and bubbles, AI level of detail, entity culling, automatic resolution scaling

## Player & survival
- [x] First-person swimming (sprint, up/down, fins, driftjet)
- [x] Walking in interiors: pod, habitats (ladders, moonpool), Wayfarer deck
- [x] Health, oxygen, food, water, temperature and pressure, with warnings and death causes
- [x] Death and respawn at the pod or a bunk; some raw resources are lost
- [x] Equipment: air tanks, fins, heat suit, pressure suit, rebreather

## Creatures (12 species)
- [x] Small: Glimmerfin and Reedkit (schools), Lanternpip, Chime Jelly
- [x] Medium: Frondlurker (ambush), Spinebar (defensive), Razorwake (hunter), Cragscuttle (territorial)
- [x] Large: Vaultback (grazer), Cinderray (vent ray), Hollowmaw (rim apex), Gloomwhisper (Array guardian)
- [x] State machine: wander, school, feed, lurk, patrol, guard, hunt, strike, retreat, flee, return
- [x] Schooling (boids), line of sight through terrain, territories, aggression build-up, disengaging, predator-on-prey feeding
- [x] Pooling, spawning and despawning around the player, AI tick rate drops with distance
- [~] Each species has its own procedural body and synthesised call, played in 3D audio

## Items, crafting, scanning
- [x] 60+ items, 45 recipes, stacks, tool charge
- [x] Inventory with drag and drop, click and controller actions, equipment slots, 5 quick slots
- [x] Fabricator (pod, habitat, Wayfarer) shows have/need counts and what is missing; craft timer
- [x] Hand Scanner: fragments, blueprints (13 fragment sets), databank entries for fauna, flora and sites
- [x] PDA: Inventory, Databank, Logs, Blueprints, Map

## Base building
- [x] Grid modules: corridor, hab room, glass dome, vertical shaft, moonpool, foundation
- [x] Wall fittings: hatch, window, hull brace. Interior items: locker, fabricator, analysis bench, bunk. Outside: solar array, vent tap
- [x] Ghost preview, green for valid and red for invalid, with the reason shown
- [x] Power (generation, storage, use), integrity versus depth, leaks and flooding, weld repair
- [x] Deconstruction with refunds and dependency checks
- [x] Habitat air requires power and a dry hull

## Vehicles
- [x] Driftjet (hand-held propulsor), Skipper (compact sub), Ardent (deep sub), Wayfarer (large vessel)
- [x] Vehicle Cradle deployable that builds them
- [x] Enter and exit, battery, hull damage, crush depth, lights, collision damage, weld repair, power cell swap
- [x] Three module slots: depth I/II, hull plating, efficiency coil
- [x] Docking: moonpool recharge, Skipper clamp under the Wayfarer
- [x] Wayfarer walkable deck with helm, fabricator, cargo hold and upgrade console
- [~] Vehicle HUD line (hull, battery, depth/crush, docked, flooded)

## Story
- [x] Original story: Halcyon Ward lifeboat, Redline Survey Camp, Lantern Facility, the Lumen Array and the Chorus
- [x] Radio logs, terminals, site markers on the compass and map, objective line
- [x] Ending: tune the relay with the Resonance Core to send the distress call; you can keep playing afterwards

## UI, audio, saves
- [x] Title, pause, settings (volumes, sensitivity, FOV, invert, FPS, quality), save/load slots, death, ending, loading
- [x] HUD: vitals, depth, temperature, clock, compass with markers, quick bar, prompts, scan bar, toasts, biome banner
- [x] Keyboard and mouse, plus controller (every menu action is a focusable button)
- [x] Synthesised sound effects, ambient drones that change with depth, engine hum, 3D creature calls
- [x] Versioned saves (v2 with migration), 3 manual slots plus autosave, .bak copy before every write, read-back check and restore on failure
- [x] Exports: Windows .exe preset, Web (no threads) preset

## Known gaps
- [ ] Hand-made art and audio (everything is procedural primitives)
- [ ] Tutorial beyond the objective line and hints
- [ ] Balancing pass over a full play-through by a human
- [ ] Rebindable controls in the settings menu
