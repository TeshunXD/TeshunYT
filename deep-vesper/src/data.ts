// Static game data: items, recipes, base pieces, species, databank entries, story logs.
// Everything here is original to Deep Vesper.
export type ItemKind = 'resource' | 'material' | 'food' | 'drink' | 'tool' | 'equip' | 'deploy' | 'module' | 'story';
export type EquipSlot = 'tank' | 'feet' | 'body' | 'head';
export interface ItemDef { id: string; name: string; kind: ItemKind; color: string; glyph: string; stack: number; desc: string; food?: number; water?: number; heal?: number; slot?: EquipSlot; battery?: boolean }

const I = (id: string, name: string, kind: ItemKind, color: string, glyph: string, desc: string, extra: Partial<ItemDef> = {}): ItemDef => ({ id, name, kind, color, glyph, stack: kind === 'resource' || kind === 'material' || kind === 'food' || kind === 'drink' ? 10 : 1, desc, ...extra });

export const ITEMS: Record<string, ItemDef> = {};
[
  I('titanite', 'Titanite Ore', 'resource', '#a9b4c2', 'Ti', 'A pale, light metal ore found in loose rock nodules across the shallows.'),
  I('copper', 'Copper Ore', 'resource', '#d07a3d', 'Cu', 'Orange-green ore that conducts well. Wiring starts here.'),
  I('quartz', 'Quartz', 'resource', '#e6f2ff', 'Qz', 'Clear crystal used for glass.'),
  I('salt', 'Salt Crust', 'resource', '#f2ede0', 'Na', 'Mineral crust scraped from sand flats. Preserves food.'),
  I('coral', 'Coral Shard', 'resource', '#f08a9a', 'Cs', 'A brittle limestone shard broken from reef coral. Useful as a binder.'),
  I('kelpfibre', 'Kelp Fibre', 'resource', '#c89a3a', 'Kf', 'Tough strands cut from amber kelp stalks.'),
  I('bladder', 'Bladderpod', 'resource', '#9fd8b5', 'Bp', 'A swollen float-pod full of drinkable fresh water.'),
  I('lithium', 'Lithium', 'resource', '#c7c9e6', 'Li', 'Soft metal from deeper outcrops. Batteries and alloys.'),
  I('silver', 'Silver Ore', 'resource', '#d8dde6', 'Ag', 'Shining ore found in reef rubble. Fine electronics.'),
  I('magnetite', 'Magnetite', 'resource', '#4a4f5c', 'Mg', 'Heavy black ore that pulls on a compass needle.'),
  I('sulfur', 'Sulfur Bloom', 'resource', '#e6d84a', 'S', 'Yellow crystals that grow around thermal vents.'),
  I('nacre', 'Nacre Pearl', 'resource', '#f4e6f8', 'Np', 'Iridescent pearl from a giant reef clam.'),
  I('frondresin', 'Frond Resin', 'resource', '#a33a3a', 'Fr', 'Sticky red sap from Crimson Shelf frond-weed.'),
  I('lumen', 'Lumen Crystal', 'resource', '#7ab8ff', 'Lc', 'A glassstone shard that stores light and gives it back slowly.'),
  I('emberite', 'Emberite', 'resource', '#ff6a2a', 'Em', 'A rare ore formed in vent chimneys. Hot to hold even underwater.'),
  I('voidglass', 'Void Glass', 'resource', '#3b4a8a', 'Vg', 'Black glass from the trench floor. It is cold, dense and faintly ringing.'),
  I('fish_glimmer', 'Raw Glimmerfin', 'food', '#9fe0ff', 'Gf', 'Small, silvery and edible. Better cooked.', { food: 10, water: 4 }),
  I('fish_reedkit', 'Raw Reedkit', 'food', '#d6b86a', 'Rk', 'A bony kelp-dweller. Edible raw if you must.', { food: 14, water: 2 }),
  I('cooked_glimmer', 'Cooked Glimmerfin', 'food', '#ffcf8a', 'cG', 'Flaky and filling.', { food: 26, water: 0 }),
  I('cooked_reedkit', 'Cooked Reedkit', 'food', '#e6a65a', 'cR', 'Dense meat. Keeps you going.', { food: 34, water: -2 }),
  I('cured_fish', 'Salted Fish', 'food', '#e0d0b0', 'Sf', 'Preserved with salt. Makes you thirsty.', { food: 30, water: -6 }),
  I('kelp_bar', 'Kelp Ration', 'food', '#b8902a', 'Kr', 'Pressed kelp fibre. Bland, light and filling.', { food: 18, water: 2 }),
  I('water', 'Filtered Water', 'drink', '#7ad0ff', 'H2O', 'Clean water pressed from bladderpods.', { water: 30 }),
  I('saltwater', 'Distilled Water', 'drink', '#9fdcff', 'dW', 'Desalinated sea water.', { water: 22 }),
  I('medkit', 'Med Pack', 'food', '#ff5a6a', '+', 'Restores 50 health.', { heal: 50 }),

  I('ingot', 'Titanite Ingot', 'material', '#cfd8e6', 'Tt', 'Compressed titanite. Structural backbone of every build.'),
  I('glass', 'Glass', 'material', '#c8f0ff', 'Gl', 'Clear pane from fused quartz.'),
  I('wiring', 'Wiring Kit', 'material', '#ffb040', 'Wk', 'Copper wire on a fibre spool.'),
  I('battery', 'Battery', 'material', '#7de08a', 'Bt', 'Rechargeable cell for tools.', { battery: true }),
  I('powercell', 'Power Cell', 'material', '#4fd0a0', 'Pc', 'High-capacity cell for vehicles.', { battery: true }),
  I('lube', 'Binding Gel', 'material', '#9be0c0', 'Bg', 'Coral powder and resin. Seals joints and moving parts.'),
  I('chip', 'Logic Chip', 'material', '#4ab0ff', 'Ch', 'A silver-traced circuit board.'),
  I('enamel', 'Hardened Glass', 'material', '#a0e0ff', 'Hg', 'Glass toughened with nacre for deep windows.'),
  I('alloy', 'Deep Alloy', 'material', '#8a96c8', 'Da', 'Lithium and titanite bonded under heat. Takes real pressure.'),
  I('advwiring', 'Shielded Wiring', 'material', '#ffd060', 'Sw', 'Wiring wrapped in resin for heat and pressure.'),
  I('mesh', 'Fibre Mesh', 'material', '#d8b060', 'Fm', 'Woven kelp fibre. Light and flexible.'),

  I('knife', 'Survival Knife', 'tool', '#e0e6f0', 'Kn', 'Cut kelp, pry samples, defend yourself.'),
  I('scanner', 'Hand Scanner', 'tool', '#5ae0ff', 'Sc', 'Point at things and hold to analyse them. Fragments add to blueprints.'),
  I('torch', 'Dive Light', 'tool', '#fff2a0', 'Dl', 'A bright handheld lamp. Press F to toggle.'),
  I('builder', 'Habitat Builder', 'tool', '#ffa03a', 'Hb', 'Assembles base modules from materials in your inventory.'),
  I('repair', 'Weld Tool', 'tool', '#ff7a3a', 'Wt', 'Repairs hull damage on vehicles and bases.'),
  I('driftjet', 'Driftjet', 'tool', '#3affb0', 'Dj', 'A hand-held propulsor. Hold forward with it equipped to be pulled along fast.'),
  I('stasis', 'Pulse Emitter', 'tool', '#c08aff', 'Pe', 'Releases a startling light-and-sound pulse that makes nearby predators break off.'),

  I('tank', 'Air Tank', 'equip', '#7ac0ff', 'O2', '+30 seconds of oxygen.', { slot: 'tank' }),
  I('tank2', 'Dual Air Tank', 'equip', '#5aa0ff', 'O2+', '+75 seconds of oxygen.', { slot: 'tank' }),
  I('fins', 'Swim Fins', 'equip', '#ffd040', 'Fn', 'Swim 25% faster.', { slot: 'feet' }),
  I('thermsuit', 'Heat-Shield Suit', 'equip', '#ff8a40', 'Hs', 'Blocks scalding heat near vents.', { slot: 'body' }),
  I('reinsuit', 'Pressure Suit', 'equip', '#8090c0', 'Ps', 'Survive down to 500 m outside a vehicle.', { slot: 'body' }),
  I('rebreather', 'Rebreather Mask', 'equip', '#90e0c0', 'Rb', 'Oxygen lasts as long at depth as in the shallows.', { slot: 'head' }),

  I('baykit', 'Vehicle Cradle Kit', 'deploy', '#ffcf3a', 'Vc', 'Throw it onto open water to deploy a floating vehicle fabricator.'),
  I('mod_depth1', 'Depth Module I', 'module', '#7a9aff', 'D1', 'Raises a vehicle crush depth by 150 m.'),
  I('mod_depth2', 'Depth Module II', 'module', '#5a6aff', 'D2', 'Raises a vehicle crush depth by 350 m. Replaces Depth Module I.'),
  I('mod_armor', 'Hull Plating', 'module', '#9aa0b0', 'Hp', 'Takes 35% less damage.'),
  I('mod_eff', 'Efficiency Coil', 'module', '#7de08a', 'Ec', 'Uses 30% less battery.'),

  I('rescore', 'Resonance Core', 'story', '#b0e0ff', 'Rc', 'A tuned lumen lattice in an alloy cage. It answers when the Array speaks.'),
  I('arraykey', 'Array Tuning Fork', 'story', '#e0c0ff', 'Tf', 'A carved key found in the Lantern Facility. It fits the Array relay.'),
].forEach(d => (ITEMS[d.id] = d));

export type Station = 'fab' | 'bay';
export interface Recipe { id: string; out: string; n: number; cost: Record<string, number>; cat: string; station: Station; time: number; locked?: boolean; vehicle?: string }
const R = (out: string, cost: Record<string, number>, cat: string, extra: Partial<Recipe> = {}): Recipe => ({ id: extra.vehicle || out, out, n: 1, cost, cat, station: 'fab', time: 1.2, ...extra });
export const RECIPES: Recipe[] = [
  R('ingot', { titanite: 4 }, 'Materials'),
  R('glass', { quartz: 2 }, 'Materials'),
  R('wiring', { copper: 2, kelpfibre: 1 }, 'Materials'),
  R('battery', { copper: 1, coral: 1, salt: 1 }, 'Materials'),
  R('powercell', { battery: 2, lube: 1 }, 'Materials'),
  R('lube', { coral: 2, frondresin: 1 }, 'Materials'),
  R('chip', { silver: 1, wiring: 1, quartz: 1 }, 'Materials'),
  R('enamel', { glass: 1, nacre: 1 }, 'Materials'),
  R('alloy', { ingot: 1, lithium: 2, magnetite: 1 }, 'Materials'),
  R('advwiring', { wiring: 1, frondresin: 1, silver: 1 }, 'Materials'),
  R('mesh', { kelpfibre: 3 }, 'Materials'),

  R('water', { bladder: 1 }, 'Survival'),
  R('saltwater', { salt: 1, coral: 1 }, 'Survival'),
  R('cooked_glimmer', { fish_glimmer: 1 }, 'Survival'),
  R('cooked_reedkit', { fish_reedkit: 1 }, 'Survival'),
  R('cured_fish', { fish_reedkit: 1, salt: 1 }, 'Survival'),
  R('kelp_bar', { kelpfibre: 2, bladder: 1 }, 'Survival'),
  R('medkit', { mesh: 1, coral: 1, bladder: 1 }, 'Survival'),

  R('knife', { titanite: 2, salt: 1 }, 'Tools'),
  R('scanner', { battery: 1, titanite: 1 }, 'Tools'),
  R('torch', { battery: 1, glass: 1 }, 'Tools'),
  R('builder', { battery: 1, wiring: 1, titanite: 2 }, 'Tools', { locked: true }),
  R('repair', { battery: 1, sulfur: 1, titanite: 1 }, 'Tools'),
  R('driftjet', { battery: 1, ingot: 1, lube: 1 }, 'Tools', { locked: true }),
  R('stasis', { battery: 1, lumen: 1, wiring: 1 }, 'Tools', { locked: true }),

  R('tank', { titanite: 3 }, 'Equipment'),
  R('tank2', { tank: 1, ingot: 1, glass: 1 }, 'Equipment', { locked: true }),
  R('fins', { mesh: 1, kelpfibre: 1 }, 'Equipment'),
  R('thermsuit', { mesh: 2, sulfur: 2, advwiring: 1 }, 'Equipment', { locked: true }),
  R('rebreather', { mesh: 1, glass: 1, wiring: 1 }, 'Equipment', { locked: true }),
  R('reinsuit', { alloy: 2, mesh: 2, enamel: 1 }, 'Equipment', { locked: true }),

  R('baykit', { ingot: 2, lube: 1, battery: 1, mesh: 1 }, 'Deployables', { locked: true }),
  R('mod_depth1', { alloy: 1, magnetite: 2 }, 'Modules', { locked: true }),
  R('mod_depth2', { mod_depth1: 1, alloy: 2, emberite: 2 }, 'Modules', { locked: true }),
  R('mod_armor', { ingot: 2, lube: 1 }, 'Modules'),
  R('mod_eff', { chip: 1, wiring: 1 }, 'Modules', { locked: true }),
  R('rescore', { lumen: 4, alloy: 1, chip: 1, voidglass: 2 }, 'Story', { locked: true }),

  R('powercell', { ingot: 1, glass: 1, lube: 1, battery: 1 }, 'Vehicles', { station: 'bay', vehicle: 'driftjet_v', locked: true, time: 2.5 }),
  R('powercell', { ingot: 3, glass: 2, powercell: 1, lube: 1, wiring: 1 }, 'Vehicles', { station: 'bay', vehicle: 'skipper', locked: true, time: 4 }),
  R('powercell', { alloy: 3, enamel: 2, powercell: 2, chip: 1, advwiring: 1 }, 'Vehicles', { station: 'bay', vehicle: 'ardent', locked: true, time: 5 }),
  R('powercell', { ingot: 8, alloy: 4, enamel: 2, powercell: 3, chip: 2, mesh: 2 }, 'Vehicles', { station: 'bay', vehicle: 'wayfarer', locked: true, time: 6 }),
];
export const VEHICLE_NAMES: Record<string, string> = { driftjet_v: 'Driftjet (spare)', skipper: 'Skipper', ardent: 'Ardent', wayfarer: 'Wayfarer' };

// ---------- base pieces ----------
export type PieceId = 'foundation' | 'corridor' | 'room' | 'observatory' | 'ladder' | 'moonpool' | 'hatch' | 'window' | 'brace' | 'locker' | 'fabricator' | 'lab' | 'solar' | 'thermal' | 'bed';
export interface PieceDef { id: PieceId; name: string; cost: Record<string, number>; kind: 'cell' | 'attach' | 'interior' | 'outside'; desc: string; locked?: boolean; integrity: number; power?: number }
export const PIECES: PieceDef[] = [
  { id: 'foundation', name: 'Foundation', cost: { ingot: 2, coral: 2 }, kind: 'cell', desc: 'A footing on the seafloor. Adds hull strength to the module above.', integrity: 2 },
  { id: 'corridor', name: 'Corridor', cost: { titanite: 3 }, kind: 'cell', desc: 'A narrow pressurised tube. Rotate with R.', integrity: -1 },
  { id: 'room', name: 'Hab Room', cost: { ingot: 2, glass: 1 }, kind: 'cell', desc: 'A wide module for stations and lockers.', integrity: -1.5 },
  { id: 'observatory', name: 'Glass Dome', cost: { glass: 3, ingot: 1 }, kind: 'cell', desc: 'A transparent dome. Weak against pressure, beautiful at night.', integrity: -3, locked: true },
  { id: 'ladder', name: 'Vertical Shaft', cost: { titanite: 2 }, kind: 'cell', desc: 'Connects a module to the one directly above it.', integrity: -0.5, locked: true },
  { id: 'moonpool', name: 'Moonpool', cost: { ingot: 2, lube: 2, lithium: 2 }, kind: 'cell', desc: 'An open-water docking bay. Docked vehicles recharge.', integrity: -2, locked: true, power: -1 },
  { id: 'hatch', name: 'Hatch', cost: { titanite: 2, quartz: 1 }, kind: 'attach', desc: 'An airlock door on a module wall. The way in and out.', integrity: 0 },
  { id: 'window', name: 'Window', cost: { glass: 1 }, kind: 'attach', desc: 'A viewport on a module wall.', integrity: -1, locked: true },
  { id: 'brace', name: 'Hull Brace', cost: { titanite: 2 }, kind: 'attach', desc: 'Reinforces a module wall against pressure.', integrity: 7, locked: true },
  { id: 'locker', name: 'Storage Locker', cost: { titanite: 2 }, kind: 'interior', desc: 'A 16-slot locker. Place inside a module.', integrity: 0 },
  { id: 'fabricator', name: 'Fabricator', cost: { titanite: 1, copper: 1, battery: 1 }, kind: 'interior', desc: 'The base crafting station. Needs power.', integrity: 0, power: -0.5 },
  { id: 'lab', name: 'Analysis Bench', cost: { ingot: 1, chip: 1, glass: 1 }, kind: 'interior', desc: 'Decodes recovered data drives into blueprints. Needs power.', integrity: 0, locked: true, power: -0.5 },
  { id: 'bed', name: 'Bunk', cost: { mesh: 2, titanite: 1 }, kind: 'interior', desc: 'Sleep until morning and set your respawn point.', integrity: 0 },
  { id: 'solar', name: 'Solar Array', cost: { titanite: 2, quartz: 2 }, kind: 'outside', desc: 'Generates power from sunlight. Weak below 100 m and at night.', integrity: 0, power: 3 },
  { id: 'thermal', name: 'Vent Tap', cost: { ingot: 2, magnetite: 1, wiring: 1 }, kind: 'outside', desc: 'Generates steady power from nearby heat vents.', integrity: 0, power: 6, locked: true },
];
export const PIECE = (id: PieceId) => PIECES.find(p => p.id === id)!;

// ---------- creatures ----------
export type SizeClass = 'small' | 'medium' | 'large';
export type Temper = 'passive' | 'skittish' | 'territorial' | 'hunter' | 'ambush' | 'defensive';
export interface Species { id: string; name: string; size: SizeClass; temper: Temper; hp: number; speed: number; len: number; color: number; accent: number; glow?: number; biomes: string[]; school?: number; damage?: number; sight?: number; territory?: number; food?: string; desc: string; shape: 'fish' | 'jelly' | 'eel' | 'ray' | 'crab' | 'whale' }
export const SPECIES: Species[] = [
  { id: 'glimmerfin', name: 'Glimmerfin', size: 'small', temper: 'skittish', hp: 10, speed: 7, len: 0.5, color: 0xbfe8ff, accent: 0x3a9ad0, biomes: ['sunlit', 'reefs', 'kelp'], school: 9, food: 'fish_glimmer', shape: 'fish', desc: 'Silver schooling fish with mirror scales. Schools fold and scatter together when something large approaches. Edible.' },
  { id: 'reedkit', name: 'Reedkit', size: 'small', temper: 'skittish', hp: 12, speed: 5, len: 0.6, color: 0xc8a050, accent: 0x6a5020, biomes: ['kelp', 'crimson'], school: 4, food: 'fish_reedkit', shape: 'fish', desc: 'A long-snouted fish that hides among kelp stalks and grazes on them. Edible.' },
  { id: 'lanternpip', name: 'Lanternpip', size: 'small', temper: 'passive', hp: 6, speed: 3, len: 0.35, color: 0x203040, accent: 0x40ffd0, glow: 0x40ffd0, biomes: ['caverns', 'trench', 'thermal'], school: 5, shape: 'fish', desc: 'A tiny deep-water fish whose tail glows to attract plankton. Drifts in loose clouds in dark places.' },
  { id: 'chimejelly', name: 'Chime Jelly', size: 'small', temper: 'passive', hp: 8, speed: 1.2, len: 0.9, color: 0xe0b0ff, accent: 0xff80e0, glow: 0xc080ff, biomes: ['sunlit', 'crimson', 'reefs'], shape: 'jelly', desc: 'A bell-shaped drifter that pulses to move. Brushing its fringe stings lightly.' , damage: 4 },
  { id: 'frondlurker', name: 'Frondlurker', size: 'medium', temper: 'ambush', hp: 70, speed: 9, len: 2.6, color: 0x6a5a28, accent: 0xb0a040, biomes: ['kelp'], damage: 18, sight: 22, territory: 30, shape: 'fish', desc: 'An ambush predator patterned like kelp. It hangs motionless among the stalks and lunges at anything that swims too close. It gives up a chase quickly.' },
  { id: 'spinebar', name: 'Spinebar', size: 'medium', temper: 'defensive', hp: 60, speed: 5, len: 1.8, color: 0x8a6a8a, accent: 0xffd060, biomes: ['reefs', 'sunlit'], damage: 12, sight: 10, territory: 8, shape: 'fish', desc: 'A slow, armoured reef-grazer. It ignores divers unless crowded, then turns and drives its dorsal spines forward.' },
  { id: 'razorwake', name: 'Razorwake', size: 'medium', temper: 'hunter', hp: 90, speed: 12, len: 3.2, color: 0x3a4a6a, accent: 0xff4040, biomes: ['crimson', 'reefs'], damage: 22, sight: 40, territory: 70, shape: 'fish', desc: 'A fast open-water hunter with a blade-edged jaw. It circles before striking and retreats after biting, waiting for prey to weaken.' },
  { id: 'cragscuttle', name: 'Cragscuttle', size: 'medium', temper: 'territorial', hp: 50, speed: 4, len: 1.4, color: 0x5a6080, accent: 0x7ab8ff, glow: 0x7ab8ff, biomes: ['caverns', 'thermal'], damage: 10, sight: 14, territory: 14, shape: 'crab', desc: 'A crystal-backed crawler that guards cave walls. It charges intruders and backs off once they leave its patch.' },
  { id: 'vaultback', name: 'Vaultback', size: 'large', temper: 'passive', hp: 900, speed: 2.5, len: 26, color: 0x5a7a8a, accent: 0xc0e0e0, biomes: ['sunlit', 'reefs', 'crimson'], shape: 'whale', desc: 'A vast, slow grazer with a ridged shell-plate along its back. Smaller fish shelter in its shadow. It sings in long falling tones.' },
  { id: 'cinderray', name: 'Cinderray', size: 'large', temper: 'defensive', hp: 400, speed: 6, len: 12, color: 0x2a1a14, accent: 0xff6a20, glow: 0xff6a20, biomes: ['thermal'], damage: 30, sight: 20, territory: 25, shape: 'ray', desc: 'A heat-loving ray that basks over vents. Its underside glows like coals. It will slam anything that crowds it.' },
  { id: 'hollowmaw', name: 'Hollowmaw', size: 'large', temper: 'hunter', hp: 1200, speed: 15, len: 34, color: 0x1a2030, accent: 0x9affff, glow: 0x6affff, biomes: ['rim', 'trench'], damage: 55, sight: 90, territory: 300, shape: 'eel', desc: 'The apex predator of the deep edges: a ribbon of muscle with a jaw that opens far wider than its body. Its clicks carry for kilometres. Do not linger near the Rimward Drop.' },
  { id: 'gloomwhisper', name: 'Gloomwhisper', size: 'large', temper: 'territorial', hp: 800, speed: 9, len: 20, color: 0x101828, accent: 0xa080ff, glow: 0x8060ff, biomes: ['trench'], damage: 40, sight: 45, territory: 90, shape: 'eel', desc: 'A long violet-lit eel that coils around the Array relay. It answers sound with sound, and it does not like intruders.' },
];
export const SPECIES_BY = (id: string) => SPECIES.find(s => s.id === id)!;

// ---------- databank ----------
export interface DBEntry { id: string; cat: 'Biomes' | 'Fauna' | 'Flora & Minerals' | 'Sites' | 'Equipment' | 'Logs'; title: string; text: string }
export const DATABANK: Record<string, DBEntry> = {};
const D = (id: string, cat: DBEntry['cat'], title: string, text: string) => (DATABANK[id] = { id, cat, title, text });
SPECIES.forEach(s => D('sp_' + s.id, 'Fauna', s.name, `${s.size[0].toUpperCase() + s.size.slice(1)} fauna — ${s.temper}.\n\n${s.desc}`));
D('fl_kelp', 'Flora & Minerals', 'Amber Kelp', 'Stalks up to 60 m tall that sway in slow currents. Cut with a knife for Kelp Fibre.');
D('fl_bladder', 'Flora & Minerals', 'Bladderpod', 'A float-pod plant that stores fresh water. A reliable drinking source in the shallows.');
D('fl_frond', 'Flora & Minerals', 'Crimson Frond', 'Red weed that weeps a sticky resin when cut.');
D('fl_coral', 'Flora & Minerals', 'Table Coral', 'Calcified colonies. Break shards off with a knife.');
D('fl_lumen', 'Flora & Minerals', 'Glassstone', 'Crystal that grows in the dark caverns, absorbing faint light and re-emitting it for hours.');
D('fl_vent', 'Flora & Minerals', 'Thermal Chimney', 'Mineral towers around vents. Water here can exceed 70 °C.');
D('fl_outcrop', 'Flora & Minerals', 'Mineral Nodule', 'Loose rock nodules. Break them by hand to collect what is inside.');
D('fl_clam', 'Flora & Minerals', 'Mirror Clam', 'A giant reef clam. Pry it open for a Nacre Pearl.');
D('eq_pod', 'Equipment', 'Escape Pod 7', 'Your lifeboat. It carries a fabricator, a medical cabinet and a radio. It floats and drifts in the Sunlit Expanse.');
D('eq_skipper', 'Equipment', 'Skipper', 'A compact two-person submersible. Agile, with a 200 m crush depth that depth modules can raise.');
D('eq_ardent', 'Equipment', 'Ardent', 'A deep-rated survey sub with a reinforced cockpit and a 600 m crush depth.');
D('eq_wayfarer', 'Equipment', 'Wayfarer', 'A slow mobile vessel with a walkable deck, a fabricator and a docking cradle for a Skipper.');
D('eq_bay', 'Equipment', 'Vehicle Cradle', 'A floating fabricator big enough to print vehicle hulls.');
D('site_camp', 'Sites', 'Redline Survey Camp', 'A collapsed survey outpost in the Forgotten Reefs. The beacon has been dead for years. The markings are human, but no ship we know of came to this world.');
D('site_lantern', 'Sites', 'Lantern Facility', 'A research station built into the walls of the Thermal Basin, powered by vent taps. Its lights still flicker.');
D('site_array', 'Sites', 'The Lumen Array', 'A ring of carved stone at the bottom of the Abyssal Trench, laced with glassstone. It is older than any human presence here and it is still transmitting.');
const L = (id: string, title: string, text: string) => D('log_' + id, 'Logs', title, text);
L('pod', 'Pod-7 Status', 'HALCYON WARD — LIFEBOAT 7. Hull breach sealed. Radio: receive only. Fabricator: online. Primary vessel: lost on approach.\n\nThe Halcyon Ward broke apart in the upper atmosphere of the ocean world catalogued as Calyx. Your pod launched automatically. You are alone in shallow water. Gather materials, keep breathing, and look for a way to call for help.');
L('radio1', 'Radio: Faint Carrier', 'A repeating tone on the emergency band, coming from somewhere far below. It is not a human signal format. The pod computer cannot decode it, but notes that every other frequency is being drowned out.');
L('radio2', 'Radio: Redline Beacon', 'An automated beacon has woken up: "Redline Survey Camp, Forgotten Reefs. Personnel: zero. Supplies cached." Coordinates have been added to your HUD.');
L('camp1', 'Redline Journal — Day 3', 'We came out on the Meridian charter to sample the reefs. The carved stone under the coral is not natural. The surveyor will not stop talking about the trench.');
L('camp2', 'Redline Journal — Day 19', 'The tone started the day we drilled the reef stone. All our long-range comms are jammed. The Meridian never came back for us. We are moving our equipment to the vents. The heat taps there can power a stronger transmitter.');
L('lantern1', 'Lantern Facility — Lab Notes', 'The jamming signal comes from the Array, a ring of glassstone at the bottom of the trench. It is not a weapon. It is a song, a "Chorus" the local life uses to navigate. It drowns out our radios simply by being loud.');
L('lantern2', 'Lantern Facility — Final Entry', 'If you are reading this, the Chorus can be tuned rather than silenced. A resonance core built from lumen, void glass and alloy, seated in the relay with the tuning fork, will open a gap in the song long enough to send a distress call. We ran out of time. The tuning fork is in the lab vault. Mind the long violet eel; it guards the relay.');
L('array', 'The Lumen Array', 'The relay accepts the tuning fork. A recess in the centre is waiting for a resonance core. The Chorus is so loud here that you feel it in your teeth.');
L('ending', 'Rescue', 'The core settled into the relay and the Chorus shifted its key. For thirty seconds the ocean went quiet on one narrow band, and the pod\'s radio carried your distress call out past the atmosphere. A reply came eleven hours later: a salvage tug, two days out. The song resumed. You find you will miss it.');
export const BIOME_DB: Record<string, string> = { sunlit: 'bi_sunlit', kelp: 'bi_kelp', reefs: 'bi_reefs', crimson: 'bi_crimson', thermal: 'bi_thermal', trench: 'bi_trench', caverns: 'bi_caverns', rim: 'bi_rim' };

// Fragments: scanning N of them unlocks a blueprint.
export interface FragDef { id: string; name: string; need: number; unlocks: string[]; biome: string; color: number }
export const FRAGMENTS: FragDef[] = [
  { id: 'f_builder', name: 'Builder Fragment', need: 2, unlocks: ['builder'], biome: 'sunlit', color: 0xffa03a },
  { id: 'f_driftjet', name: 'Driftjet Fragment', need: 2, unlocks: ['driftjet'], biome: 'sunlit', color: 0x3affb0 },
  { id: 'f_bay', name: 'Vehicle Cradle Fragment', need: 3, unlocks: ['baykit', 'driftjet_v'], biome: 'kelp', color: 0xffcf3a },
  { id: 'f_skipper', name: 'Skipper Fragment', need: 3, unlocks: ['skipper'], biome: 'kelp', color: 0x60c0ff },
  { id: 'f_hab', name: 'Habitat Fragment', need: 2, unlocks: ['p_window', 'p_brace', 'p_ladder', 'p_observatory'], biome: 'reefs', color: 0xc0c8d8 },
  { id: 'f_moonpool', name: 'Moonpool Fragment', need: 2, unlocks: ['p_moonpool', 'mod_eff'], biome: 'reefs', color: 0x80a0ff },
  { id: 'f_rebreather', name: 'Mask Fragment', need: 1, unlocks: ['rebreather', 'tank2'], biome: 'reefs', color: 0x90e0c0 },
  { id: 'f_depth', name: 'Depth Module Fragment', need: 2, unlocks: ['mod_depth1'], biome: 'crimson', color: 0x7a9aff },
  { id: 'f_suit', name: 'Pressure Suit Fragment', need: 2, unlocks: ['reinsuit'], biome: 'crimson', color: 0x8090c0 },
  { id: 'f_thermal', name: 'Vent Tap Fragment', need: 2, unlocks: ['p_thermal', 'thermsuit'], biome: 'thermal', color: 0xff8a40 },
  { id: 'f_ardent', name: 'Ardent Fragment', need: 3, unlocks: ['ardent', 'mod_depth2'], biome: 'thermal', color: 0x4060ff },
  { id: 'f_wayfarer', name: 'Wayfarer Fragment', need: 3, unlocks: ['wayfarer', 'p_lab'], biome: 'crimson', color: 0xd0d0a0 },
  { id: 'f_pulse', name: 'Pulse Emitter Fragment', need: 1, unlocks: ['stasis'], biome: 'caverns', color: 0xc08aff },
];
export const STARTING_UNLOCKS = ['ingot', 'glass', 'wiring', 'battery', 'powercell', 'lube', 'chip', 'enamel', 'alloy', 'advwiring', 'mesh', 'water', 'saltwater', 'cooked_glimmer', 'cooked_reedkit', 'cured_fish', 'kelp_bar', 'medkit', 'knife', 'scanner', 'torch', 'repair', 'tank', 'fins', 'mod_armor',
  'p_foundation', 'p_corridor', 'p_room', 'p_hatch', 'p_locker', 'p_fabricator', 'p_solar', 'p_bed'];
