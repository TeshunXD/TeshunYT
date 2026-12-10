class_name Ents
extends Node3D
## World entities: resource nodes, plants, fragments, story sites, terminals, crates, the escape pod.
## All are interactables found by ray-picking. Placement is seeded so ids are stable across saves.

var ents: Array = []
var by_id := {}
var grid := {}
var moving: Array = []
var markers: Array = [] # {id, name, pos, color, visible: Callable}
var pod: Node3D
var pod_interior: Interior
var relay_glow: MeshInstance3D
var camp_beacon: MeshInstance3D
const POD_HOME := Vector3(14, 0, 10)
var SITE := {"camp": Vector3(445, 0, 30), "lantern": Vector3(350, 0, 395), "array": Vector3(-232, 0, 560), "cave": Vector3(30, -188, -555)}
var _mats := {}
var cull_t := 0.0

const ORE := {
	"sunlit": [["titanite", 0.5], ["copper", 0.3], ["quartz", 0.2]], "kelp": [["titanite", 0.35], ["copper", 0.35], ["silver", 0.3]],
	"reefs": [["silver", 0.4], ["lithium", 0.3], ["quartz", 0.3]], "crimson": [["lithium", 0.4], ["magnetite", 0.3], ["silver", 0.3]],
	"thermal": [["sulfur", 0.35], ["magnetite", 0.3], ["emberite", 0.35]], "trench": [["voidglass", 0.4], ["magnetite", 0.3], ["lithium", 0.3]],
}

# ---------- mesh helpers ----------
func m(c: Color, emit := Color.BLACK, ek := 1.0) -> StandardMaterial3D:
	var k := "%s/%s/%s" % [c.to_html(), emit.to_html(), ek]
	if not _mats.has(k):
		var mt := StandardMaterial3D.new(); mt.albedo_color = c; mt.roughness = 0.7
		if emit != Color.BLACK: mt.emission_enabled = true; mt.emission = emit; mt.emission_energy_multiplier = ek
		_mats[k] = mt
	return _mats[k]

func mi(mesh: Mesh, mat: Material, at := Vector3.ZERO, rot := Vector3.ZERO, sc := Vector3.ONE) -> MeshInstance3D:
	var n := MeshInstance3D.new(); n.mesh = mesh; n.material_override = mat; n.position = at; n.rotation = rot; n.scale = sc; return n

func box(s: Vector3) -> BoxMesh: var b := BoxMesh.new(); b.size = s; return b
func sphere(r: float, seg := 10) -> SphereMesh: var s := SphereMesh.new(); s.radius = r; s.height = r * 2; s.radial_segments = seg; s.rings = seg / 2; return s
func cone(r: float, h: float, seg := 5) -> CylinderMesh: var c := CylinderMesh.new(); c.top_radius = 0.0; c.bottom_radius = r; c.height = h; c.radial_segments = seg; c.rings = 1; return c
func cyl(rt: float, rb: float, h: float, seg := 12) -> CylinderMesh: var c := CylinderMesh.new(); c.top_radius = rt; c.bottom_radius = rb; c.height = h; c.radial_segments = seg; return c
func crystal(r: float) -> PrismMesh: var p := PrismMesh.new(); p.size = Vector3(r, r * 2.0, r); return p

# ---------- registry ----------
func reg(e: Dictionary) -> Dictionary:
	e.merge({"alive": true, "regrow": -1.0, "scan": "", "frag": "", "needs": "", "site": false, "moving": null, "node": null}, false)
	ents.append(e); by_id[e.id] = e
	if e.moving == null:
		var k := Vector2i(int(floor(e.pos.x / 32.0)), int(floor(e.pos.z / 32.0)))
		if not grid.has(k): grid[k] = []
		grid[k].append(e)
	else: moving.append(e)
	if e.node: add_child(e.node)
	return e

func ent(id: String): return by_id.get(id)

func harvest(e: Dictionary, regrow_sec: float) -> void:
	e.alive = false; e.regrow = Game.time + regrow_sec if regrow_sec > 0 else -1.0
	if e.node: e.node.visible = false

func remove_ent(e: Dictionary) -> void:
	e.alive = false
	if e.node: e.node.queue_free()
	moving.erase(e); ents.erase(e); by_id.erase(e.id)
	var k := Vector2i(int(floor(e.pos.x / 32.0)), int(floor(e.pos.z / 32.0)))
	if grid.has(k): grid[k].erase(e)

func _place(b: String, n: int, seed: int, min_w := 0.5) -> Array:
	var rng := RandomNumberGenerator.new(); rng.seed = seed; var out := []; var t := 0
	var bi := 0
	for i in World.BIOMES.size():
		if World.BIOMES[i].id == b: bi = i
	var B: Dictionary = World.BIOMES[bi]
	while out.size() < n and t < n * 200:
		t += 1
		var a := rng.randf() * TAU; var d := sqrt(rng.randf()) * 300.0
		var x: float = B.x + cos(a) * d; var z: float = B.z + sin(a) * d
		if Vector2(x, z).length() > World.WORLD_R - 60.0: continue
		if World.weights(x, z)[bi] < min_w: continue
		out.append(Vector3(x, World.floor_at(x, z), z))
	return out

func build() -> void:
	var seed := 100
	for b in ["sunlit", "kelp", "reefs", "crimson", "thermal", "trench"]:
		_nodes(b, 140 if b == "sunlit" else 70, "outcrop", seed, 0.45); seed += 1
	for spec in [["sunlit", 70, "bladder"], ["kelp", 50, "bladder"], ["sunlit", 50, "salt"], ["sunlit", 45, "quartz"], ["reefs", 30, "quartz"], ["sunlit", 40, "coral"], ["reefs", 60, "coral"], ["reefs", 28, "clam"], ["kelp", 120, "kelpknot"], ["crimson", 80, "frond"], ["thermal", 45, "sulfurbloom"], ["trench", 40, "voidshard"]]:
		_nodes(spec[0], spec[1], spec[2], seed, 0.6 if spec[2] == "sulfurbloom" else 0.5); seed += 1
	var rng := RandomNumberGenerator.new(); rng.seed = 999; var ci := 0
	for i in 600:
		if ci >= 45: break
		var p := Vector3(-140 + rng.randf() * 420, -200 + rng.randf() * 60, -640 + rng.randf() * 300)
		var mg := World.cave_margin(p)
		if mg < 1.0 or mg > 4.0: continue
		_add_node("lumen_%d" % ci, "lumen", "caverns", p, ci); ci += 1
	for fi in Data.FRAGMENTS.size():
		var f: Dictionary = Data.FRAGMENTS[fi]
		var pts: Array = [Vector3(40, -183, -520), Vector3(-90, -204, -600)] if f.biome == "caverns" else _place(f.biome, f.need + 2, 500 + fi * 7, 0.55)
		for i in pts.size(): _add_fragment("%s_%d" % [f.id, i], f, pts[i])
	_build_pod(); _build_camp(); _build_lantern(); _build_array(); _build_cave_cache()

func _nodes(b: String, n: int, kind: String, seed: int, min_w: float) -> void:
	var pts := _place(b, n, seed, min_w)
	for i in pts.size(): _add_node("%s_%s_%d" % [kind, b, i], kind, b, pts[i], i)

func _pick_ore(b: String, r: float) -> String:
	var acc := 0.0
	for o in ORE[b]:
		acc += o[1]
		if r < acc: return o[0]
	return ORE[b][0][0]

func _add_node(id: String, kind: String, biome: String, p: Vector3, i: int) -> void:
	var r := fmod(i * 0.618, 1.0); var g := Node3D.new(); g.position = p
	var label := ""; var scan := ""; var needs := ""; var item := ""; var n := 1; var regrow := 300.0; var pr := 1.0
	match kind:
		"outcrop":
			item = _pick_ore(biome, r); var c: Color = Data.ITEMS[item].color
			g.add_child(mi(sphere(0.7, 6), m(Color("5a5a62")), Vector3(0, 0.4, 0), Vector3(r * 3, r * 7, 0), Vector3(1.1, 0.8, 1)))
			g.add_child(mi(crystal(0.45), m(c, c, 0.4), Vector3(0.3, 0.75, 0.2)))
			label = "Break nodule (%s)" % Data.item_name(item); scan = "fl_outcrop"; n = 2 if biome == "sunlit" and r < 0.3 else 1
		"bladder":
			for k in 4: g.add_child(mi(sphere(0.35, 8), m(Color("9fd8b5"), Color("205030")), Vector3(cos(k * 1.7) * 0.4, 0.4 + k * 0.25, sin(k * 1.7) * 0.4)))
			item = "bladder"; label = "Pick Bladderpod"; scan = "fl_bladder"; regrow = 240.0
		"salt":
			g.add_child(mi(cyl(0.6, 0.7, 0.15, 8), m(Color("f2ede0")), Vector3(0, 0.08, 0))); item = "salt"; label = "Scrape Salt Crust"; regrow = 400.0
		"quartz":
			for k in 3: g.add_child(mi(crystal(0.4), m(Color("e6f2ff"), Color("506070")), Vector3(k * 0.3 - 0.3, 0.4, (k % 2) * 0.3), Vector3(0, 0, (k - 1) * 0.3)))
			item = "quartz"; label = "Take Quartz"; regrow = 400.0
		"coral":
			for k in 5: g.add_child(mi(cone(0.25, 1.2), m(Color("f08a9a")), Vector3(cos(k) * 0.4, 0.6, sin(k) * 0.4), Vector3(cos(k) * 0.5, 0, sin(k) * 0.5)))
			item = "coral"; n = 2; label = "Cut Coral Shard"; needs = "knife"; scan = "fl_coral"; regrow = 400.0
		"clam":
			g.add_child(mi(sphere(0.9, 10), m(Color("b0a0c0")), Vector3.ZERO, Vector3.ZERO, Vector3(1, 0.4, 1)))
			g.add_child(mi(sphere(0.35, 8), m(Color("f4e6f8"), Color("605060")), Vector3(0, 0.3, 0)))
			item = "nacre"; label = "Pry open Mirror Clam"; needs = "knife"; scan = "fl_clam"; regrow = 700.0; pr = 1.3
		"kelpknot":
			for k in 6: g.add_child(mi(sphere(0.35, 6), m(Color("c89a3a")), Vector3(cos(k) * 0.5, 0.3, sin(k) * 0.5), Vector3.ZERO, Vector3(1, 1.6, 1)))
			item = "kelpfibre"; n = 2; label = "Cut Kelp Fibre"; needs = "knife"; scan = "fl_kelp"
		"frond":
			for k in 5: g.add_child(mi(cone(0.25, 2.2), m(Color("c02838"), Color("400010")), Vector3(cos(k * 1.3) * 0.5, 1, sin(k * 1.3) * 0.5)))
			item = "frondresin"; label = "Cut Frond Resin"; needs = "knife"; scan = "fl_frond"; regrow = 400.0
		"sulfurbloom":
			for k in 4: g.add_child(mi(crystal(0.4), m(Color("e6d84a"), Color("605010")), Vector3(cos(k * 2) * 0.4, 0.4, sin(k * 2) * 0.4)))
			item = "sulfur"; label = "Collect Sulfur Bloom"; scan = "fl_vent"; regrow = 400.0
		"voidshard":
			for k in 3: g.add_child(mi(cone(0.35, 2.4), m(Color("1a2040"), Color("3040a0")), Vector3(k * 0.4 - 0.4, 1, (k % 2) * 0.4), Vector3(0, 0, (k - 1) * 0.4)))
			item = "voidglass"; label = "Chip Void Glass"; needs = "knife"; regrow = 900.0
		"lumen":
			for k in 4: g.add_child(mi(crystal(0.35), m(Color("7ab8ff"), Color("3a7aff"), 2.0), Vector3(cos(k * 1.6) * 0.35, 0, sin(k * 1.6) * 0.35), Vector3(cos(k) * 0.5, 0, sin(k) * 0.5)))
			item = "lumen"; label = "Harvest Lumen Crystal"; needs = "knife"; scan = "fl_lumen"; regrow = 900.0
	var e := {"id": id, "kind": kind, "pos": p + Vector3(0, 0.5, 0), "r": pr, "node": g, "scan": scan, "needs": needs}
	e.label = func(): return label
	e.act = func():
		if needs != "" and Game.inv.count(needs) == 0:
			Game.say("Needs a %s" % Data.item_name(needs), "warn"); return
		if needs == "knife": Sfx.play("knife")
		if Game.give(item, n): harvest(e, regrow)
	reg(e)

func _add_fragment(id: String, f: Dictionary, p: Vector3) -> void:
	var g := Node3D.new(); g.position = p; var ry := fmod(p.x * 7.0, 3.0)
	g.add_child(mi(box(Vector3(1.6, 0.5, 1)), m(Color("707a88")), Vector3(0, 0.3, 0), Vector3(0.3, ry, 0.2)))
	g.add_child(mi(box(Vector3(1.62, 0.12, 0.4)), m(f.color, f.color, 0.8), Vector3(0, 0.5, 0), Vector3(0.3, ry, 0.2)))
	g.add_child(mi(box(Vector3(0.5, 0.9, 0.5)), m(Color("505a68")), Vector3(0.7, 0.4, -0.3), Vector3(0, 0, 0.5)))
	var e := {"id": id, "kind": "fragment", "pos": p + Vector3(0, 0.5, 0), "r": 1.4, "node": g, "frag": f.id}
	e.label = func(): return "%s — scan with the Hand Scanner" % f.name
	e.act = func(): Game.say("Equip the Hand Scanner and hold use on it", "info")
	reg(e)

func _terminal(id: String, p: Vector3, log_id: String, after := Callable(), color := Color("40d0ff")) -> void:
	var g := Node3D.new(); g.position = p
	g.add_child(mi(box(Vector3(0.8, 1.2, 0.5)), m(Color("404850")), Vector3(0, 0.6, 0)))
	g.add_child(mi(box(Vector3(0.6, 0.4, 0.05)), m(color, color, 2.0), Vector3(0, 1.1, 0.26)))
	var e := {"id": id, "kind": "terminal", "pos": p + Vector3(0, 1, 0), "r": 1.2, "node": g, "site": true}
	e.label = func(): return "Re-read data terminal" if Game.flags.get("read_" + log_id, false) else "Download data terminal"
	e.act = func():
		Game.unlock_log(log_id); Game.flags["read_" + log_id] = true
		if after.is_valid(): after.call()
		Game.ui.open_log("log_" + log_id)
	reg(e)

func _crate(id: String, p: Vector3, items: Array) -> void:
	var g := Node3D.new(); g.position = p
	g.add_child(mi(box(Vector3(1.2, 0.8, 0.8)), m(Color("8a6a30")), Vector3(0, 0.4, 0)))
	g.add_child(mi(box(Vector3(1.22, 0.1, 0.82)), m(Color("ffc040"), Color("ffa000")), Vector3(0, 0.6, 0)))
	var e := {"id": id, "kind": "crate", "pos": p + Vector3(0, 0.5, 0), "r": 1.1, "node": g, "site": true}
	e.label = func(): return "Open supply crate"
	e.act = func():
		for it in items: Game.give(it[0], it[1])
		e.alive = false; g.visible = false; Game.flags["crate_" + id] = true
	reg(e)

func _wreck_box(p: Vector3, s: Vector3, ry: float, c := Color("6a7480")) -> void:
	add_child(mi(box(s), m(c), p, Vector3(0, ry, 0)))
	var cs := absf(cos(ry)); var sn := absf(sin(ry))
	World.add_solid("box", p, 0.0, Vector3((s.x * cs + s.z * sn) / 2.0, s.y / 2.0, (s.x * sn + s.z * cs) / 2.0))

func _on_floor(v: Vector3, dy := 0.0) -> Vector3: return Vector3(v.x, World.floor_at(v.x, v.z) + dy, v.z)

func _moving(id: String, lp: Vector3, label: Callable, act: Callable, r := 0.8, scan := "") -> void:
	var e := {"id": id, "kind": "pod", "pos": pod.global_transform * lp, "r": r, "scan": scan}
	e.moving = func(): return pod.global_transform * lp
	e.label = label; e.act = act; reg(e)

func _build_pod() -> void:
	pod = Node3D.new(); pod.position = POD_HOME; add_child(pod)
	var hull := m(Color("bfc4c8")); var hm := hull.duplicate(); hm.cull_mode = BaseMaterial3D.CULL_DISABLED
	pod.add_child(mi(cyl(2.4, 2.6, 4.2, 20), hm, Vector3(0, -0.6, 0)))
	var top := SphereMesh.new(); top.radius = 2.4; top.height = 2.4; top.is_hemisphere = true; top.radial_segments = 20; top.rings = 8
	pod.add_child(mi(top, hm, Vector3(0, 1.5, 0)))
	pod.add_child(mi(cyl(2.6, 2.6, 0.2, 20), m(Color("505860")), Vector3(0, -2.7, 0)))
	var band := cyl(2.62, 2.62, 0.4, 20); band.cap_top = false; band.cap_bottom = false
	var bm := m(Color("ff7a20"), Color("ff5000")).duplicate(); bm.cull_mode = BaseMaterial3D.CULL_BACK
	pod.add_child(mi(band, bm, Vector3(0, 0.6, 0)))
	pod.add_child(mi(box(Vector3(1.2, 1.4, 0.4)), m(Color("30404a"), Color("10a0ff"), 0.6), Vector3(0, -1.6, -2.1)))
	pod.add_child(mi(box(Vector3(0.8, 0.8, 0.3)), m(Color("e0e0e0"), Color("ff2040"), 0.4), Vector3(-1.8, -1.2, -1.2), Vector3(0, 0.9, 0)))
	pod.add_child(mi(box(Vector3(0.7, 0.5, 0.3)), m(Color("303840"), Color("40ff80"), 0.5), Vector3(1.8, -1.2, -1.2), Vector3(0, -0.9, 0)))
	var lamp := OmniLight3D.new(); lamp.light_color = Color("ffe0b0"); lamp.light_energy = 0.55; lamp.omni_range = 6.0; lamp.position = Vector3(0, 0.6, 0); pod.add_child(lamp)
	pod_interior = Interior.new("pod", "Escape Pod 7", pod)
	pod_interior.boxes = [AABB(Vector3(-1.75, -2.6, -1.75), Vector3(3.5, 4.0, 3.5))]
	pod_interior.exit_to = func(_l): return Vector3(pod.position.x + 3.6, -1.2, pod.position.z)
	_moving("pod_hatch_out", Vector3(2.7, -1.0, 0), func(): return "Enter Escape Pod 7", func(): Game.player.enter_interior(pod_interior, Vector3(1.2, -2.6, 0)), 1.6, "eq_pod")
	_moving("pod_top", Vector3(0, 3.6, 0), func(): return "Enter Escape Pod 7", func(): Game.player.enter_interior(pod_interior, Vector3(0, -2.6, 0.8)), 1.5)
	_moving("pod_fab", Vector3(0, -1.6, -1.9), func(): return "Use Fabricator", func(): Game.ui.open_craft("fab"), 0.8)
	_moving("pod_med", Vector3(-1.6, -1.2, -1.0),
		func(): return "Take Med Pack" if Game.time >= float(Game.flags.get("med_at", 0.0)) else "Medical cabinet restocking (%d min)" % ceili((float(Game.flags.get("med_at", 0.0)) - Game.time) / 60.0),
		func():
			if Game.time >= float(Game.flags.get("med_at", 0.0)) and Game.give("medkit"): Game.flags["med_at"] = Game.time + 600.0, 0.6)
	_moving("pod_radio", Vector3(1.6, -1.2, -1.0), func(): return "Radio log", func(): Game.ui.open_pda("logs"), 0.6)
	_moving("pod_hatch_in", Vector3(1.6, -1.6, 0.4), func(): return "Exit pod", func(): Game.player.exit_interior(), 0.7)
	for k in ["pod_fab", "pod_med", "pod_radio", "pod_hatch_in"]: by_id[k].inside = "pod"
	markers.append({"id": "pod", "name": "Pod 7", "node": pod, "color": Color("ffa040"), "visible": func(): return true})

func _build_camp() -> void:
	var c: Vector3 = SITE.camp; c.y = World.floor_at(c.x, c.z); SITE.camp = c
	var hm := m(Color("9aa4b0")).duplicate(); hm.cull_mode = BaseMaterial3D.CULL_DISABLED
	for i in 3:
		var p := _on_floor(Vector3(c.x + i * 9 - 9, 0, c.z + (i % 2) * 6), 2.2)
		var hab := cyl(2.5, 2.5, 9, 14); hab.cap_top = false; hab.cap_bottom = false
		add_child(mi(hab, hm, p, Vector3(0.1 * i, i * 0.7, PI / 2 + 0.15 * (i - 1))))
		World.add_solid("sphere", p, 2.4)
	_wreck_box(_on_floor(Vector3(c.x + 4, 0, c.z - 7), 1.5), Vector3(6, 3, 4), 0.3, Color("8a5a40"))
	add_child(mi(cyl(0.2, 0.3, 14, 6), m(Color("606870")), _on_floor(c, 7)))
	camp_beacon = mi(sphere(0.5), m(Color("ff3030"), Color("ff3030"), 3.0), _on_floor(c, 14)); add_child(camp_beacon)
	_terminal("t_camp1", _on_floor(Vector3(c.x - 3, 0, c.z + 3)), "camp1")
	_terminal("t_camp2", _on_floor(Vector3(c.x + 9, 0, c.z - 3)), "camp2", func(): Game.flags["show_lantern"] = true; Game.say("New site marked: Lantern Facility", "story"))
	_crate("c_camp1", _on_floor(Vector3(c.x + 2, 0, c.z + 8)), [["battery", 2], ["tank", 1], ["medkit", 2]])
	_crate("c_camp2", _on_floor(Vector3(c.x - 8, 0, c.z - 5)), [["ingot", 3], ["wiring", 2], ["lube", 1]])
	markers.append({"id": "camp", "name": "Redline Camp", "pos": c, "color": Color("ff5050"), "visible": func(): return Game.flags.get("show_camp", false)})

func _build_lantern() -> void:
	var c: Vector3 = SITE.lantern; c.y = World.floor_at(c.x, c.z); SITE.lantern = c
	var deck := c.y + 9.0
	for o in [Vector2(-8, -6), Vector2(8, -6), Vector2(-8, 6), Vector2(8, 6)]:
		add_child(mi(cyl(0.6, 0.8, 10, 8), m(Color("505860")), Vector3(c.x + o.x, c.y + 5, c.z + o.y)))
	_wreck_box(Vector3(c.x, deck, c.z), Vector3(20, 1, 16), 0.0, Color("3a4048"))
	_wreck_box(Vector3(c.x - 4, deck + 3, c.z), Vector3(10, 5, 12), 0.0, Color("6a7078"))
	add_child(mi(box(Vector3(8, 2, 0.05)), m(Color("ffd080"), Color("ffd080"), 2.0), Vector3(c.x - 4, deck + 3.5, c.z + 6.05)))
	for dx in [-8, 8]:
		var l := OmniLight3D.new(); l.light_color = Color("ffc070"); l.light_energy = 3.0; l.omni_range = 30.0; l.position = Vector3(c.x + dx, deck + 6, c.z + 8); add_child(l)
	_terminal("t_lantern1", Vector3(c.x + 5, deck + 0.5, c.z + 4), "lantern1", Callable(), Color("ffc070"))
	_terminal("t_lantern2", Vector3(c.x + 7, deck + 0.5, c.z - 5), "lantern2", func():
		if not Game.flags.get("got_fork", false): Game.give("arraykey"); Game.flags["got_fork"] = true
		Game.unlocked["rescore"] = true; Game.flags["show_array"] = true
		Game.say("Blueprint unlocked: Resonance Core", "story"); Game.say("New site marked: The Lumen Array", "story"), Color("ffc070"))
	_crate("c_lantern", Vector3(c.x + 1, deck + 0.5, c.z - 6), [["powercell", 1], ["advwiring", 2], ["alloy", 1]])
	markers.append({"id": "lantern", "name": "Lantern Facility", "pos": Vector3(c.x, deck, c.z), "color": Color("ffc070"), "visible": func(): return Game.flags.get("show_lantern", false)})

func _build_array() -> void:
	var c: Vector3 = SITE.array; c.y = World.floor_at(c.x, c.z); SITE.array = c
	var stone := m(Color("2a3040"), Color("101830"), 0.6); var vein := m(Color("6ab0ff"), Color("6ab0ff"), 3.0)
	for i in 10:
		var a := TAU * i / 10.0; var x := c.x + cos(a) * 26.0; var z := c.z + sin(a) * 26.0; var y := World.floor_at(x, z)
		add_child(mi(box(Vector3(3, 26, 3)), stone, Vector3(x, y + 12, z), Vector3(0, -a, 0)))
		add_child(mi(box(Vector3(0.4, 22, 3.05)), vein, Vector3(x, y + 12, z), Vector3(0, -a, 0)))
		World.add_solid("box", Vector3(x, y + 12, z), 0.0, Vector3(2, 13, 2))
	add_child(mi(cyl(3, 4.5, 5, 10), stone, Vector3(c.x, c.y + 2.5, c.z)))
	World.add_solid("box", Vector3(c.x, c.y + 2.5, c.z), 0.0, Vector3(3.2, 2.5, 3.2))
	relay_glow = mi(sphere(1.2, 12), m(Color("8ab8ff"), Color("8ab8ff"), 4.0), Vector3(c.x, c.y + 6.5, c.z)); add_child(relay_glow)
	var l := OmniLight3D.new(); l.light_color = Color("6a9aff"); l.light_energy = 6.0; l.omni_range = 80.0; l.position = Vector3(c.x, c.y + 10, c.z); add_child(l)
	var e := {"id": "relay", "kind": "relay", "pos": Vector3(c.x, c.y + 6, c.z), "r": 3.0, "site": true, "scan": "site_array"}
	e.label = func():
		if Game.flags.get("ended", false): return "The relay hums quietly"
		if Game.inv.count("arraykey") == 0: return "A recess shaped for a key…"
		if Game.inv.count("rescore") == 0: return "The relay accepts the fork. It needs a Resonance Core."
		return "Seat the Resonance Core"
	e.act = func():
		Game.unlock_log("array")
		if Game.flags.get("ended", false): return
		if Game.inv.count("arraykey") > 0 and Game.inv.count("rescore") > 0:
			Game.inv.remove("rescore", 1); Game.main.ending()
		elif Game.inv.count("arraykey") == 0: Game.say("You need the Array Tuning Fork from the Lantern Facility", "warn")
		else: Game.say("You need a Resonance Core", "warn")
	reg(e)
	markers.append({"id": "array", "name": "Lumen Array", "pos": Vector3(c.x, c.y + 6, c.z), "color": Color("8ab8ff"), "visible": func(): return Game.flags.get("show_array", false)})

func _build_cave_cache() -> void:
	_terminal("t_cave", SITE.cave + Vector3(0, -2, 0), "cave", Callable(), Color("7ab8ff"))
	_crate("c_cave", Vector3(-20, -205, -618), [["lumen", 2], ["alloy", 1], ["chip", 1]])
	for i in World.entrance_tops.size():
		var t: Vector3 = World.entrance_tops[i]
		markers.append({"id": "cave%d" % i, "name": "Cave entrance", "pos": t, "color": Color("7ab8ff"), "visible": func(): return Game.flags.get("seen_cave%d" % i, false)})

func marker_pos(mk: Dictionary) -> Vector3:
	return mk.node.global_position if mk.has("node") else mk.pos

# ---------- picking & upkeep ----------
func pick(o: Vector3, d: Vector3, reach: float, filter := Callable()):
	var best = null; var bt := reach
	var cands: Array = []
	var ci := int(floor(o.x / 32.0)); var cj := int(floor(o.z / 32.0)); var span := int(ceil(reach / 32.0))
	for i in range(ci - span, ci + span + 1):
		for j in range(cj - span, cj + span + 1):
			cands.append_array(grid.get(Vector2i(i, j), []))
	cands.append_array(moving)
	for e in cands:
		if not e.alive: continue
		if filter.is_valid() and not filter.call(e): continue
		if e.moving != null: e.pos = e.moving.call()
		var t: float = (e.pos - o).dot(d)
		if t < -e.r or t > bt + e.r: continue
		var closest := o + d * maxf(t, 0.0)
		if closest.distance_to(e.pos) < e.r and maxf(0.0, t) < bt:
			bt = maxf(0.0, t); best = e
	return best

func update(dt: float) -> void:
	pod.position.y = sin(Game.time * 0.7) * 0.25 + 0.4
	pod.rotation = Vector3(cos(Game.time * 0.6) * 0.03, 0, sin(Game.time * 0.5) * 0.04)
	relay_glow.rotation.y += dt * 0.5; relay_glow.scale = Vector3.ONE * (2.0 if Game.flags.get("ended", false) else 1.0 + sin(Game.time * 2.0) * 0.1)
	camp_beacon.visible = sin(Game.time * 4.0) > 0.0
	cull_t -= dt
	if cull_t > 0.0: return
	cull_t = 0.4
	var cp: Vector3 = Game.player.pos
	for e in ents:
		if not e.alive and e.regrow > 0.0 and Game.time > e.regrow and e.frag == "":
			e.alive = true; e.regrow = -1.0
			if e.node: e.node.visible = true
		if e.node and e.alive and not e.site:
			e.node.visible = absf(e.pos.x - cp.x) < 140.0 and absf(e.pos.z - cp.z) < 140.0 and absf(e.pos.y - cp.y) < 140.0
	for i in World.entrance_tops.size():
		var t: Vector3 = World.entrance_tops[i]
		if not Game.flags.get("seen_cave%d" % i, false) and Vector2(t.x - cp.x, t.z - cp.z).length() < 60.0:
			Game.flags["seen_cave%d" % i] = true; Game.say("Discovered: a cave entrance", "story")

func save_data() -> Dictionary:
	var h := {}
	for e in ents:
		if not e.alive and e.moving == null: h[e.id] = e.regrow - Game.time if e.regrow > 0.0 else -1.0
	return h

func load_data(h: Dictionary) -> void:
	for id in h:
		var e = by_id.get(id)
		if e == null: continue
		e.alive = false
		if e.node: e.node.visible = false
		e.regrow = Game.time + float(h[id]) if float(h[id]) >= 0.0 else -1.0
