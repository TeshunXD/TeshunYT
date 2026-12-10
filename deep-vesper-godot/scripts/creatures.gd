class_name Creatures
extends Node3D
## Fauna: procedural bodies, a behaviour state machine per agent, boids schooling, line of sight,
## pooling, spawn/despawn around the player, and AI level-of-detail.

var agents: Array = []
var pool := {}
var next_id := 1
var spawn_t := 0.0
var rng := RandomNumberGenerator.new()

const TABLE := {
	"sunlit": [["glimmerfin", 4], ["chimejelly", 3], ["spinebar", 1]],
	"kelp": [["glimmerfin", 2], ["reedkit", 3], ["frondlurker", 3]],
	"reefs": [["glimmerfin", 3], ["spinebar", 2], ["razorwake", 1], ["chimejelly", 2]],
	"crimson": [["razorwake", 2], ["reedkit", 1], ["chimejelly", 3]],
	"thermal": [["cinderray", 2], ["cragscuttle", 2], ["lanternpip", 2]],
	"caverns": [["cragscuttle", 3], ["lanternpip", 3]],
	"trench": [["lanternpip", 3]],
	"rim": [],
}
const SPEED := {"wander": 0.35, "school": 0.5, "feed": 0.25, "lurk": 0.1, "patrol": 0.45, "guard": 0.35, "hunt": 1.0, "strike": 1.4, "retreat": 0.8, "flee": 1.1, "return": 0.5}

func _init() -> void: rng.seed = 4242

# ---------- procedural bodies (original designs) ----------
func _mat(c: Color, glow := Color.BLACK, ek := 1.4, transparent := false) -> StandardMaterial3D:
	var m := StandardMaterial3D.new(); m.albedo_color = c; m.roughness = 0.5; m.metallic = 0.2
	if glow != Color.BLACK: m.emission_enabled = true; m.emission = glow; m.emission_energy_multiplier = ek
	if transparent: m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA; m.cull_mode = BaseMaterial3D.CULL_DISABLED
	return m

func _part(parent: Node3D, mesh: Mesh, mat: Material, at := Vector3.ZERO, sc := Vector3.ONE, rot := Vector3.ZERO) -> MeshInstance3D:
	var n := MeshInstance3D.new(); n.mesh = mesh; n.material_override = mat; n.position = at; n.scale = sc; n.rotation = rot; parent.add_child(n); return n

func _make_body(sp: Dictionary) -> Dictionary:
	var g := Node3D.new(); var parts := {}
	var L: float = sp.len; var glow: Color = sp.get("glow", Color.BLACK)
	var body := _mat(sp.color); var acc := _mat(sp.accent, glow)
	var E := preload("res://scripts/entities.gd")
	var sph := func(r: float, seg := 12) -> SphereMesh: var s := SphereMesh.new(); s.radius = r; s.height = r * 2; s.radial_segments = seg; s.rings = seg / 2; return s
	var cone := func(r: float, h: float, seg := 4) -> CylinderMesh: var c := CylinderMesh.new(); c.top_radius = 0.0; c.bottom_radius = r; c.height = h; c.radial_segments = seg; c.rings = 1; return c
	var bx := func(s: Vector3) -> BoxMesh: var b := BoxMesh.new(); b.size = s; return b
	match sp.shape:
		"fish":
			_part(g, sph.call(0.5), body, Vector3.ZERO, Vector3(0.32 * L, 0.38 * L, L))
			var tail := Node3D.new(); tail.position.z = 0.45 * L; g.add_child(tail)
			_part(tail, cone.call(0.22 * L, 0.4 * L, 3), acc, Vector3(0, 0, 0.2 * L), Vector3(0.25, 1.6, 1), Vector3(PI / 2, 0, 0)); parts.tail = tail
			_part(g, cone.call(0.12 * L, 0.3 * L, 3), acc, Vector3(0, 0.22 * L, 0.05 * L), Vector3(1, 1, 2))
			for s in [-1, 1]: _part(g, sph.call(0.04 * L + 0.02, 6), _mat(Color.BLACK, glow if glow != Color.BLACK else Color.BLACK), Vector3(s * 0.13 * L, 0.06 * L, -0.36 * L))
			if sp.temper in ["hunter", "ambush"]: parts.jaw = _part(g, cone.call(0.1 * L, 0.3 * L), acc, Vector3(0, -0.08 * L, -0.5 * L), Vector3.ONE, Vector3(-PI / 2, 0, 0))
			if sp.id == "frondlurker":
				for i in 6: _part(g, bx.call(Vector3(0.15 * L, 0.5 * L, 0.02)), _mat(Color("b0a040")), Vector3(0, 0.25 * L, -0.3 * L + i * 0.12 * L), Vector3.ONE, Vector3(0.6, 0, 0))
			if sp.id == "spinebar":
				for i in 5: _part(g, cone.call(0.03 * L, 0.35 * L), acc, Vector3(0, 0.3 * L, -0.25 * L + i * 0.12 * L), Vector3.ONE, Vector3(-0.5, 0, 0))
		"jelly":
			var bell := SphereMesh.new(); bell.radius = 0.5 * L; bell.height = 0.5 * L; bell.is_hemisphere = true; bell.radial_segments = 14; bell.rings = 6
			var bc: Color = sp.color; bc.a = 0.6
			parts.bell = _part(g, bell, _mat(bc, glow, 0.8, true))
			for i in 8:
				var a := TAU * i / 8.0; var t := CylinderMesh.new(); t.top_radius = 0.01; t.bottom_radius = 0.02; t.height = L * 1.6; t.radial_segments = 3
				_part(g, t, acc, Vector3(cos(a) * 0.3 * L, -0.8 * L, sin(a) * 0.3 * L))
		"eel":
			parts.segs = []; parts.trail = []
			var n := 16
			for i in n:
				var r := 0.07 * L * ((0.9 + i * 0.1) if i < 2 else (1.0 - float(i) / n * 0.75))
				var s := _part(g, sph.call(r, 10), body, Vector3(0, 0, i * L / n), Vector3(1, 1, 1.6))
				if i % 3 == 1: _part(s, bx.call(Vector3(r * 0.3, r * 0.3, r * 1.6)), acc, Vector3(0, r * 0.8, 0))
				parts.segs.append(s)
			var head: Node3D = parts.segs[0]
			parts.jaw = _part(head, cone.call(0.06 * L, 0.12 * L, 5), acc, Vector3(0, -0.02 * L, -0.12 * L), Vector3.ONE, Vector3(-PI / 2, 0, 0))
			for s in [-1, 1]: _part(head, sph.call(0.012 * L, 6), _mat(Color.WHITE, glow if glow != Color.BLACK else Color.WHITE, 3.0), Vector3(s * 0.05 * L, 0.03 * L, -0.06 * L))
			for i in 40: parts.trail.append(Vector3(0, 0, i * 0.03 * L))
		"ray":
			_part(g, sph.call(0.5), body, Vector3.ZERO, Vector3(0.35 * L, 0.08 * L, 0.5 * L))
			parts.wings = []
			for s in [-1, 1]:
				var piv := Node3D.new(); piv.position.x = s * 0.12 * L; g.add_child(piv)
				var st := SurfaceTool.new(); st.begin(Mesh.PRIMITIVE_TRIANGLES)
				for v in [Vector3(0, 0, -0.25 * L), Vector3(s * 0.5 * L, 0, 0.05 * L), Vector3(0, 0, 0.25 * L)]: st.set_normal(Vector3.UP); st.add_vertex(v)
				var wm := _mat(sp.color, glow, 1.0); wm.cull_mode = BaseMaterial3D.CULL_DISABLED
				_part(piv, st.commit(), wm); parts.wings.append(piv)
			_part(g, CylinderMesh.new(), acc, Vector3(0, 0, 0.5 * L), Vector3(0.02 * L, 0.3 * L, 0.02 * L), Vector3(PI / 2, 0, 0))
		"crab":
			_part(g, sph.call(0.5, 10), body, Vector3.ZERO, Vector3(0.8 * L, 0.35 * L, 0.6 * L))
			for i in 4:
				var p := PrismMesh.new(); p.size = Vector3(0.2 * L, 0.45 * L, 0.2 * L)
				_part(g, p, acc, Vector3((i - 1.5) * 0.15 * L, 0.25 * L, 0))
			parts.legs = []
			for i in 6:
				var s := -1 if i < 3 else 1
				var leg := CylinderMesh.new(); leg.top_radius = 0.02 * L; leg.bottom_radius = 0.03 * L; leg.height = 0.5 * L; leg.radial_segments = 4
				parts.legs.append(_part(g, leg, body, Vector3(s * 0.4 * L, -0.08 * L, ((i % 3) - 1) * 0.2 * L), Vector3.ONE, Vector3(0, 0, s * 1.0)))
		"whale":
			_part(g, sph.call(0.5, 18), body, Vector3.ZERO, Vector3(0.24 * L, 0.22 * L, L))
			for i in 7: _part(g, bx.call(Vector3(0.16 * L, 0.03 * L, 0.09 * L)), acc, Vector3(0, 0.1 * L + sin(i / 6.0 * PI) * 0.015 * L, -0.3 * L + i * 0.09 * L), Vector3.ONE, Vector3(-0.15, 0, 0))
			var tp := Node3D.new(); tp.position.z = 0.48 * L; g.add_child(tp)
			_part(tp, bx.call(Vector3(0.35 * L, 0.01 * L, 0.1 * L)), body, Vector3(0, 0, 0.05 * L)); parts.tail = tp
			for s in [-1, 1]: _part(g, bx.call(Vector3(0.18 * L, 0.01 * L, 0.06 * L)), body, Vector3(s * 0.15 * L, -0.06 * L, -0.15 * L), Vector3.ONE, Vector3(0, 0, s * 0.3))
	return {"node": g, "parts": parts}

func _obtain(sp: Dictionary) -> Dictionary:
	var p: Array = pool.get(sp.id, [])
	if p.size() > 0:
		var a: Dictionary = p.pop_back(); a.active = true; a.node.visible = true; add_child(a.node); return a
	var b := _make_body(sp); add_child(b.node)
	return {"sp": sp, "node": b.node, "parts": b.parts, "pos": Vector3.ZERO, "vel": Vector3.ZERO, "hp": float(sp.hp), "state": "wander", "home": Vector3.ZERO, "goal": Vector3.ZERO,
		"timer": 0.0, "think": 0.0, "school": null, "active": true, "fixed": false, "phase": randf() * 10.0, "cool": 0.0, "seen": 0.0, "aggro": 0.0, "prey": null,
		"scared": 0.0, "id": _nid(), "call_t": 5.0 + randf() * 20.0, "r": minf(sp.len * 0.3, 4.0)}

func _nid() -> int: next_id += 1; return next_id

func release(a: Dictionary) -> void:
	a.active = false; if a.node.get_parent(): remove_child(a.node)
	agents.erase(a)
	if a.school != null: a.school.members.erase(a); a.school = null
	if not pool.has(a.sp.id): pool[a.sp.id] = []
	if pool[a.sp.id].size() < 40: pool[a.sp.id].append(a)
	else: a.node.queue_free()

func spawn(sp_id: String, at: Vector3, fixed := false, school = null) -> Dictionary:
	var sp := Data.species(sp_id); var a := _obtain(sp)
	a.pos = at; a.vel = Vector3(randf() - 0.5, 0, randf() - 0.5) * sp.speed * 0.3; a.hp = float(sp.hp); a.home = at; a.goal = at
	a.state = "lurk" if sp.temper == "ambush" else "guard" if sp.temper == "territorial" else "patrol" if sp.temper == "hunter" else "school" if sp.has("school") else "wander"
	a.fixed = fixed; a.school = school; a.scared = 0.0; a.aggro = 0.0; a.prey = null; a.cool = 0.0; a.timer = 0.0
	if school != null: school.members.append(a)
	if a.parts.has("trail"):
		for i in a.parts.trail.size(): a.parts.trail[i] = at + Vector3(0, 0, i * 0.03 * sp.len)
	a.node.position = at; agents.append(a); return a

func _water_point(c: Vector3, rmin: float, rmax: float, biome: String):
	for k in 12:
		var ang := rng.randf() * TAU; var d := rmin + rng.randf() * (rmax - rmin)
		var x := c.x + cos(ang) * d; var z := c.z + sin(ang) * d
		if Vector2(x, z).length() > World.WORLD_R + 100.0: continue
		if biome == "caverns":
			var y := c.y + (rng.randf() - 0.5) * 10.0; var p := Vector3(x, y, z)
			if World.cave_margin(p) > 2.0: return p
			continue
		var f := World.floor_at(x, z)
		if World.biome_at(Vector3(x, f + 3.0, z)).id != biome: continue
		return Vector3(x, clampf(minf(c.y + (rng.randf() - 0.5) * 30.0, -3.0), f + 3.0, -3.0), z)
	return null

func _vent_near(p: Vector3):
	var vs := []
	for v in Game.ocean.vents:
		if Vector2(v.x - p.x, v.z - p.z).length() < 160.0: vs.append(v)
	if vs.is_empty(): return null
	var v: Vector4 = vs[rng.randi() % vs.size()]
	return Vector3(v.x + 6, v.y + 6, v.z)

func _manage() -> void:
	var pp: Vector3 = Game.player.vehicle.pos if Game.player.vehicle else Game.player.pos
	var b: String = World.biome_at(pp).id
	for a in agents.duplicate():
		if not a.fixed and a.pos.distance_to(pp) > 300.0: release(a)
	for row in TABLE.get(b, []):
		var id: String = row[0]; var cnt := 0
		for a in agents:
			if a.sp.id == id and a.pos.distance_to(pp) < 240.0 and (a.school == null or a.school.members[0] == a): cnt += 1
		if cnt >= row[1]: continue
		var sp := Data.species(id)
		var at = _vent_near(pp) if id == "cinderray" else _water_point(pp, 30, 70, "caverns") if b == "caverns" else _water_point(pp, 70, 150, b)
		if at == null: continue
		if sp.has("school"):
			var s := {"members": []}
			for i in sp.school: spawn(id, at + Vector3(rng.randf() * 4 - 2, rng.randf() * 2 - 1, rng.randf() * 4 - 2), false, s)
		else: spawn(id, at)
		break
	var rim := Vector2(pp.x, pp.z).length()
	var maw = null
	for a in agents:
		if a.sp.id == "hollowmaw": maw = a
	if maw == null and (rim > 800.0 or (b == "trench" and pp.y < -380.0)) and rng.randf() < 0.5:
		var at = _water_point(pp, 120, 180, b)
		if at == null: at = pp + Vector3(150, -20, 0)
		at.y = minf(at.y, -40.0); spawn("hollowmaw", at); Sfx.call_at("hollowmaw", at)
	if maw != null and rim < 700.0 and b != "trench" and maw.pos.distance_to(pp) > 200.0: release(maw)

func spawn_fixed() -> void:
	for h in [Vector3(60, -60, 80), Vector3(380, -50, -60), Vector3(120, -80, -300)]: spawn("vaultback", h, true)
	var s: Vector3 = Game.ents.SITE.array
	spawn("gloomwhisper", Vector3(s.x + 20, World.floor_at(s.x, s.z) + 15, s.z), true)

# ---------- behaviour ----------
func _target():
	var P = Game.player
	if P.dead or P.interior != null: return null
	if P.vehicle: return {"pos": P.vehicle.pos, "veh": P.vehicle}
	return {"pos": P.pos, "veh": null}

func _can_see(a: Dictionary, p: Vector3, rng_: float) -> bool:
	var d: float = a.pos.distance_to(p)
	if d > rng_: return false
	var hit := World.raycast(a.pos, (p - a.pos).normalized(), d, 1.5)
	return hit < 0.0 or hit > d - 2.0

func _hit_target(t: Dictionary, a: Dictionary, dmg: float) -> void:
	if t.veh: t.veh.damage(dmg * 0.8, a.pos)
	else: Game.player.damage(dmg, a.sp.name)
	Sfx.call_at("bite", a.pos)

func _think(a: Dictionary, dt: float) -> void:
	var sp: Dictionary = a.sp; var t = _target(); var dP: float = a.pos.distance_to(t.pos) if t else 1e9
	var sight: float = sp.get("sight", 0.0) * (1.3 if Game.flags.get("flash_on", false) and dP < 30.0 else 1.0)
	a.timer -= dt; a.cool -= dt; a.scared -= dt
	if a.scared > 0.0 and sp.temper != "passive": a.state = "flee"
	var biome_home: String = World.biome_at(a.home).id
	match a.state:
		"school", "wander":
			if sp.temper == "skittish" and t and dP < (14.0 if t.veh else 6.0): a.state = "flee"; a.timer = 2.5
			elif sp.temper == "defensive" and t and dP < sp.get("territory", 8.0):
				a.aggro += dt * 2.0
				if a.aggro > 3.0: a.state = "hunt"; a.timer = 8.0
			else: a.aggro = maxf(0.0, a.aggro - dt)
			if a.timer <= 0.0 and a.state in ["school", "wander"]:
				a.timer = 4.0 + randf() * 6.0
				var g = _water_point(a.home, 5, 160 if sp.size == "large" else 40, biome_home)
				if g != null: a.goal = g
				if sp.id in ["vaultback", "reedkit", "spinebar"] and randf() < 0.35: a.state = "feed"; a.timer = 6.0
		"feed":
			if a.prey == null: a.goal = Vector3(a.pos.x, World.floor_at(a.pos.x, a.pos.z) + a.r + 1.5, a.pos.z)
			if a.timer <= 0.0: a.state = "school" if sp.has("school") else ("patrol" if sp.temper == "hunter" else "wander"); a.prey = null
			if sp.temper == "skittish" and t and dP < 6.0: a.state = "flee"; a.timer = 2.0
		"lurk":
			a.goal = a.home
			if t and _can_see(a, t.pos, sight) and t.pos.distance_to(a.home) < sp.get("territory", 30.0):
				a.state = "strike"; a.timer = 3.0; Sfx.call_at(sp.id, a.pos)
		"patrol":
			if a.timer <= 0.0:
				a.timer = 6.0; var g = _water_point(a.home, 20, sp.get("territory", 60.0), biome_home)
				if g != null: a.goal = g
			if t and a.cool <= 0.0 and _can_see(a, t.pos, sight): a.state = "hunt"; a.timer = 12.0; a.seen = 0.0; Sfx.call_at(sp.id, a.pos)
			elif a.prey == null and randf() < 0.05:
				for o in agents:
					if o.sp.size == "small" and o.sp.temper != "passive" and o.pos.distance_to(a.pos) < 30.0: a.prey = o; a.state = "feed"; a.timer = 8.0; break
		"guard":
			if a.timer <= 0.0:
				a.timer = 5.0; a.goal = a.home + Vector3(randf() - .5, (randf() - .5) * 0.4, randf() - .5) * sp.get("territory", 10.0)
				if sp.shape == "crab" and World.cave_margin(a.goal) < 0.0: a.goal.y = World.floor_at(a.goal.x, a.goal.z) + a.r
			if t and t.pos.distance_to(a.home) < sp.get("territory", 10.0) and _can_see(a, t.pos, sight): a.state = "hunt"; a.timer = 10.0; Sfx.call_at(sp.id, a.pos)
		"hunt":
			if t == null: a.state = "return"
			else:
				var vis := _can_see(a, t.pos, sight * 1.6); a.seen = 0.0 if vis else a.seen + dt
				a.goal = t.pos
				var left_terr: bool = sp.has("territory") and t.pos.distance_to(a.home) > sp.territory * 1.8
				if a.seen > 5.0 or left_terr or a.timer <= 0.0 or a.hp < sp.hp * 0.3:
					a.state = "flee" if a.hp < sp.hp * 0.3 else "return"; a.timer = 6.0; a.cool = 10.0
				elif dP < a.r + 2.2 and a.cool <= 0.0:
					a.cool = 3.0 if sp.temper == "hunter" else 2.2; _hit_target(t, a, sp.get("damage", 5))
					a.state = "retreat"; a.timer = 4.0 if sp.temper == "defensive" else 2.2
					if sp.temper == "defensive": a.cool = 12.0
		"strike":
			if t == null: a.state = "return"
			else:
				a.goal = t.pos
				if dP < a.r + 2.0: a.cool = 4.0; _hit_target(t, a, sp.get("damage", 10)); a.state = "return"; a.timer = 6.0
				elif a.timer <= 0.0 or a.pos.distance_to(a.home) > sp.get("territory", 30.0): a.state = "return"; a.timer = 6.0
		"retreat":
			if t: a.goal = a.pos + (a.pos - t.pos).normalized() * 30.0
			if a.timer <= 0.0: a.state = "wander" if sp.temper == "defensive" else "hunt"; a.timer = 8.0
		"flee":
			var from: Vector3 = t.pos if t else a.pos
			a.goal = a.pos + (a.pos - from).normalized() * 25.0; a.goal.y = minf(a.goal.y, -2.0)
			if a.timer <= 0.0 and a.scared <= 0.0: a.state = "school" if sp.has("school") else "return" if sp.temper == "ambush" else "wander"; a.timer = 0.0
		"return":
			a.goal = a.home
			if a.pos.distance_to(a.home) < 6.0 or a.timer <= -10.0:
				a.state = "lurk" if sp.temper == "ambush" else "guard" if sp.temper == "territorial" else "patrol" if sp.temper == "hunter" else "wander"; a.timer = 0.0
	if a.state == "feed" and a.prey != null:
		if not a.prey.active: a.prey = null
		else:
			a.goal = a.prey.pos
			if a.pos.distance_to(a.prey.pos) < a.r + 1.0:
				Game.ocean.emit_bubbles(a.prey.pos, 10); release(a.prey); a.prey = null; a.state = "patrol"

func _move(a: Dictionary, dt: float) -> void:
	var sp: Dictionary = a.sp; var spd: float = sp.speed * SPEED.get(a.state, 0.5)
	var desired: Vector3 = a.goal - a.pos; var dist := desired.length()
	desired = desired * (minf(spd, dist * 0.8) / dist) if dist > 0.01 else Vector3.ZERO
	if a.school != null and a.state in ["school", "flee"] and a.school.members.size() > 0:
		var lead: Dictionary = a.school.members[0]
		if lead != a:
			desired += (lead.pos - a.pos) * 0.6
			for o in a.school.members:
				if o == a: continue
				var d: Vector3 = a.pos - o.pos; var L := d.length()
				if L < 1.2 and L > 0.0: desired += d * ((1.2 - L) * 3.0 / L)
			desired += lead.vel * 0.4
			if desired.length() > sp.speed: desired = desired.normalized() * sp.speed
	var turn := 0.8 if sp.size == "large" else 2.5 if sp.size == "medium" else 5.0
	a.vel = a.vel.lerp(desired, 1.0 - exp(-turn * dt))
	a.pos += a.vel * dt
	if a.pos.y > -1.5: a.pos.y = -1.5; a.vel.y = minf(0.0, a.vel.y)
	if sp.size != "large" or a.pos.y < World.floor_at(a.pos.x, a.pos.z) + a.r:
		var r := World.collide(a.pos, a.r, a.vel); a.pos = r[0]; a.vel = r[1]

func _animate(a: Dictionary, dt: float, near: bool) -> void:
	var sp: Dictionary = a.sp
	a.phase += dt * (2.0 + a.vel.length() * (0.3 if sp.size == "large" else 1.2))
	a.node.position = a.pos
	if a.vel.length_squared() > 0.01 and sp.shape != "eel":
		var f: Vector3 = a.vel.normalized()
		if absf(f.y) < 0.99: a.node.basis = Basis.looking_at(f, Vector3.UP)
	if not near: return
	var P: Dictionary = a.parts
	if P.has("tail"): P.tail.rotation.y = sin(a.phase * (1.0 if sp.size == "large" else 3.0)) * 0.5
	if P.has("wings"):
		var fl := sin(a.phase * 1.2) * 0.35; P.wings[0].rotation.z = fl; P.wings[1].rotation.z = -fl
	if P.has("bell"):
		var s := 1.0 + sin(a.phase * 2.0) * 0.15; P.bell.scale = Vector3(s, 2.0 - s, s)
	if P.has("legs"):
		for i in P.legs.size(): P.legs[i].rotation.x = sin(a.phase * 4.0 + i) * 0.5
	if P.has("jaw"): P.jaw.rotation.x = -PI / 2 + (absf(sin(a.phase * 2.0)) * 0.5 if a.state in ["hunt", "strike"] else 0.0)
	if P.has("segs"):
		var tr: Array = P.trail
		if tr[0].distance_to(a.pos) > 0.03 * sp.len: tr.pop_back(); tr.push_front(a.pos)
		a.node.basis = Basis()
		var segs: Array = P.segs; var spacing: float = sp.len / segs.size(); var idx := 0; var prev: Vector3 = a.pos
		var pts := [a.pos]
		for i in range(1, segs.size()):
			var acc := 0.0
			while idx < tr.size() - 1:
				var d: float = prev.distance_to(tr[idx + 1])
				if acc + d >= spacing: break
				acc += d; idx += 1; prev = tr[idx]
			prev = tr[mini(idx + 1, tr.size() - 1)]; pts.append(prev)
		for i in segs.size():
			var s: Node3D = segs[i]
			s.position = pts[i] - a.pos + Vector3(sin(a.phase * 2.0 - i * 0.6) * 0.02 * sp.len * (float(i) / segs.size()), 0, 0)
			var look: Vector3 = (a.vel if i == 0 else pts[i - 1] - pts[i])
			if look.length_squared() > 1e-4 and absf(look.normalized().y) < 0.99: s.basis = Basis.looking_at(look.normalized(), Vector3.UP).scaled(Vector3(1, 1, 1.6))
	if sp.has("glow") and randf() < dt * 0.3: Game.ocean.emit_bubbles(a.pos, 1)

func update(dt: float) -> void:
	spawn_t -= dt
	if spawn_t <= 0.0: spawn_t = 1.5; _manage()
	var cp: Vector3 = Game.player.pos
	for a in agents.duplicate():
		if not a.active: continue
		var d: float = a.pos.distance_to(cp)
		var every := 0.0 if d < 60.0 else 0.1 if d < 130.0 else 0.3
		a.think -= dt
		if a.think <= 0.0: _think(a, maxf(dt, every)); a.think = every
		_move(a, dt); _animate(a, dt, d < 120.0)
		a.node.visible = d < 260.0
		a.call_t -= dt
		if a.call_t < 0.0:
			a.call_t = 15.0 + randf() * 30.0
			if d < 200.0: Sfx.call_at(a.sp.id, a.pos)
		if a.sp.id == "chimejelly" and Game.player.vehicle == null and Game.player.interior == null and a.pos.distance_to(Game.player.pos) < 1.4 and a.cool <= 0.0:
			a.cool = 2.0; Game.player.damage(a.sp.damage, "Chime Jelly")

# ---------- player interactions ----------
func hit_agent(o: Vector3, d: Vector3, reach: float, dmg: float):
	var best = null; var bd := reach + 5.0
	for a in agents:
		var t: float = (a.pos - o).dot(d)
		if t < 0.0 or t > reach + a.r: continue
		if (o + d * t).distance_to(a.pos) < a.r + 0.6 and t < bd: bd = t; best = a
	if best == null: return null
	best.hp -= dmg; Game.ocean.emit_bubbles(best.pos, 8)
	if best.hp <= 0.0: kill(best); return best
	var sp: Dictionary = best.sp
	if sp.temper in ["passive", "skittish"]: best.state = "flee"; best.timer = 4.0
	elif sp.temper != "hunter" or best.hp < sp.hp * 0.3: best.state = "hunt" if sp.size == "large" else "flee"; best.timer = 6.0; best.cool = 0.0
	else: best.state = "hunt"; best.timer = 10.0
	if best.school != null:
		for m in best.school.members: m.state = "flee"; m.timer = 3.0
	return best

func kill(a: Dictionary) -> void:
	Game.ocean.emit_bubbles(a.pos, 20)
	if a.sp.has("food") and a.sp.size == "small": Game.give(a.sp.food)
	release(a)

func pick_agent(o: Vector3, d: Vector3, reach: float):
	var best = null; var bd := reach
	for a in agents:
		if not a.node.visible: continue
		var t: float = (a.pos - o).dot(d)
		if t < 0.0 or t > bd + a.r: continue
		if (o + d * t).distance_to(a.pos) < a.r + 0.5: bd = t; best = a
	return best

func catch_agent(a: Dictionary) -> bool:
	if not a.sp.has("food") or a.sp.size != "small": return false
	if Game.give(a.sp.food): release(a); return true
	return false

func scare(at: Vector3, r: float) -> int:
	var n := 0
	for a in agents:
		if a.pos.distance_to(at) < r * (1.5 if a.sp.size == "large" else 1.0): a.scared = 8.0; a.state = "flee"; a.timer = 8.0; n += 1
	return n
