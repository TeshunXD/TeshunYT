class_name Base
extends Node3D
## Modular habitats on a world grid: cells (corridor, room, dome, shaft, moonpool, foundation),
## wall attachments (hatch, window, brace), interior items (locker, fabricator, bench, bunk),
## outside generators (solar, vent tap). Groups of connected cells share power, integrity and flooding.
## All cells together form one walkable Interior ("base").

const CW := 6.0
const CH := 4.0
const DIRS := [Vector3i(1, 0, 0), Vector3i(-1, 0, 0), Vector3i(0, 0, 1), Vector3i(0, 0, -1)]
const CELL_KINDS := ["corridor", "room", "observatory", "ladder", "moonpool", "foundation"]
const ROOMY := ["room", "observatory", "ladder", "moonpool"]

var cells := {}        # Vector3i -> cell dict
var outside: Array = [] # {id, pos, node, uid}
var groups := {}       # gid -> {energy, cap, gen, integ, flood, cells:[], warned}
var cell_gid := {}     # Vector3i -> gid
var interior: Interior
var anchor: Node3D
var ghost: Node3D
var ghost_key := ""
var ghost_ok := false
var target := {}       # current placement target
var next_uid := 1
var tick := 0.0
var _mats := {}

func _ready() -> void:
	anchor = Node3D.new(); add_child(anchor)
	interior = Interior.new("base", "Habitat", anchor)
	interior.air = func(): return air_at(Game.player.local)
	interior.exit_to = func(l): return _nearest_exit(l)

# ---------- materials & meshes ----------
func m(key: String) -> Material:
	if _mats.has(key): return _mats[key]
	var s := StandardMaterial3D.new(); s.cull_mode = BaseMaterial3D.CULL_DISABLED; s.roughness = 0.6
	match key:
		"hull": s.albedo_color = Color("c8ccd2"); s.metallic = 0.3
		"dark": s.albedo_color = Color("3a4048")
		"floor": s.albedo_color = Color("5a6068"); s.roughness = 0.9
		"accent": s.albedo_color = Color("ff8a2a"); s.emission_enabled = true; s.emission = Color("ff6a10"); s.emission_energy_multiplier = 0.4
		"glass": s.albedo_color = Color(0.6, 0.85, 1.0, 0.22); s.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA; s.metallic = 0.8; s.roughness = 0.05
		"screen": s.albedo_color = Color("103040"); s.emission_enabled = true; s.emission = Color("30c0ff"); s.emission_energy_multiplier = 1.5
		"panel": s.albedo_color = Color("1a3a2a"); s.emission_enabled = true; s.emission = Color("40ff90"); s.emission_energy_multiplier = 0.6
		"water": s.albedo_color = Color(0.1, 0.4, 0.6, 0.55); s.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		"solar": s.albedo_color = Color("1a2a5a"); s.metallic = 0.9; s.roughness = 0.2
		"ghost_ok": s.albedo_color = Color(0.3, 1.0, 0.5, 0.35); s.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA; s.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		"ghost_bad": s.albedo_color = Color(1.0, 0.3, 0.25, 0.35); s.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA; s.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		"vent": s.albedo_color = Color("6a4030"); s.emission_enabled = true; s.emission = Color("ff5a10"); s.emission_energy_multiplier = 1.2
	_mats[key] = s; return s

func _box(p: Node3D, size: Vector3, at: Vector3, mat: String, rot := Vector3.ZERO) -> MeshInstance3D:
	var b := BoxMesh.new(); b.size = size; var n := MeshInstance3D.new(); n.mesh = b; n.material_override = m(mat); n.position = at; n.rotation = rot; p.add_child(n); return n

func _cyl(p: Node3D, rt: float, rb: float, h: float, at: Vector3, mat: String, rot := Vector3.ZERO, caps := true, seg := 16) -> MeshInstance3D:
	var c := CylinderMesh.new(); c.top_radius = rt; c.bottom_radius = rb; c.height = h; c.radial_segments = seg; c.cap_top = caps; c.cap_bottom = caps
	var n := MeshInstance3D.new(); n.mesh = c; n.material_override = m(mat); n.position = at; n.rotation = rot; p.add_child(n); return n

static func dir_index(d: Vector3i) -> int: return DIRS.find(d)

func world_of(c: Vector3i) -> Vector3: return Vector3(c.x * CW, c.y * CH, c.z * CW)
func cell_of(p: Vector3) -> Vector3i: return Vector3i(roundi(p.x / CW), floori(p.y / CH), roundi(p.z / CW))

## Which horizontal sides a cell type can connect through.
func connects(id: String, rot: int, d: int) -> bool:
	if id == "corridor": return (d < 2) if rot == 0 else (d >= 2)
	return id in ROOMY

func is_open(c: Vector3i, d: int) -> bool:
	var me = cells.get(c); var o = cells.get(c + DIRS[d])
	if me == null or o == null: return false
	return connects(me.id, me.rot, d) and connects(o.id, o.rot, d ^ 1)

## Distance from the cell centre to the outer wall on side d (where attachments go).
func wall_dist(id: String, rot: int, d: int) -> float:
	if id == "corridor" and not connects(id, rot, d): return 1.45
	if id == "ladder": return 3.0
	return 3.0

# ---------- cell visuals ----------
func _build_cell_node(id: String, rot: int, opens: Array, attach: Dictionary, hole := false) -> Node3D:
	var g := Node3D.new()
	match id:
		"foundation":
			_box(g, Vector3(6, 0.5, 6), Vector3(0, 3.75, 0), "dark")
			for o in [Vector2(-2.5, -2.5), Vector2(2.5, -2.5), Vector2(-2.5, 2.5), Vector2(2.5, 2.5)]: _box(g, Vector3(0.5, 6, 0.5), Vector3(o.x, 0.5, o.y), "dark")
		"corridor":
			var axis := Vector3(0, 0, PI / 2) if rot == 0 else Vector3(PI / 2, 0, 0)
			_cyl(g, 1.5, 1.5, 6.0, Vector3(0, 1.6, 0), "hull", axis, false, 14)
			_box(g, Vector3(6, 0.15, 2.4) if rot == 0 else Vector3(2.4, 0.15, 6), Vector3(0, 0.22, 0), "floor")
			for d in 4:
				if connects(id, rot, d) and not opens[d]:
					var dv := Vector3(DIRS[d]); _cyl(g, 1.5, 1.5, 0.15, dv * 2.95 + Vector3(0, 1.6, 0), "hull", axis, true, 14)
			for i in 2: _box(g, Vector3(0.3, 0.1, 0.3), Vector3(0, 2.95, 0) + (Vector3(1.6, 0, 0) if rot == 0 else Vector3(0, 0, 1.6)) * (i * 2 - 1), "accent")
		_:
			if hole: _ring(g, 0.15, "floor")
			elif id != "moonpool": _box(g, Vector3(6, 0.3, 6), Vector3(0, 0.15, 0), "floor")
			if id == "moonpool":
				for o in [[Vector3(0, 0.15, 2.25), Vector3(6, 0.3, 1.5)], [Vector3(0, 0.15, -2.25), Vector3(6, 0.3, 1.5)], [Vector3(2.25, 0.15, 0), Vector3(1.5, 0.3, 3)], [Vector3(-2.25, 0.15, 0), Vector3(1.5, 0.3, 3)]]: _box(g, o[1], o[0], "floor")
				_box(g, Vector3(3, 0.05, 3), Vector3(0, -0.3, 0), "water")
				for o in [Vector3(1.5, 0.35, 0), Vector3(-1.5, 0.35, 0), Vector3(0, 0.35, 1.5), Vector3(0, 0.35, -1.5)]: _box(g, Vector3(3.1 if o.x == 0 else 0.1, 0.1, 3.1 if o.z == 0 else 0.1), o, "accent")
			if id == "observatory":
				var dome := SphereMesh.new(); dome.radius = 3.0; dome.height = 3.0; dome.is_hemisphere = true; dome.radial_segments = 20; dome.rings = 8
				var dn := MeshInstance3D.new(); dn.mesh = dome; dn.material_override = m("glass"); dn.position.y = 1.0; g.add_child(dn)
				_box(g, Vector3(6, 0.2, 6), Vector3(0, 1.0, 0), "glass").visible = false
				for d in 4:
					if not opens[d]: _box(g, Vector3(0.12 if d < 2 else 6, 1.0, 6 if d < 2 else 0.12), Vector3(DIRS[d]) * 2.95 + Vector3(0, 0.5, 0), "hull")
			else:
				if id == "ladder": _ring(g, 3.85, "hull")
				else: _box(g, Vector3(6, 0.3, 6), Vector3(0, 3.85, 0), "hull")
				for d in 4:
					var dv := Vector3(DIRS[d]); var a = attach.get(d, "")
					if opens[d]:
						# open doorway frame between modules
						_box(g, Vector3(0.2 if d < 2 else 6, 0.5, 6 if d < 2 else 0.2), dv * 2.95 + Vector3(0, 3.45, 0), "hull")
						continue
					var wall_mat := "glass" if a == "window" else "hull"
					var w := Vector3(0.15 if d < 2 else 6, 4.0, 6 if d < 2 else 0.15)
					if a == "hatch":
						for s in [-1, 1]:
							var off := Vector3(0, 0, 1.9) if d < 2 else Vector3(1.9, 0, 0)
							_box(g, Vector3(0.15 if d < 2 else 2.2, 4.0, 2.2 if d < 2 else 0.15), dv * 2.95 + off * s + Vector3(0, 2.0, 0), "hull")
						_box(g, Vector3(0.15 if d < 2 else 1.6, 1.4, 1.6 if d < 2 else 0.15), dv * 2.95 + Vector3(0, 3.3, 0), "hull")
						_box(g, Vector3(0.2 if d < 2 else 1.6, 2.6, 1.6 if d < 2 else 0.2), dv * 2.98 + Vector3(0, 1.3, 0), "dark")
						_box(g, Vector3(0.25 if d < 2 else 1.7, 0.1, 1.7 if d < 2 else 0.25), dv * 3.0 + Vector3(0, 2.65, 0), "accent")
					else:
						_box(g, w, dv * 2.95 + Vector3(0, 2.0, 0), wall_mat)
						if a == "window": _box(g, Vector3(0.2 if d < 2 else 6, 0.2, 6 if d < 2 else 0.2), dv * 2.95 + Vector3(0, 2.0, 0), "hull")
					if a == "brace":
						for s in [-1, 1]:
							var off2 := Vector3(0, 0, 1.5) if d < 2 else Vector3(1.5, 0, 0)
							_box(g, Vector3(0.3, 4.2, 0.3), dv * 3.15 + off2 * s + Vector3(0, 2.0, 0), "dark")
			if id == "ladder":
				_cyl(g, 0.9, 0.9, 4.0, Vector3(0, 2.0, 0), "hull", Vector3.ZERO, false, 12)
				for i in 8: _box(g, Vector3(0.7, 0.06, 0.06), Vector3(0, 0.5 + i * 0.5, -0.75), "accent")
	return g

func _ring(g: Node3D, y: float, mat: String) -> void:
	for o in [[Vector3(0, y, 2.0), Vector3(6, 0.3, 2)], [Vector3(0, y, -2.0), Vector3(6, 0.3, 2)], [Vector3(2.0, y, 0), Vector3(2, 0.3, 2)], [Vector3(-2.0, y, 0), Vector3(2, 0.3, 2)]]: _box(g, o[1], o[0], mat)

func _opens(c: Vector3i) -> Array:
	var o := []
	for d in 4: o.append(is_open(c, d))
	return o

func _refresh_cell(c: Vector3i) -> void:
	var cell = cells.get(c)
	if cell == null: return
	if cell.node: cell.node.queue_free()
	for s in cell.solids: World.remove_solid(s)
	cell.solids = []
	var below = cells.get(c + Vector3i(0, -1, 0))
	cell.node = _build_cell_node(cell.id, cell.rot, _opens(c), cell.attach, below != null and below.id == "ladder" and cell.id in ROOMY)
	cell.node.position = world_of(c); add_child(cell.node)
	if cell.id in ROOMY:
		var l := OmniLight3D.new(); l.light_color = Color("e0f0ff"); l.light_energy = 1.2; l.omni_range = 7.0; l.position = Vector3(0, 3.2, 0); cell.node.add_child(l); cell.light = l
		var fw := MeshInstance3D.new(); var pm := PlaneMesh.new(); pm.size = Vector2(5.8, 5.8); fw.mesh = pm; fw.material_override = m("water"); fw.visible = false; cell.node.add_child(fw); cell.flood_mesh = fw
	for it in cell.items.values(): _place_item_node(c, it)
	# collision shell: floor, roof, walls (moonpools leave the floor open; open sides leave no wall)
	var w := world_of(c)
	if cell.id == "foundation":
		cell.solids.append(World.add_solid("box", w + Vector3(0, 2.0, 0), 0.0, Vector3(3, 2, 3), c))
	elif cell.id == "corridor":
		var h := Vector3(3, 1.6, 1.5) if cell.rot == 0 else Vector3(1.5, 1.6, 3)
		cell.solids.append(World.add_solid("box", w + Vector3(0, 1.6, 0), 0.0, h, c))
	else:
		if cell.id != "moonpool": cell.solids.append(World.add_solid("box", w + Vector3(0, 0.15, 0), 0.0, Vector3(3, 0.2, 3), c))
		cell.solids.append(World.add_solid("box", w + Vector3(0, 3.85, 0), 0.0, Vector3(3, 0.2, 3), c))
		for d in 4:
			if not cells.has(c + DIRS[d]):
				var dv := Vector3(DIRS[d]); cell.solids.append(World.add_solid("box", w + dv * 2.95 + Vector3(0, 2, 0), 0.0, Vector3(0.2 if d < 2 else 3, 2, 3 if d < 2 else 0.2), c))

# ---------- interior items ----------
func slot_pos(c: Vector3i, slot: int) -> Vector3:
	return world_of(c) + Vector3(DIRS[slot]) * 2.3 + Vector3(0, 0.3, 0)

func _place_item_node(c: Vector3i, it: Dictionary) -> void:
	var cell: Dictionary = cells[c]; var g := Node3D.new(); var d: int = it.slot
	g.position = Vector3(DIRS[d]) * 2.3 + Vector3(0, 0.3, 0)
	g.rotation.y = [-PI / 2, PI / 2, 0.0, PI][d] + PI
	match it.id:
		"locker": _box(g, Vector3(1.2, 2.2, 0.6), Vector3(0, 1.1, 0), "dark"); _box(g, Vector3(1.0, 0.08, 0.05), Vector3(0, 1.6, -0.32), "accent")
		"fabricator": _box(g, Vector3(1.4, 1.1, 0.7), Vector3(0, 0.55, 0), "hull"); _box(g, Vector3(1.0, 0.6, 0.05), Vector3(0, 1.5, 0.0), "screen"); _box(g, Vector3(0.9, 0.3, 0.5), Vector3(0, 1.1, -0.1), "dark")
		"lab": _box(g, Vector3(1.8, 0.9, 0.8), Vector3(0, 0.45, 0), "hull"); _box(g, Vector3(0.8, 0.5, 0.05), Vector3(0.4, 1.4, 0.2), "screen"); _cyl(g, 0.2, 0.25, 0.5, Vector3(-0.5, 1.15, 0), "glass")
		"bed": _box(g, Vector3(1.0, 0.4, 2.2), Vector3(0, 0.2, 0), "dark"); _box(g, Vector3(0.9, 0.15, 2.0), Vector3(0, 0.47, 0), "panel")
	cell.node.add_child(g); it.node = g
	if it.ent == null or not Game.ents.by_id.has(it.uid): _item_ent(c, it)

func _item_ent(c: Vector3i, it: Dictionary) -> void:
	var p := slot_pos(c, it.slot) + Vector3(0, 1.0, 0)
	var e := {"id": it.uid, "kind": "base_item", "pos": p, "r": 1.0, "inside": "base"}
	match it.id:
		"locker":
			e.label = func(): return "Open locker"
			e.act = func(): Game.ui.open_container(it.store, "Storage Locker")
		"fabricator":
			e.label = func(): return "Use Fabricator" if power_at(c) > 2.0 else "Fabricator — no power"
			e.act = func():
				if power_at(c) > 2.0: Game.ui.open_craft("base", c)
				else: Game.say("Not enough power. Build a Solar Array or Vent Tap nearby.", "warn"); Sfx.play("deny")
		"lab":
			e.label = func(): return "Analysis Bench: decode a partial blueprint (10 power)"
			e.act = func():
				if power_at(c) < 10.0: Game.say("Needs 10 power", "warn"); return
				if Game.complete_partial(): draw(c, 10.0); Sfx.play("scan")
				else: Game.say("No partly scanned blueprints to decode", "info")
		"bed":
			e.label = func(): return "Sleep (sets respawn point)"
			e.act = func():
				Game.player.spawn = {"kind": "bed", "id": it.uid}
				if Game.day < 0.22 or Game.day > 0.78:
					Game.day = 0.27; Game.ui.fade("You sleep until morning.")
				else: Game.say("Respawn point set. You can only sleep at night.", "info")
	it.ent = Game.ents.reg(e)

# ---------- groups: power, integrity, flooding ----------
func _regroup() -> void:
	var old := cell_gid.duplicate(); var old_groups := groups
	cell_gid = {}; groups = {}; var gid := 0
	for c in cells:
		if cell_gid.has(c): continue
		gid += 1; var stack := [c]; var members := []
		cell_gid[c] = gid
		while not stack.is_empty():
			var k: Vector3i = stack.pop_back(); members.append(k)
			for n in [k + Vector3i(1, 0, 0), k - Vector3i(1, 0, 0), k + Vector3i(0, 0, 1), k - Vector3i(0, 0, 1), k + Vector3i(0, 1, 0), k - Vector3i(0, 1, 0)]:
				if cells.has(n) and not cell_gid.has(n): cell_gid[n] = gid; stack.append(n)
		var energy := 25.0; var flood := 0.0; var found := false
		for k in members:
			if old.has(k) and old_groups.has(old[k]):
				var og: Dictionary = old_groups[old[k]]
				energy = maxf(energy, og.energy) if found else og.energy; flood = maxf(flood, og.flood); found = true
		groups[gid] = {"energy": energy, "cap": 60.0, "gen": 0.0, "integ": 10.0, "flood": flood, "cells": members, "warned": false, "depth": 0.0}
	_rebuild_interior(); _recompute()

func _recompute() -> void:
	for g in groups.values():
		var integ := 10.0; var top := -INF
		for k in g.cells:
			var cell: Dictionary = cells[k]; integ += float(Data.piece(cell.id).integrity)
			for a in cell.attach.values(): integ += float(Data.piece(a).integrity)
			top = maxf(top, world_of(k).y)
		g.depth = -top
		integ -= g.cells.size() * maxf(0.0, (g.depth - 60.0) / 70.0)
		g.integ = integ
		var nsrc := 0
		for o in outside:
			if _group_of_pos(o.pos) == g: nsrc += 1
		g.cap = 60.0 + 40.0 * nsrc

func _group_of_pos(p: Vector3):
	var best = null; var bd := 32.0
	for k in cells:
		var d := world_of(k).distance_to(p)
		if d < bd: bd = d; best = groups.get(cell_gid.get(k))
	return best

func group_at(c: Vector3i): return groups.get(cell_gid.get(c))
func power_at(c: Vector3i) -> float:
	var g = group_at(c); return g.energy if g else 0.0
func draw(c: Vector3i, n: float) -> bool:
	var g = group_at(c)
	if g == null or g.energy < n: return false
	g.energy -= n; return true

## For docked vehicles: draw up to n power from the group of the moonpool nearest p.
func draw_near(p: Vector3, n: float) -> float:
	var g = _group_of_pos(p)
	if g == null: return 0.0
	var k: float = minf(n, g.energy); g.energy -= k; return k

func air_at(local: Vector3) -> bool:
	var c := cell_of(local + Vector3(0, 0.5, 0))
	var g = group_at(c)
	if g == null:
		for d in [Vector3i(0, -1, 0), Vector3i(1, 0, 0), Vector3i(-1, 0, 0), Vector3i(0, 0, 1), Vector3i(0, 0, -1)]:
			g = group_at(c + d)
			if g: break
	if g == null: return true
	return g.flood < 0.5 and g.energy > 0.0

func update(dt: float) -> void:
	tick -= dt
	if tick <= 0.0:
		var step := 1.0; tick = step
		for g in groups.values():
			var gen := 0.0
			for o in outside:
				if _group_of_pos(o.pos) != g: continue
				if o.id == "solar": gen += 1.5 * Game.ocean.sun_k * clampf(1.0 + o.pos.y / 110.0, 0.0, 1.0)
				elif o.id == "thermal": gen += 2.5 if _vent_heat(o.pos) > 0.0 else 0.0
			var use: float = 0.04 * g.cells.size()
			g.gen = gen
			g.energy = clampf(g.energy + (gen - use) * step, 0.0, g.cap)
			if g.integ < 0.0:
				g.flood = minf(1.0, g.flood + (-g.integ) * 0.0025 * step)
				if not g.warned:
					g.warned = true; Game.say("HULL BREACH: habitat is leaking. Add Hull Braces or Foundations, then weld the leak.", "warn"); Sfx.play("alarm"); Sfx.play("creak")
			else: g.warned = false
		for c in cells:
			var cell: Dictionary = cells[c]; var g = group_at(c)
			if cell.get("light"): cell.light.light_energy = 1.2 if g.energy > 0.0 else 0.0
			if cell.get("flood_mesh"):
				cell.flood_mesh.visible = g.flood > 0.02; cell.flood_mesh.position.y = 0.3 + g.flood * 3.4
	if Game.player.interior == null and Game.player.vehicle == null and not Game.player.dead:
		var p: Vector3 = Game.player.pos
		var c := cell_of(p + Vector3(0, 1.0, 0)); var cell = cells.get(c)
		if cell and cell.id == "moonpool":
			var l := p - world_of(c)
			if absf(l.x) < 1.4 and absf(l.z) < 1.4 and l.y > -1.2 and l.y < 0.6:
				Game.player.enter_interior(interior, world_of(c) + Vector3(0, 0.3, 2.2))

func _vent_heat(p: Vector3) -> float:
	for v in Game.ocean.vents:
		if Vector3(v.x, v.y, v.z).distance_to(p) < 25.0: return v.w
	return 0.0

func repair_at(p: Vector3) -> bool:
	var g = _group_of_pos(p)
	if g == null or g.flood <= 0.0: return false
	g.flood = maxf(0.0, g.flood - 0.25); return true

func status_text(c: Vector3i) -> String:
	var g = group_at(c)
	if g == null: return ""
	return "Power %d/%d (%+.1f/s)   Hull %s%.0f   %s" % [g.energy, g.cap, g.gen - 0.04 * g.cells.size(), "+" if g.integ >= 0 else "", g.integ, ("FLOODING %d%%" % int(g.flood * 100)) if g.flood > 0.01 else "Dry"]

# ---------- walkable interior ----------
func _rebuild_interior() -> void:
	var boxes := []; var ladders := []; var pools := []
	for c in cells:
		var cell: Dictionary = cells[c]; var w := world_of(c)
		match cell.id:
			"foundation": pass
			"corridor":
				var h := Vector3(3.0, 0, 1.1) if cell.rot == 0 else Vector3(1.1, 0, 3.0)
				boxes.append(AABB(w + Vector3(-h.x, 0.3, -h.z), Vector3(h.x * 2, 2.6, h.z * 2)))
			_:
				boxes.append(AABB(w + Vector3(-2.75, 0.3, -2.75), Vector3(5.5, 3.4, 5.5)))
				# widen through open sides so the doorway joins the neighbour's box
				for d in 4:
					if is_open(c, d):
						var dv := Vector3(DIRS[d]); var o = cells[c + DIRS[d]]
						var half := 1.05 if o.id == "corridor" else 2.75
						var ext := AABB(w + dv * 2.6 + Vector3(-half if d >= 2 else -0.5, 0.3, -half if d < 2 else -0.5), Vector3(half * 2 if d >= 2 else 1.0, 2.6, half * 2 if d < 2 else 1.0))
						boxes.append(ext)
				if cell.id == "ladder":
					var sh := AABB(w + Vector3(-0.8, 0.3, -0.8), Vector3(1.6, 4.3, 1.6)); boxes.append(sh); ladders.append(sh)
				if cell.id == "moonpool":
					pools.append(AABB(w + Vector3(-1.45, 0.2, -1.45), Vector3(2.9, 0.5, 2.9)))
	interior.boxes = boxes; interior.ladders = ladders; interior.pools = pools

func _nearest_exit(l: Vector3) -> Vector3:
	var best := l + Vector3(0, 6, 0); var bd := INF
	for c in cells:
		var cell: Dictionary = cells[c]
		for d in cell.attach:
			if cell.attach[d] != "hatch": continue
			var p := world_of(c) + Vector3(DIRS[d]) * (wall_dist(cell.id, cell.rot, d) + 1.5) + Vector3(0, 1.4, 0)
			if p.distance_to(l) < bd: bd = p.distance_to(l); best = p
		if cell.id == "moonpool":
			var p2 := world_of(c) + Vector3(0, -2.2, 0)
			if p2.distance_to(l) < bd: bd = p2.distance_to(l); best = p2
	return best

func interior_by_id(id: String): return interior if id == "base" and not cells.is_empty() else null

func respawn_at(uid: String, P) -> bool:
	for c in cells:
		for it in cells[c].items.values():
			if it.uid == uid:
				P.enter_interior(interior, slot_pos(c, it.slot) - Vector3(DIRS[it.slot]) * 1.4); return true
	return false

# ---------- hatches ----------
func _hatch_ents(c: Vector3i) -> void:
	var cell: Dictionary = cells[c]
	for d in cell.attach:
		if cell.attach[d] != "hatch": continue
		var dv := Vector3(DIRS[d]); var wd := wall_dist(cell.id, cell.rot, d); var w := world_of(c)
		var out_p := w + dv * (wd + 0.6) + Vector3(0, 1.4, 0); var in_feet := w + dv * (wd - 1.0) + Vector3(0, 0.3, 0)
		if cell.id == "corridor" and not connects(cell.id, cell.rot, d): in_feet = w + Vector3(0, 0.3, 0)
		var ex := w + dv * (wd + 1.6) + Vector3(0, 1.2, 0)
		var id_o := "hatch_o_%d_%d_%d_%d" % [c.x, c.y, c.z, d]; var id_i := "hatch_i_%d_%d_%d_%d" % [c.x, c.y, c.z, d]
		if not Game.ents.by_id.has(id_o):
			var eo := {"id": id_o, "kind": "hatch", "pos": out_p, "r": 1.4}
			eo.label = func(): return "Enter habitat"
			eo.act = func(): Game.player.enter_interior(interior, in_feet)
			Game.ents.reg(eo)
			var ei := {"id": id_i, "kind": "hatch", "pos": w + dv * (wd - 0.4) + Vector3(0, 1.3, 0), "r": 1.0, "inside": "base"}
			ei.label = func(): return "Exit habitat"
			ei.act = func(): Game.player.exit_interior(ex)
			Game.ents.reg(ei)

func _clear_hatch_ents(c: Vector3i, d: int) -> void:
	for pre in ["hatch_o_", "hatch_i_"]:
		var e = Game.ents.by_id.get("%s%d_%d_%d_%d" % [pre, c.x, c.y, c.z, d])
		if e: Game.ents.remove_ent(e)

# ---------- placement ----------
func _uid() -> String: next_uid += 1; return "bi_%d" % next_uid

func _cell_hit(o: Vector3, d: Vector3, reach: float) -> Dictionary:
	var t := 0.0
	while t < reach:
		var p := o + d * t; var c := cell_of(p)
		if cells.has(c):
			var l := p - world_of(c) - Vector3(0, CH / 2.0, 0)
			var ax := absf(l.x) / 3.0; var ay := absf(l.y) / 2.0; var az := absf(l.z) / 3.0
			var face: Vector3i
			if ay >= ax and ay >= az: face = Vector3i(0, signi(int(signf(l.y))), 0)
			elif ax >= az: face = Vector3i(signi(int(signf(l.x))), 0, 0)
			else: face = Vector3i(0, 0, signi(int(signf(l.z))))
			return {"cell": c, "face": face, "point": p, "t": t}
		t += 0.2
	return {}

## Updates the placement target and ghost for a piece. Returns a hint string.
func preview(o: Vector3, d: Vector3, piece_id: String, rot: int) -> String:
	var pc := Data.piece(piece_id); target = {}; ghost_ok = false
	var hint := ""
	if pc.is_empty(): _show_ghost(""); return ""
	var inside: bool = Game.player.interior == interior
	match pc.kind:
		"cell":
			if inside: _show_ghost(""); return "Build modules from outside"
			var hit := _cell_hit(o, d, 14.0); var c: Vector3i
			if not hit.is_empty(): c = hit.cell + hit.face
			else:
				var t := World.raycast(o, d, 18.0, 0.4)
				if t < 0.0: _show_ghost(""); return "Aim at the seafloor or an existing module"
				var p := o + d * t; c = Vector3i(roundi(p.x / CW), ceili((p.y - 1.0) / CH), roundi(p.z / CW))
			target = {"kind": "cell", "cell": c, "id": piece_id, "rot": rot}
			hint = _cell_ok(c, piece_id, rot); ghost_ok = hint == ""
			_show_ghost("%s_%d" % [piece_id, rot], world_of(c))
		"attach":
			if inside: _show_ghost(""); return "Place wall fittings from outside"
			var hit := _cell_hit(o, d, 10.0)
			if hit.is_empty() or hit.face.y != 0: _show_ghost(""); return "Aim at a module wall"
			var c: Vector3i = hit.cell; var di := dir_index(hit.face); var cell: Dictionary = cells[c]
			target = {"kind": "attach", "cell": c, "dir": di, "id": piece_id}
			if cell.id == "foundation": hint = "Not on a foundation"
			elif cells.has(c + hit.face) and is_open(c, di): hint = "That side joins another module"
			elif cell.attach.has(di): hint = "Wall already has a %s" % Data.piece(cell.attach[di]).name
			elif piece_id == "window" and cell.id == "corridor": hint = "Windows need a room wall"
			ghost_ok = hint == ""
			var wd := wall_dist(cell.id, cell.rot, di)
			_show_ghost("att_" + piece_id + ("x" if di < 2 else "z"), world_of(c) + Vector3(hit.face) * wd + Vector3(0, 2.0 if cell.id != "corridor" else 1.6, 0))
		"interior":
			if not inside: _show_ghost(""); return "Place this inside a habitat module"
			var p := o + d * 2.2; var c := cell_of(p + Vector3(0, 0.0, 0))
			if not cells.has(c): c = cell_of(Game.player.local + Vector3(0, 0.5, 0))
			var cell = cells.get(c)
			if cell == null or not (cell.id in ["room", "observatory", "moonpool"]): _show_ghost(""); return "Needs a Hab Room, Dome or Moonpool"
			var best := 0; var bd := -2.0
			for i in 4:
				var dd := Vector3(DIRS[i]).dot(Vector3(d.x, 0, d.z).normalized())
				if dd > bd: bd = dd; best = i
			target = {"kind": "interior", "cell": c, "slot": best, "id": piece_id}
			if cell.items.has(best): hint = "Something is already there"
			elif is_open(c, best): hint = "That wall is a doorway"
			elif cell.attach.get(best, "") == "hatch": hint = "That wall has a hatch"
			ghost_ok = hint == ""
			_show_ghost("int_" + piece_id, slot_pos(c, best), [-PI / 2, PI / 2, 0.0, PI][best] + PI)
		"outside":
			if inside: _show_ghost(""); return "Place generators outside"
			var hit := _cell_hit(o, d, 14.0); var p: Vector3
			if not hit.is_empty() and hit.face.y == 1: p = world_of(hit.cell) + Vector3(clampf(hit.point.x - world_of(hit.cell).x, -2.4, 2.4), 4.0, clampf(hit.point.z - world_of(hit.cell).z, -2.4, 2.4))
			else:
				var t := World.raycast(o, d, 18.0, 0.4)
				if t < 0.0: _show_ghost(""); return "Aim at the seafloor or a module roof"
				p = o + d * t
			target = {"kind": "outside", "pos": p, "id": piece_id}
			if _group_of_pos(p) == null: hint = "Must be within 30 m of a habitat module"
			elif piece_id == "thermal" and _vent_heat(p) <= 0.0: hint = "Needs a thermal vent within 25 m"
			elif piece_id == "solar" and p.y < -150.0: hint = "Too deep for sunlight"
			ghost_ok = hint == ""
			_show_ghost("out_" + piece_id, p)
	if hint == "" and not Game.inv.has_all(pc.cost): ghost_ok = false; hint = "Missing materials"
	_tint_ghost()
	return hint

func _cell_ok(c: Vector3i, id: String, rot: int) -> String:
	if cells.has(c): return "Space occupied"
	var w := world_of(c)
	if w.y + CH > -1.5: return "Must be fully underwater"
	var deepest := INF; var highest := -INF
	for o in [Vector2(0, 0), Vector2(2.8, 2.8), Vector2(-2.8, 2.8), Vector2(2.8, -2.8), Vector2(-2.8, -2.8)]:
		var f := World.floor_at(w.x + o.x, w.z + o.y); deepest = minf(deepest, f); highest = maxf(highest, f)
	if World.cave_margin(w + Vector3(0, 2, 0)) > -2.0 and w.y < World.floor_at(w.x, w.z) - 6.0: return "Cannot build inside caves"
	if id != "foundation" and highest > w.y + 1.6: return "Too far into the seafloor"
	if id == "foundation" and highest > w.y + CH - 0.3: return "Buried"
	if id == "moonpool" and highest > w.y - 3.0: return "Moonpool needs open water underneath"
	return ""

func _show_ghost(key: String, at := Vector3.ZERO, ry := 0.0) -> void:
	if key == "":
		if ghost: ghost.visible = false
		return
	if key != ghost_key:
		if ghost: ghost.queue_free()
		ghost_key = key
		if key.begins_with("att_"):
			ghost = Node3D.new(); var x := key.ends_with("x")
			_box(ghost, Vector3(0.4, 3.0, 2.2) if x else Vector3(2.2, 3.0, 0.4), Vector3.ZERO, "ghost_ok")
		elif key.begins_with("int_"):
			ghost = Node3D.new(); _box(ghost, Vector3(1.4, 1.6, 0.8), Vector3(0, 0.8, 0), "ghost_ok")
		elif key.begins_with("out_"):
			ghost = Node3D.new()
			if key == "out_solar": _box(ghost, Vector3(3, 0.15, 2), Vector3(0, 1.6, 0), "ghost_ok"); _box(ghost, Vector3(0.2, 1.6, 0.2), Vector3(0, 0.8, 0), "ghost_ok")
			else: _cyl(ghost, 0.8, 1.2, 3.0, Vector3(0, 1.5, 0), "ghost_ok")
		else:
			var parts := key.rsplit("_", true, 1)
			ghost = _build_cell_node(parts[0], int(parts[1]), [false, false, false, false], {})
		add_child(ghost)
	ghost.visible = true; ghost.position = at; ghost.rotation.y = ry

func _tint_ghost() -> void:
	if ghost == null: return
	var mat := m("ghost_ok" if ghost_ok else "ghost_bad")
	for n in ghost.find_children("*", "MeshInstance3D", true, false): n.material_override = mat
	for n in ghost.find_children("*", "Light3D", true, false): n.visible = false

func hide_ghost() -> void: _show_ghost("")

func place() -> bool:
	if target.is_empty() or not ghost_ok: Sfx.play("deny"); return false
	var pc := Data.piece(target.id)
	if not Game.inv.pay(pc.cost): Sfx.play("deny"); return false
	match target.kind:
		"cell": add_cell(target.cell, target.id, target.rot)
		"attach":
			var cell: Dictionary = cells[target.cell]; cell.attach[target.dir] = target.id
			_refresh_cell(target.cell); _hatch_ents(target.cell); _recompute()
		"interior":
			var it := {"id": target.id, "slot": target.slot, "uid": _uid(), "ent": null}
			if target.id == "locker": it.store = ItemContainer.new(16, "Storage Locker")
			cells[target.cell].items[target.slot] = it; _place_item_node(target.cell, it)
		"outside": add_outside(target.id, target.pos)
	Sfx.play("build"); Game.ocean.emit_bubbles(Game.player.pos + Vector3(0, 0, -2), 12, 1.0)
	if not Game.flags.get("built_once", false): Game.flags["built_once"] = true; Game.say("Tip: generators power the base. Hatches let you in. Q deconstructs.", "info")
	return true

func add_cell(c: Vector3i, id: String, rot: int, attach := {}, items := {}) -> void:
	cells[c] = {"id": id, "rot": rot, "node": null, "solids": [], "attach": attach, "items": items, "light": null, "flood_mesh": null}
	_refresh_cell(c)
	for d in 4:
		if cells.has(c + DIRS[d]): _refresh_cell(c + DIRS[d])
	if cells.has(c + Vector3i(0, 1, 0)): _refresh_cell(c + Vector3i(0, 1, 0))
	_hatch_ents(c); _regroup()

func add_outside(id: String, p: Vector3) -> void:
	var g := Node3D.new(); g.position = p
	if id == "solar":
		_box(g, Vector3(0.2, 1.6, 0.2), Vector3(0, 0.8, 0), "dark")
		_box(g, Vector3(3, 0.12, 2), Vector3(0, 1.65, 0), "solar", Vector3(0.25, 0, 0))
	else:
		_cyl(g, 0.8, 1.2, 3.0, Vector3(0, 1.5, 0), "dark"); _cyl(g, 0.5, 0.5, 0.3, Vector3(0, 3.1, 0), "vent")
		_box(g, Vector3(0.2, 0.2, 4), Vector3(0, 0.3, 2), "accent")
	add_child(g)
	outside.append({"id": id, "pos": p, "node": g, "uid": _uid(), "solid": World.add_solid("sphere", p + Vector3(0, 1.2, 0), 1.0)})
	_recompute()

## Removes what the player is aiming at with the builder and refunds its cost.
func deconstruct(o: Vector3, d: Vector3) -> bool:
	var inside: bool = Game.player.interior == interior
	if inside:
		var p := o + d * 2.2; var c := cell_of(p)
		if not cells.has(c): c = cell_of(Game.player.local + Vector3(0, 0.5, 0))
		var cell = cells.get(c)
		if cell == null or cell.items.is_empty(): return false
		var best := -1; var bd := 2.5
		for s in cell.items:
			var dd: float = (slot_pos(c, s) + Vector3(0, 1, 0) - o).cross(d).length()
			if dd < bd: bd = dd; best = s
		if best < 0: return false
		var it: Dictionary = cell.items[best]
		if it.has("store") and it.store.free_slots() < it.store.size: Game.say("Empty the locker first", "warn"); return false
		if not _refund(it.id): return false
		if it.ent: Game.ents.remove_ent(it.ent)
		it.node.queue_free(); cell.items.erase(best); Sfx.play("decon"); return true
	for i in outside.size():
		var ob: Dictionary = outside[i]
		if (ob.pos + Vector3(0, 1.2, 0) - o).cross(d).length() < 1.6 and (ob.pos - o).dot(d) > 0.0 and ob.pos.distance_to(o) < 12.0:
			if not _refund(ob.id): return false
			ob.node.queue_free(); World.remove_solid(ob.solid); outside.remove_at(i); _recompute(); Sfx.play("decon"); return true
	var hit := _cell_hit(o, d, 10.0)
	if hit.is_empty(): return false
	var c: Vector3i = hit.cell; var cell: Dictionary = cells[c]
	if hit.face.y == 0:
		var di := dir_index(hit.face)
		if cell.attach.has(di):
			if not _refund(cell.attach[di]): return false
			cell.attach.erase(di); _clear_hatch_ents(c, di); _refresh_cell(c); _recompute(); Sfx.play("decon"); return true
	if not cell.items.is_empty(): Game.say("Remove the fittings inside first", "warn"); return false
	if cells.has(c + Vector3i(0, 1, 0)): Game.say("Remove the module above first", "warn"); return false
	var inner: Vector3 = Game.player.local if Game.player.interior == interior else Vector3(1e9, 0, 0)
	if cell_of(inner + Vector3(0, 0.5, 0)) == c: return false
	if not _refund(cell.id): return false
	for di in cell.attach.keys(): _refund(cell.attach[di]); _clear_hatch_ents(c, di)
	for s in cell.solids: World.remove_solid(s)
	cell.node.queue_free(); cells.erase(c)
	for dd in 4:
		if cells.has(c + DIRS[dd]): _refresh_cell(c + DIRS[dd])
	_regroup(); Sfx.play("decon"); return true

func _refund(id: String) -> bool:
	var cost: Dictionary = Data.piece(id).cost
	var tmp := ItemContainer.new(Game.inv.size); tmp.load_data(Game.inv.to_data())
	for k in cost:
		if tmp.add(k, cost[k]) > 0: Game.say("Inventory too full to deconstruct", "warn"); return false
	for k in cost: Game.inv.add(k, cost[k])
	return true

# ---------- save ----------
func save_data() -> Dictionary:
	var cl := []
	for c in cells:
		var cell: Dictionary = cells[c]; var items := {}
		for s in cell.items:
			var it: Dictionary = cell.items[s]
			items[str(s)] = {"id": it.id, "uid": it.uid, "store": it.store.to_data() if it.has("store") else null}
		var at := {}
		for d in cell.attach: at[str(d)] = cell.attach[d]
		var g = group_at(c)
		cl.append({"c": [c.x, c.y, c.z], "id": cell.id, "rot": cell.rot, "attach": at, "items": items, "energy": g.energy if g else 0.0, "flood": g.flood if g else 0.0})
	var ol := []
	for o in outside: ol.append({"id": o.id, "pos": [o.pos.x, o.pos.y, o.pos.z]})
	return {"cells": cl, "outside": ol, "next_uid": next_uid}

func load_data(d: Dictionary) -> void:
	next_uid = int(d.get("next_uid", 1))
	var energy := {}
	for cd in d.get("cells", []):
		var c := Vector3i(int(cd.c[0]), int(cd.c[1]), int(cd.c[2]))
		var at := {}
		for k in cd.get("attach", {}): at[int(k)] = cd.attach[k]
		cells[c] = {"id": cd.id, "rot": int(cd.rot), "node": null, "solids": [], "attach": at, "items": {}, "light": null, "flood_mesh": null}
		for k in cd.get("items", {}):
			var src: Dictionary = cd.items[k]
			var it := {"id": src.id, "slot": int(k), "uid": src.uid, "ent": null}
			if src.id == "locker":
				it.store = ItemContainer.new(16, "Storage Locker")
				if src.store is Array: it.store.load_data(src.store)
			cells[c].items[int(k)] = it
		energy[c] = [float(cd.get("energy", 25.0)), float(cd.get("flood", 0.0))]
	for o in d.get("outside", []): outside.append({"id": o.id, "pos": Vector3(o.pos[0], o.pos[1], o.pos[2])})
	var outs := outside.duplicate(); outside = []
	for c in cells:
		_refresh_cell(c); _hatch_ents(c)
	for o in outs: add_outside(o.id, o.pos)
	_regroup()
	for c in energy:
		var g = group_at(c)
		if g: g.energy = energy[c][0]; g.flood = energy[c][1]
