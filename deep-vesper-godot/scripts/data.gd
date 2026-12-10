extends Node
## Static game data: items, recipes, base pieces, species, databank, fragments. All original to Deep Vesper.

var ITEMS := {}
var RECIPES: Array = []
var PIECES: Array = []
var SPECIES: Array = []
var DATABANK := {}
var FRAGMENTS: Array = []
var STARTING_UNLOCKS := ["ingot", "glass", "wiring", "battery", "powercell", "lube", "chip", "enamel", "alloy", "advwiring", "mesh", "water", "saltwater", "cooked_glimmer", "cooked_reedkit", "cured_fish", "kelp_bar", "medkit", "knife", "scanner", "torch", "repair", "tank", "fins", "mod_armor",
	"p_foundation", "p_corridor", "p_room", "p_hatch", "p_locker", "p_fabricator", "p_solar", "p_bed"]
const VEHICLE_NAMES := {"driftjet_v": "Driftjet (spare)", "skipper": "Skipper", "ardent": "Ardent", "wayfarer": "Wayfarer"}
const STACKABLE := ["resource", "material", "food", "drink"]

func _item(id: String, name: String, kind: String, color: String, glyph: String, desc: String, extra := {}) -> void:
	var d := {"id": id, "name": name, "kind": kind, "color": Color(color), "glyph": glyph, "desc": desc, "stack": 10 if kind in STACKABLE else 1}
	d.merge(extra, true)
	ITEMS[id] = d

func _recipe(out: String, cost: Dictionary, cat: String, extra := {}) -> void:
	var r := {"id": out, "out": out, "n": 1, "cost": cost, "cat": cat, "station": "fab", "time": 1.2, "locked": false, "vehicle": ""}
	r.merge(extra, true)
	if r.vehicle != "": r.id = r.vehicle
	RECIPES.append(r)

func _init() -> void:
	_item("titanite", "Titanite Ore", "resource", "#a9b4c2", "Ti", "A pale, light metal ore found in loose rock nodules across the shallows.")
	_item("copper", "Copper Ore", "resource", "#d07a3d", "Cu", "Orange-green ore that conducts well. Wiring starts here.")
	_item("quartz", "Quartz", "resource", "#e6f2ff", "Qz", "Clear crystal used for glass.")
	_item("salt", "Salt Crust", "resource", "#f2ede0", "Na", "Mineral crust scraped from sand flats. Preserves food.")
	_item("coral", "Coral Shard", "resource", "#f08a9a", "Cs", "A brittle limestone shard broken from reef coral. Useful as a binder.")
	_item("kelpfibre", "Kelp Fibre", "resource", "#c89a3a", "Kf", "Tough strands cut from amber kelp stalks.")
	_item("bladder", "Bladderpod", "resource", "#9fd8b5", "Bp", "A swollen float-pod full of drinkable fresh water.")
	_item("lithium", "Lithium", "resource", "#c7c9e6", "Li", "Soft metal from deeper outcrops. Batteries and alloys.")
	_item("silver", "Silver Ore", "resource", "#d8dde6", "Ag", "Shining ore found in reef rubble. Fine electronics.")
	_item("magnetite", "Magnetite", "resource", "#4a4f5c", "Mg", "Heavy black ore that pulls on a compass needle.")
	_item("sulfur", "Sulfur Bloom", "resource", "#e6d84a", "S", "Yellow crystals that grow around thermal vents.")
	_item("nacre", "Nacre Pearl", "resource", "#f4e6f8", "Np", "Iridescent pearl from a giant reef clam.")
	_item("frondresin", "Frond Resin", "resource", "#a33a3a", "Fr", "Sticky red sap from Crimson Shelf frond-weed.")
	_item("lumen", "Lumen Crystal", "resource", "#7ab8ff", "Lc", "A glassstone shard that stores light and gives it back slowly.")
	_item("emberite", "Emberite", "resource", "#ff6a2a", "Em", "A rare ore formed in vent chimneys. Hot to hold even underwater.")
	_item("voidglass", "Void Glass", "resource", "#3b4a8a", "Vg", "Black glass from the trench floor. Cold, dense and faintly ringing.")
	_item("fish_glimmer", "Raw Glimmerfin", "food", "#9fe0ff", "Gf", "Small, silvery and edible. Better cooked.", {"food": 10, "water": 4})
	_item("fish_reedkit", "Raw Reedkit", "food", "#d6b86a", "Rk", "A bony kelp-dweller. Edible raw if you must.", {"food": 14, "water": 2})
	_item("cooked_glimmer", "Cooked Glimmerfin", "food", "#ffcf8a", "cG", "Flaky and filling.", {"food": 26})
	_item("cooked_reedkit", "Cooked Reedkit", "food", "#e6a65a", "cR", "Dense meat. Keeps you going.", {"food": 34, "water": -2})
	_item("cured_fish", "Salted Fish", "food", "#e0d0b0", "Sf", "Preserved with salt. Makes you thirsty.", {"food": 30, "water": -6})
	_item("kelp_bar", "Kelp Ration", "food", "#b8902a", "Kr", "Pressed kelp fibre. Bland, light and filling.", {"food": 18, "water": 2})
	_item("water", "Filtered Water", "drink", "#7ad0ff", "H2O", "Clean water pressed from bladderpods.", {"water": 30})
	_item("saltwater", "Distilled Water", "drink", "#9fdcff", "dW", "Desalinated sea water.", {"water": 22})
	_item("medkit", "Med Pack", "food", "#ff5a6a", "+", "Restores 50 health.", {"heal": 50})
	_item("ingot", "Titanite Ingot", "material", "#cfd8e6", "Tt", "Compressed titanite. Structural backbone of every build.")
	_item("glass", "Glass", "material", "#c8f0ff", "Gl", "Clear pane from fused quartz.")
	_item("wiring", "Wiring Kit", "material", "#ffb040", "Wk", "Copper wire on a fibre spool.")
	_item("battery", "Battery", "material", "#7de08a", "Bt", "Rechargeable cell for tools.")
	_item("powercell", "Power Cell", "material", "#4fd0a0", "Pc", "High-capacity cell for vehicles.")
	_item("lube", "Binding Gel", "material", "#9be0c0", "Bg", "Coral powder and resin. Seals joints and moving parts.")
	_item("chip", "Logic Chip", "material", "#4ab0ff", "Ch", "A silver-traced circuit board.")
	_item("enamel", "Hardened Glass", "material", "#a0e0ff", "Hg", "Glass toughened with nacre for deep windows.")
	_item("alloy", "Deep Alloy", "material", "#8a96c8", "Da", "Lithium and titanite bonded under heat. Takes real pressure.")
	_item("advwiring", "Shielded Wiring", "material", "#ffd060", "Sw", "Wiring wrapped in resin for heat and pressure.")
	_item("mesh", "Fibre Mesh", "material", "#d8b060", "Fm", "Woven kelp fibre. Light and flexible.")
	_item("knife", "Survival Knife", "tool", "#e0e6f0", "Kn", "Cut kelp, pry samples, defend yourself.")
	_item("scanner", "Hand Scanner", "tool", "#5ae0ff", "Sc", "Point at things and hold to analyse them. Fragments add to blueprints.")
	_item("torch", "Dive Light", "tool", "#fff2a0", "Dl", "A bright handheld lamp. Press F to toggle.")
	_item("builder", "Habitat Builder", "tool", "#ffa03a", "Hb", "Assembles base modules from materials in your inventory.")
	_item("repair", "Weld Tool", "tool", "#ff7a3a", "Wt", "Repairs hull damage on vehicles and bases.")
	_item("driftjet", "Driftjet", "tool", "#3affb0", "Dj", "A hand-held propulsor. Hold use while swimming to be pulled along fast.")
	_item("stasis", "Pulse Emitter", "tool", "#c08aff", "Pe", "Releases a startling light-and-sound pulse that makes nearby predators break off.")
	_item("tank", "Air Tank", "equip", "#7ac0ff", "O2", "+30 seconds of oxygen.", {"slot": "tank"})
	_item("tank2", "Dual Air Tank", "equip", "#5aa0ff", "O2+", "+75 seconds of oxygen.", {"slot": "tank"})
	_item("fins", "Swim Fins", "equip", "#ffd040", "Fn", "Swim 25% faster.", {"slot": "feet"})
	_item("thermsuit", "Heat-Shield Suit", "equip", "#ff8a40", "Hs", "Blocks scalding heat near vents.", {"slot": "body"})
	_item("reinsuit", "Pressure Suit", "equip", "#8090c0", "Ps", "Survive down to 500 m outside a vehicle.", {"slot": "body"})
	_item("rebreather", "Rebreather Mask", "equip", "#90e0c0", "Rb", "Oxygen lasts as long at depth as in the shallows.", {"slot": "head"})
	_item("baykit", "Vehicle Cradle Kit", "deploy", "#ffcf3a", "Vc", "Use at the surface to deploy a floating vehicle fabricator.")
	_item("mod_depth1", "Depth Module I", "module", "#7a9aff", "D1", "Raises a vehicle's crush depth by 150 m.")
	_item("mod_depth2", "Depth Module II", "module", "#5a6aff", "D2", "Raises a vehicle's crush depth by 350 m. Replaces Depth Module I.")
	_item("mod_armor", "Hull Plating", "module", "#9aa0b0", "Hp", "Takes 35% less damage.")
	_item("mod_eff", "Efficiency Coil", "module", "#7de08a", "Ec", "Uses 30% less battery.")
	_item("rescore", "Resonance Core", "story", "#b0e0ff", "Rc", "A tuned lumen lattice in an alloy cage. It answers when the Array speaks.")
	_item("arraykey", "Array Tuning Fork", "story", "#e0c0ff", "Tf", "A carved key found in the Lantern Facility. It fits the Array relay.")

	_recipe("ingot", {"titanite": 4}, "Materials")
	_recipe("glass", {"quartz": 2}, "Materials")
	_recipe("wiring", {"copper": 2, "kelpfibre": 1}, "Materials")
	_recipe("battery", {"copper": 1, "coral": 1, "salt": 1}, "Materials")
	_recipe("powercell", {"battery": 2, "lube": 1}, "Materials")
	_recipe("lube", {"coral": 2, "frondresin": 1}, "Materials")
	_recipe("chip", {"silver": 1, "wiring": 1, "quartz": 1}, "Materials")
	_recipe("enamel", {"glass": 1, "nacre": 1}, "Materials")
	_recipe("alloy", {"ingot": 1, "lithium": 2, "magnetite": 1}, "Materials")
	_recipe("advwiring", {"wiring": 1, "frondresin": 1, "silver": 1}, "Materials")
	_recipe("mesh", {"kelpfibre": 3}, "Materials")
	_recipe("water", {"bladder": 1}, "Survival")
	_recipe("saltwater", {"salt": 1, "coral": 1}, "Survival")
	_recipe("cooked_glimmer", {"fish_glimmer": 1}, "Survival")
	_recipe("cooked_reedkit", {"fish_reedkit": 1}, "Survival")
	_recipe("cured_fish", {"fish_reedkit": 1, "salt": 1}, "Survival")
	_recipe("kelp_bar", {"kelpfibre": 2, "bladder": 1}, "Survival")
	_recipe("medkit", {"mesh": 1, "coral": 1, "bladder": 1}, "Survival")
	_recipe("knife", {"titanite": 2, "salt": 1}, "Tools")
	_recipe("scanner", {"battery": 1, "titanite": 1}, "Tools")
	_recipe("torch", {"battery": 1, "glass": 1}, "Tools")
	_recipe("builder", {"battery": 1, "wiring": 1, "titanite": 2}, "Tools", {"locked": true})
	_recipe("repair", {"battery": 1, "sulfur": 1, "titanite": 1}, "Tools")
	_recipe("driftjet", {"battery": 1, "ingot": 1, "lube": 1}, "Tools", {"locked": true})
	_recipe("stasis", {"battery": 1, "lumen": 1, "wiring": 1}, "Tools", {"locked": true})
	_recipe("tank", {"titanite": 3}, "Equipment")
	_recipe("tank2", {"tank": 1, "ingot": 1, "glass": 1}, "Equipment", {"locked": true})
	_recipe("fins", {"mesh": 1, "kelpfibre": 1}, "Equipment")
	_recipe("thermsuit", {"mesh": 2, "sulfur": 2, "advwiring": 1}, "Equipment", {"locked": true})
	_recipe("rebreather", {"mesh": 1, "glass": 1, "wiring": 1}, "Equipment", {"locked": true})
	_recipe("reinsuit", {"alloy": 2, "mesh": 2, "enamel": 1}, "Equipment", {"locked": true})
	_recipe("baykit", {"ingot": 2, "lube": 1, "battery": 1, "mesh": 1}, "Deployables", {"locked": true})
	_recipe("mod_depth1", {"alloy": 1, "magnetite": 2}, "Modules", {"locked": true})
	_recipe("mod_depth2", {"mod_depth1": 1, "alloy": 2, "emberite": 2}, "Modules", {"locked": true})
	_recipe("mod_armor", {"ingot": 2, "lube": 1}, "Modules")
	_recipe("mod_eff", {"chip": 1, "wiring": 1}, "Modules", {"locked": true})
	_recipe("rescore", {"lumen": 4, "alloy": 1, "chip": 1, "voidglass": 2}, "Story", {"locked": true})
	_recipe("", {"ingot": 1, "glass": 1, "lube": 1, "battery": 1}, "Vehicles", {"station": "bay", "vehicle": "driftjet_v", "locked": true, "time": 2.5})
	_recipe("", {"ingot": 3, "glass": 2, "powercell": 1, "lube": 1, "wiring": 1}, "Vehicles", {"station": "bay", "vehicle": "skipper", "locked": true, "time": 4.0})
	_recipe("", {"alloy": 3, "enamel": 2, "powercell": 2, "chip": 1, "advwiring": 1}, "Vehicles", {"station": "bay", "vehicle": "ardent", "locked": true, "time": 5.0})
	_recipe("", {"ingot": 8, "alloy": 4, "enamel": 2, "powercell": 3, "chip": 2, "mesh": 2}, "Vehicles", {"station": "bay", "vehicle": "wayfarer", "locked": true, "time": 6.0})

	PIECES = [
		{"id": "foundation", "name": "Foundation", "cost": {"ingot": 2, "coral": 2}, "kind": "cell", "desc": "A footing on the seafloor. Adds hull strength to the module above.", "integrity": 2.0},
		{"id": "corridor", "name": "Corridor", "cost": {"titanite": 3}, "kind": "cell", "desc": "A narrow pressurised tube. Rotate with R.", "integrity": -1.0},
		{"id": "room", "name": "Hab Room", "cost": {"ingot": 2, "glass": 1}, "kind": "cell", "desc": "A wide module for stations and lockers.", "integrity": -1.5},
		{"id": "observatory", "name": "Glass Dome", "cost": {"glass": 3, "ingot": 1}, "kind": "cell", "desc": "A transparent dome. Weak against pressure, beautiful at night.", "integrity": -3.0, "locked": true},
		{"id": "ladder", "name": "Vertical Shaft", "cost": {"titanite": 2}, "kind": "cell", "desc": "Connects a module to the one directly above it.", "integrity": -0.5, "locked": true},
		{"id": "moonpool", "name": "Moonpool", "cost": {"ingot": 2, "lube": 2, "lithium": 2}, "kind": "cell", "desc": "An open-water docking bay. Docked vehicles recharge.", "integrity": -2.0, "locked": true},
		{"id": "hatch", "name": "Hatch", "cost": {"titanite": 2, "quartz": 1}, "kind": "attach", "desc": "An airlock door on a module wall. The way in and out.", "integrity": 0.0},
		{"id": "window", "name": "Window", "cost": {"glass": 1}, "kind": "attach", "desc": "A viewport on a module wall.", "integrity": -1.0, "locked": true},
		{"id": "brace", "name": "Hull Brace", "cost": {"titanite": 2}, "kind": "attach", "desc": "Reinforces a module wall against pressure.", "integrity": 7.0, "locked": true},
		{"id": "locker", "name": "Storage Locker", "cost": {"titanite": 2}, "kind": "interior", "desc": "A 16-slot locker. Place inside a module.", "integrity": 0.0},
		{"id": "fabricator", "name": "Fabricator", "cost": {"titanite": 1, "copper": 1, "battery": 1}, "kind": "interior", "desc": "The base crafting station. Needs power.", "integrity": 0.0},
		{"id": "lab", "name": "Analysis Bench", "cost": {"ingot": 1, "chip": 1, "glass": 1}, "kind": "interior", "desc": "Decodes partly scanned blueprints. Needs power.", "integrity": 0.0, "locked": true},
		{"id": "bed", "name": "Bunk", "cost": {"mesh": 2, "titanite": 1}, "kind": "interior", "desc": "Sleep until morning and set your respawn point.", "integrity": 0.0},
		{"id": "solar", "name": "Solar Array", "cost": {"titanite": 2, "quartz": 2}, "kind": "outside", "desc": "Generates power from sunlight. Weak below 100 m and at night.", "integrity": 0.0},
		{"id": "thermal", "name": "Vent Tap", "cost": {"ingot": 2, "magnetite": 1, "wiring": 1}, "kind": "outside", "desc": "Generates steady power from a nearby heat vent.", "integrity": 0.0, "locked": true},
	]

	SPECIES = [
		{"id": "glimmerfin", "name": "Glimmerfin", "size": "small", "temper": "skittish", "hp": 10, "speed": 7.0, "len": 0.5, "color": Color("bfe8ff"), "accent": Color("3a9ad0"), "biomes": ["sunlit", "reefs", "kelp"], "school": 9, "food": "fish_glimmer", "shape": "fish", "desc": "Silver schooling fish with mirror scales. Schools fold and scatter together when something large approaches. Edible."},
		{"id": "reedkit", "name": "Reedkit", "size": "small", "temper": "skittish", "hp": 12, "speed": 5.0, "len": 0.6, "color": Color("c8a050"), "accent": Color("6a5020"), "biomes": ["kelp", "crimson"], "school": 4, "food": "fish_reedkit", "shape": "fish", "desc": "A long-snouted fish that hides among kelp stalks and grazes on them. Edible."},
		{"id": "lanternpip", "name": "Lanternpip", "size": "small", "temper": "passive", "hp": 6, "speed": 3.0, "len": 0.35, "color": Color("203040"), "accent": Color("40ffd0"), "glow": Color("40ffd0"), "biomes": ["caverns", "trench", "thermal"], "school": 5, "shape": "fish", "desc": "A tiny deep-water fish whose tail glows to attract plankton. Drifts in loose clouds in dark places."},
		{"id": "chimejelly", "name": "Chime Jelly", "size": "small", "temper": "passive", "hp": 8, "speed": 1.2, "len": 0.9, "color": Color("e0b0ff"), "accent": Color("ff80e0"), "glow": Color("c080ff"), "biomes": ["sunlit", "crimson", "reefs"], "shape": "jelly", "damage": 4, "desc": "A bell-shaped drifter that pulses to move. Brushing its fringe stings lightly."},
		{"id": "frondlurker", "name": "Frondlurker", "size": "medium", "temper": "ambush", "hp": 70, "speed": 9.0, "len": 2.6, "color": Color("6a5a28"), "accent": Color("b0a040"), "biomes": ["kelp"], "damage": 18, "sight": 22.0, "territory": 30.0, "shape": "fish", "desc": "An ambush predator patterned like kelp. It hangs motionless among the stalks and lunges at anything that swims too close. It gives up a chase quickly."},
		{"id": "spinebar", "name": "Spinebar", "size": "medium", "temper": "defensive", "hp": 60, "speed": 5.0, "len": 1.8, "color": Color("8a6a8a"), "accent": Color("ffd060"), "biomes": ["reefs", "sunlit"], "damage": 12, "sight": 10.0, "territory": 8.0, "shape": "fish", "desc": "A slow, armoured reef-grazer. It ignores divers unless crowded, then turns and drives its dorsal spines forward."},
		{"id": "razorwake", "name": "Razorwake", "size": "medium", "temper": "hunter", "hp": 90, "speed": 12.0, "len": 3.2, "color": Color("3a4a6a"), "accent": Color("ff4040"), "biomes": ["crimson", "reefs"], "damage": 22, "sight": 40.0, "territory": 70.0, "shape": "fish", "desc": "A fast open-water hunter with a blade-edged jaw. It circles before striking and retreats after biting, waiting for prey to weaken."},
		{"id": "cragscuttle", "name": "Cragscuttle", "size": "medium", "temper": "territorial", "hp": 50, "speed": 4.0, "len": 1.4, "color": Color("5a6080"), "accent": Color("7ab8ff"), "glow": Color("7ab8ff"), "biomes": ["caverns", "thermal"], "damage": 10, "sight": 14.0, "territory": 14.0, "shape": "crab", "desc": "A crystal-backed crawler that guards cave walls. It charges intruders and backs off once they leave its patch."},
		{"id": "vaultback", "name": "Vaultback", "size": "large", "temper": "passive", "hp": 900, "speed": 2.5, "len": 26.0, "color": Color("5a7a8a"), "accent": Color("c0e0e0"), "biomes": ["sunlit", "reefs", "crimson"], "shape": "whale", "desc": "A vast, slow grazer with a ridged shell-plate along its back. Smaller fish shelter in its shadow. It sings in long falling tones."},
		{"id": "cinderray", "name": "Cinderray", "size": "large", "temper": "defensive", "hp": 400, "speed": 6.0, "len": 12.0, "color": Color("2a1a14"), "accent": Color("ff6a20"), "glow": Color("ff6a20"), "biomes": ["thermal"], "damage": 30, "sight": 20.0, "territory": 25.0, "shape": "ray", "desc": "A heat-loving ray that basks over vents. Its underside glows like coals. It will slam anything that crowds it."},
		{"id": "hollowmaw", "name": "Hollowmaw", "size": "large", "temper": "hunter", "hp": 1200, "speed": 15.0, "len": 34.0, "color": Color("1a2030"), "accent": Color("9affff"), "glow": Color("6affff"), "biomes": ["rim", "trench"], "damage": 55, "sight": 90.0, "territory": 300.0, "shape": "eel", "desc": "The apex predator of the deep edges: a ribbon of muscle with a jaw that opens far wider than its body. Its clicks carry for kilometres. Do not linger near the Rimward Drop."},
		{"id": "gloomwhisper", "name": "Gloomwhisper", "size": "large", "temper": "territorial", "hp": 800, "speed": 9.0, "len": 20.0, "color": Color("101828"), "accent": Color("a080ff"), "glow": Color("8060ff"), "biomes": ["trench"], "damage": 40, "sight": 45.0, "territory": 90.0, "shape": "eel", "desc": "A long violet-lit eel that coils around the Array relay. It answers sound with sound, and it does not like intruders."},
	]

	for s in SPECIES:
		_db("sp_" + s.id, "Fauna", s.name, "%s fauna — %s.\n\n%s" % [s.size.capitalize(), s.temper, s.desc])
	_db("fl_kelp", "Flora & Minerals", "Amber Kelp", "Stalks up to 35 m tall that sway in slow currents. Cut with a knife for Kelp Fibre.")
	_db("fl_bladder", "Flora & Minerals", "Bladderpod", "A float-pod plant that stores fresh water. A reliable drinking source in the shallows.")
	_db("fl_frond", "Flora & Minerals", "Crimson Frond", "Red weed that weeps a sticky resin when cut.")
	_db("fl_coral", "Flora & Minerals", "Table Coral", "Calcified colonies. Break shards off with a knife.")
	_db("fl_lumen", "Flora & Minerals", "Glassstone", "Crystal that grows in the dark caverns, absorbing faint light and re-emitting it for hours.")
	_db("fl_vent", "Flora & Minerals", "Thermal Chimney", "Mineral towers around vents. Water here can exceed 70 °C.")
	_db("fl_outcrop", "Flora & Minerals", "Mineral Nodule", "Loose rock nodules. Break them by hand to collect what is inside.")
	_db("fl_clam", "Flora & Minerals", "Mirror Clam", "A giant reef clam. Pry it open for a Nacre Pearl.")
	_db("eq_pod", "Equipment", "Escape Pod 7", "Your lifeboat. It carries a fabricator, a medical cabinet and a radio. It floats in the Sunlit Expanse.")
	_db("eq_skipper", "Equipment", "Skipper", "A compact two-person submersible. Agile, with a 200 m crush depth that depth modules can raise.")
	_db("eq_ardent", "Equipment", "Ardent", "A deep-rated survey sub with a reinforced cockpit and a 600 m crush depth.")
	_db("eq_wayfarer", "Equipment", "Wayfarer", "A slow mobile vessel with a walkable deck, a fabricator, a cargo hold and a docking cradle for a Skipper.")
	_db("eq_driftjet_v", "Equipment", "Driftjet", "A spare hand-held propulsor.")
	_db("site_camp", "Sites", "Redline Survey Camp", "A collapsed survey outpost in the Forgotten Reefs. The beacon has been dead for years. The markings are human, but no ship we know of came to this world.")
	_db("site_lantern", "Sites", "Lantern Facility", "A research station on stilts in the Thermal Basin, powered by vent taps. Its lights still flicker.")
	_db("site_array", "Sites", "The Lumen Array", "A ring of carved stone at the bottom of the Abyssal Trench, laced with glassstone. It is older than any human presence here and it is still transmitting.")
	_db("log_pod", "Logs", "Pod-7 Status", "HALCYON WARD — LIFEBOAT 7. Hull breach sealed. Radio: receive only. Fabricator: online. Primary vessel: lost on approach.\n\nThe Halcyon Ward broke apart in the upper atmosphere of the ocean world catalogued as Calyx. Your pod launched automatically. You are alone in shallow water. Gather materials, keep breathing, and look for a way to call for help.")
	_db("log_radio1", "Logs", "Radio: Faint Carrier", "A repeating tone on the emergency band, coming from somewhere far below. It is not a human signal format. The pod computer cannot decode it, but notes that every other frequency is being drowned out.")
	_db("log_radio2", "Logs", "Radio: Redline Beacon", "An automated beacon has woken up: \"Redline Survey Camp, Forgotten Reefs. Personnel: zero. Supplies cached.\" Its position has been added to your compass.")
	_db("log_camp1", "Logs", "Redline Journal — Day 3", "We came out on the Meridian charter to sample the reefs. The carved stone under the coral is not natural. The surveyor will not stop talking about the trench.")
	_db("log_camp2", "Logs", "Redline Journal — Day 19", "The tone started the day we drilled the reef stone. All our long-range comms are jammed. The Meridian never came back for us. We are moving our equipment to the vents. The heat taps there can power a stronger transmitter.")
	_db("log_lantern1", "Logs", "Lantern Facility — Lab Notes", "The jamming signal comes from the Array, a ring of glassstone at the bottom of the trench. It is not a weapon. It is a song, a \"Chorus\" the local life uses to navigate. It drowns out our radios simply by being loud.")
	_db("log_lantern2", "Logs", "Lantern Facility — Final Entry", "If you are reading this, the Chorus can be tuned rather than silenced. A resonance core built from lumen, void glass and alloy, seated in the relay with the tuning fork, will open a gap in the song long enough to send a distress call. We ran out of time. The tuning fork is in the lab vault. Mind the long violet eel; it guards the relay.")
	_db("log_cave", "Logs", "Cave Survey Marker", "A Redline survey marker under the Crimson Shelf. The carrier tone is loudest here; the crystal walls hum with it.")
	_db("log_array", "Logs", "The Lumen Array", "The relay accepts the tuning fork. A recess in the centre is waiting for a resonance core. The Chorus is so loud here that you feel it in your teeth.")
	_db("log_ending", "Logs", "Rescue", "The core settled into the relay and the Chorus shifted its key. For thirty seconds the ocean went quiet on one narrow band, and the pod's radio carried your distress call out past the atmosphere. A reply came eleven hours later: a salvage tug, two days out. The song resumed. You find you will miss it.")

	FRAGMENTS = [
		{"id": "f_builder", "name": "Builder Fragment", "need": 2, "unlocks": ["builder"], "biome": "sunlit", "color": Color("ffa03a")},
		{"id": "f_driftjet", "name": "Driftjet Fragment", "need": 2, "unlocks": ["driftjet"], "biome": "sunlit", "color": Color("3affb0")},
		{"id": "f_bay", "name": "Vehicle Cradle Fragment", "need": 3, "unlocks": ["baykit", "driftjet_v"], "biome": "kelp", "color": Color("ffcf3a")},
		{"id": "f_skipper", "name": "Skipper Fragment", "need": 3, "unlocks": ["skipper"], "biome": "kelp", "color": Color("60c0ff")},
		{"id": "f_hab", "name": "Habitat Fragment", "need": 2, "unlocks": ["p_window", "p_brace", "p_ladder", "p_observatory"], "biome": "reefs", "color": Color("c0c8d8")},
		{"id": "f_moonpool", "name": "Moonpool Fragment", "need": 2, "unlocks": ["p_moonpool", "mod_eff"], "biome": "reefs", "color": Color("80a0ff")},
		{"id": "f_rebreather", "name": "Mask Fragment", "need": 1, "unlocks": ["rebreather", "tank2"], "biome": "reefs", "color": Color("90e0c0")},
		{"id": "f_depth", "name": "Depth Module Fragment", "need": 2, "unlocks": ["mod_depth1"], "biome": "crimson", "color": Color("7a9aff")},
		{"id": "f_suit", "name": "Pressure Suit Fragment", "need": 2, "unlocks": ["reinsuit"], "biome": "crimson", "color": Color("8090c0")},
		{"id": "f_thermal", "name": "Vent Tap Fragment", "need": 2, "unlocks": ["p_thermal", "thermsuit"], "biome": "thermal", "color": Color("ff8a40")},
		{"id": "f_ardent", "name": "Ardent Fragment", "need": 3, "unlocks": ["ardent", "mod_depth2"], "biome": "thermal", "color": Color("4060ff")},
		{"id": "f_wayfarer", "name": "Wayfarer Fragment", "need": 3, "unlocks": ["wayfarer", "p_lab"], "biome": "crimson", "color": Color("d0d0a0")},
		{"id": "f_pulse", "name": "Pulse Emitter Fragment", "need": 1, "unlocks": ["stasis"], "biome": "caverns", "color": Color("c08aff")},
	]

func _db(id: String, cat: String, title: String, text: String) -> void:
	DATABANK[id] = {"id": id, "cat": cat, "title": title, "text": text}

func piece(id: String) -> Dictionary:
	for p in PIECES:
		if p.id == id: return p
	return {}

func species(id: String) -> Dictionary:
	for s in SPECIES:
		if s.id == id: return s
	return {}

func fragment(id: String) -> Dictionary:
	for f in FRAGMENTS:
		if f.id == id: return f
	return {}

func item_name(id: String) -> String:
	if ITEMS.has(id): return ITEMS[id].name
	if VEHICLE_NAMES.has(id): return VEHICLE_NAMES[id]
	if id.begins_with("p_"): return piece(id.substr(2)).get("name", id)
	return id
