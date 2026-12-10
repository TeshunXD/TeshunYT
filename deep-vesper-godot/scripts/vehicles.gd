class_name Vehicles
extends Node3D
## Vehicles: Skipper (compact sub), Ardent (deep sub), Wayfarer (large vessel with a walkable deck,
## cargo hold, fabricator and a docking clamp for a small sub) and the floating Cradle that builds them.
## Every vehicle has battery, hull health, crush depth, lights, three module slots, docking and repair.

const SPEC := {
	"skipper": {"name": "Skipper", "speed": 15.0, "turn": 2.2, "r": 1.4, "hp": 250.0, "battery": 100.0, "drain": 0.22, "crush": 200.0, "seat": Vector3(0, 0.35, -0.6)},
	"ardent": {"name": "Ardent", "speed": 11.0, "turn": 1.6, "r": 1.9, "hp": 500.0, "battery": 160.0, "drain": 0.3, "crush": 600.0, "seat": Vector3(0, 0.6, -1.0)},
	"wayfarer": {"name": "Wayfarer", "speed": 7.5, "turn": 0.45, "r": 5.0, "hp": 1400.0, "battery": 400.0, "drain": 0.5, "crush": 300.0, "seat": Vector3(0, -0.1, -8.4)},
}

var list: Array = []
var cradles: Array = []
var next_id := 1

class Vehicle:
	extends RefCounted
	var V
	var id := ""
	var kind := ""
	var spec: Dictionary
	var node: Node3D
	var pos := Vector3.ZERO
	var vel := Vector3.ZERO
	var yaw := 0.0
	var pitch := 0.0
	var roll := 0.0
	var hp := 100.0
	var battery := 100.0
	var mods: Array = [null, null, null]
	var lights := true
	var light: SpotLight3D
	var docked := ""          # "", "base", or a wayfarer id
	var dock_cool := 0.0
	var throttle := 0.0
	var warn_t := 0.0
	var flooded := false
	var interior: Interior    # wayfarer deck
	var cargo: ItemContainer  # wayfarer hold
	var piloted := false
	var ents: Array = []

	func max_hp() -> float: return spec.hp
	func max_battery() -> float: return spec.battery
	func has_mod(m: String) -> bool: return mods.has(m)
	func crush() -> float:
		var c: float = spec.crush
		if has_mod("mod_depth2"): c += 350.0
		elif has_mod("mod_depth1"): c += 150.0
		return c
	func forward() -> Vector3: return Vector3(-sin(yaw) * cos(pitch), sin(pitch), -cos(yaw) * cos(pitch))
	func basis() -> Basis: return Basis.from_euler(Vector3(pitch, yaw, roll))

	func seat() -> Vector3: return node.global_transform * spec.seat
	func cam_basis(look_yaw: float, look_pitch: float) -> Basis:
		return Basis.from_euler(Vector3(look_pitch, look_yaw, roll * 0.5))

	func enter(silent := false) -> void:
		var P = Game.player
		if kind == "wayfarer":
			P.interior = null
		elif P.interior != null:
			P.interior = null
		P.vehicle = self; piloted = true; P.vel = Vector3.ZERO
		P.yaw = yaw; P.pitch = pitch
		if not silent: Sfx.play("engine_start"); Game.say("Piloting %s — E to exit, F lights, U upgrades" % spec.name, "info")

	func exit_vehicle(dead := false) -> void:
		var P = Game.player
		P.vehicle = null; piloted = false; throttle = 0.0
		if dead: return
		if kind == "wayfarer":
			P.enter_interior(interior, Vector3(0, 0.4, -7.6)); return
		if docked == "base":
			P.enter_interior(Game.base.interior, pos + Vector3(0, 1.6, 2.2)); return
		if docked != "":
			var w = V.by_id(docked)
			if w: P.enter_interior(w.interior, Vector3(0, 0.4, 3.5)); return
		var out := pos + basis() * Vector3(spec.r + 1.4, 0.5, 0)
		var r := World.collide(out, 0.5, Vector3.ZERO); P.pos = r[0]
		Sfx.play("hatch")

	func damage(n: float, _from := Vector3.ZERO) -> void:
		if has_mod("mod_armor"): n *= 0.65
		hp -= n; Sfx.call_at("creak", pos)
		if piloted: Game.ui.flash(); Game.say("%s hull %d%%" % [spec.name, int(100.0 * maxf(hp, 0.0) / max_hp())], "warn")
		if hp <= 0.0: V.destroy(self)

	func drive(dt: float, a: Dictionary) -> void:
		if docked != "" and (a.mz < -0.1 or a.up < -0.1 or (kind != "wayfarer" and docked == "base" and a.mz > 0.1)):
			undock()
		if docked != "": return
		var P = Game.player
		var powered := battery > 0.0 and not flooded
		var tr: float = spec.turn
		var dy := wrapf(P.yaw - yaw, -PI, PI)
		yaw += clampf(dy, -tr * dt, tr * dt)
		if kind != "wayfarer": pitch = lerpf(pitch, clampf(P.pitch, -1.2, 1.2), 1.0 - exp(-tr * dt))
		roll = lerpf(roll, clampf(-dy * 0.6 - a.mx * 0.15, -0.4, 0.4), 1.0 - exp(-3.0 * dt))
		var b := basis()
		var want := Vector3.ZERO
		if powered:
			want = (-b.z) * a.mz + b.x * a.mx * 0.6 + Vector3.UP * a.up * 0.7
			if want.length() > 1.0: want = want.normalized()
			want *= spec.speed * (1.3 if a.sprint else 1.0)
		throttle = want.length() / spec.speed
		battery = maxf(0.0, battery - dt * (throttle * spec.drain * (0.7 if has_mod("mod_eff") else 1.0) + (0.02 if lights else 0.0)))
		vel = vel.lerp(want, 1.0 - exp(-(1.2 if kind == "wayfarer" else 2.0) * dt))
		physics(dt)

	func physics(dt: float) -> void:
		var before := vel
		pos += vel * dt
		var top := -2.2 if kind == "wayfarer" else -0.8
		if pos.y > top: pos.y = top; vel.y = minf(0.0, vel.y)
		var r := World.collide(pos, spec.r, vel); pos = r[0]; vel = r[1]
		if r[2] and (before - vel).length() > 7.0: damage((before - vel).length() * 2.0)
		var rr := Vector2(pos.x, pos.z).length()
		if rr > 1110.0: pos.x *= 1110.0 / rr; pos.z *= 1110.0 / rr

	func undock() -> void:
		if docked == "": return
		var w = V.by_id(docked) if docked != "base" else null
		docked = ""; dock_cool = 3.0; Sfx.play("dock")
		vel = Vector3(0, -3.0, 0) if w == null else Vector3(0, -4.0, 0)

	func update(dt: float) -> void:
		dock_cool -= dt
		if not piloted and docked == "":
			vel = vel.lerp(Vector3.ZERO, 1.0 - exp(-0.8 * dt))
			if kind != "wayfarer" and pos.y < -1.0: vel.y += 0.15 * dt
			physics(dt)
			roll = lerpf(roll, 0.0, dt); if kind != "wayfarer": pitch = lerpf(pitch, 0.0, dt * 0.5)
		if docked == "" and dock_cool <= 0.0 and kind != "wayfarer": _try_dock()
		if docked == "base":
			battery = minf(max_battery(), battery + Game.base.draw_near(pos, dt * 2.5))
			hp = minf(max_hp(), hp + dt * 0.5)
		elif docked != "":
			var w = V.by_id(docked)
			if w == null: docked = ""
			else:
				var t: Transform3D = w.node.global_transform
				pos = t * Vector3(0, -4.2, 4.0); yaw = w.yaw; pitch = 0.0; roll = 0.0; vel = Vector3.ZERO
				var k := minf(dt * 2.0, w.battery * 0.5); w.battery -= k; battery = minf(max_battery(), battery + k)
		flooded = hp < max_hp() * 0.15
		var d := -pos.y
		if d > crush():
			warn_t -= dt
			hp -= dt * (4.0 + (d - crush()) / 10.0)
			if warn_t <= 0.0:
				warn_t = 2.5; Sfx.call_at("creak", pos)
				if piloted: Game.say("%s: CRUSH DEPTH EXCEEDED (%d m)" % [spec.name, int(crush())], "warn"); Sfx.play("alarm")
			if hp <= 0.0: V.destroy(self); return
		node.position = pos; node.basis = basis()
		light.visible = lights and battery > 0.0

	func _try_dock() -> void:
		var c: Vector3i = Game.base.cell_of(pos + Vector3(0, 0.5, 0))
		var cell = Game.base.cells.get(c)
		if cell == null: cell = Game.base.cells.get(c + Vector3i(0, 1, 0)); c = c + Vector3i(0, 1, 0)
		if cell != null and cell.id == "moonpool":
			var w: Vector3 = Game.base.world_of(c); var l := pos - w
			if absf(l.x) < 2.5 and absf(l.z) < 2.5 and l.y > -3.0 and l.y < 1.0:
				docked = "base"; pos = w + Vector3(0, -1.0, 0); vel = Vector3.ZERO; pitch = 0.0; roll = 0.0; Sfx.play("dock")
				if piloted: Game.say("Docked — recharging from habitat power. Back off to undock.", "info")
				return
		if kind == "skipper":
			for o in V.list:
				if o.kind == "wayfarer" and not V.is_occupied_dock(o.id):
					var dp: Vector3 = o.node.global_transform * Vector3(0, -4.2, 4.0)
					if pos.distance_to(dp) < 4.0:
						docked = o.id; Sfx.play("dock")
						if piloted: Game.say("Docked to Wayfarer", "info")
						return

	func hud() -> String:
		return "%s   Hull %d%%   Battery %d%%   Depth %d / %d m%s%s" % [spec.name, int(100 * hp / max_hp()), int(100 * battery / max_battery()), int(maxf(0, -pos.y)), int(crush()),
			"   DOCKED" if docked != "" else "", "   FLOODED" if flooded else ""]

func by_id(id: String):
	for v in list:
		if v.id == id: return v
	return null

func is_occupied_dock(wid: String) -> bool:
	for v in list:
		if v.docked == wid: return true
	return false

func interior_by_id(id: String):
	for v in list:
		if v.interior and v.interior.id == id: return v.interior
	return null

# ---------- construction ----------
func _m(c: Color, emit := Color.BLACK, ek := 1.0, alpha := 1.0, two_sided := true) -> StandardMaterial3D:
	var s := StandardMaterial3D.new(); s.albedo_color = Color(c, alpha); s.roughness = 0.4; s.metallic = 0.4; s.cull_mode = BaseMaterial3D.CULL_DISABLED if two_sided else BaseMaterial3D.CULL_BACK
	if emit != Color.BLACK: s.emission_enabled = true; s.emission = emit; s.emission_energy_multiplier = ek
	if alpha < 1.0: s.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA; s.metallic = 0.9; s.roughness = 0.05
	return s

func _mesh(p: Node3D, mesh: Mesh, mat: Material, at := Vector3.ZERO, sc := Vector3.ONE, rot := Vector3.ZERO) -> MeshInstance3D:
	var n := MeshInstance3D.new(); n.mesh = mesh; n.material_override = mat; n.position = at; n.scale = sc; n.rotation = rot; p.add_child(n); return n

func _sph(r: float) -> SphereMesh: var s := SphereMesh.new(); s.radius = r; s.height = 2 * r; s.radial_segments = 18; s.rings = 9; return s
func _bx(s: Vector3) -> BoxMesh: var b := BoxMesh.new(); b.size = s; return b
func _cy(r: float, h: float, r2 := -1.0) -> CylinderMesh: var c := CylinderMesh.new(); c.top_radius = r; c.bottom_radius = r if r2 < 0 else r2; c.height = h; c.radial_segments = 14; return c

func _body(kind: String) -> Node3D:
	var g := Node3D.new()
	match kind:
		"skipper":
			var hull := _m(Color("f0f2f4"), Color.BLACK, 1.0, 1.0, false); var acc := _m(Color("ffb020"), Color("ff9000"), 0.4, 1.0, false)
			_mesh(g, _sph(1.0), hull, Vector3(0, 0, 0.3), Vector3(1.1, 0.9, 1.7))
			_mesh(g, _sph(0.95), _m(Color("80d0ff"), Color.BLACK, 1.0, 0.25), Vector3(0, 0.25, -0.9), Vector3(1.0, 0.85, 0.9))
			for s in [-1, 1]:
				_mesh(g, _cy(0.3, 1.6, 0.35), acc, Vector3(s * 1.25, -0.2, 1.0), Vector3.ONE, Vector3(PI / 2, 0, 0))
				_mesh(g, _bx(Vector3(0.6, 0.08, 0.7)), hull, Vector3(s * 0.9, -0.2, 0.9))
			_mesh(g, _bx(Vector3(0.1, 0.6, 0.8)), acc, Vector3(0, 0.8, 1.4))
		"ardent":
			var hull := _m(Color("3a4a6a"), Color.BLACK, 1.0, 1.0, false); var acc := _m(Color("40c0ff"), Color("20a0ff"), 0.8, 1.0, false)
			_mesh(g, _bx(Vector3(2.6, 1.8, 4.2)), hull, Vector3(0, 0, 0.4))
			_mesh(g, _sph(1.2), _m(Color("90e0ff"), Color.BLACK, 1.0, 0.3), Vector3(0, 0.5, -1.7), Vector3(1.0, 0.8, 0.8))
			for s in [-1, 1]:
				_mesh(g, _cy(0.45, 2.4), hull, Vector3(s * 1.7, -0.5, 0.6), Vector3.ONE, Vector3(PI / 2, 0, 0))
				_mesh(g, _cy(0.35, 0.1), acc, Vector3(s * 1.7, -0.5, 1.85), Vector3.ONE, Vector3(PI / 2, 0, 0))
				_mesh(g, _bx(Vector3(0.25, 0.25, 1.6)), _m(Color("606a80")), Vector3(s * 1.0, -1.0, -1.6), Vector3.ONE, Vector3(0.4, 0, 0))
			_mesh(g, _bx(Vector3(2.7, 0.12, 0.3)), acc, Vector3(0, 0.95, 0.4))
		"wayfarer":
			var hull := _m(Color("d8d4c8")); var dark := _m(Color("40464e")); var acc := _m(Color("ff7030"), Color("ff5010"), 0.5)
			_mesh(g, _bx(Vector3(7, 0.3, 23)), dark, Vector3(0, -1.95, 1.5))
			_mesh(g, _bx(Vector3(7, 0.3, 23)), hull, Vector3(0, 2.95, 1.5))
			for s in [-1, 1]: _mesh(g, _bx(Vector3(0.3, 4.6, 23)), hull, Vector3(s * 3.5, 0.5, 1.5))
			_mesh(g, _bx(Vector3(7, 4.6, 0.3)), hull, Vector3(0, 0.5, 13))
			_mesh(g, _bx(Vector3(7, 4.6, 0.3)), hull, Vector3(0, 0.5, 7.6))
			_mesh(g, _bx(Vector3(7, 4.6, 0.2)), _m(Color("90e0ff"), Color.BLACK, 1.0, 0.18), Vector3(0, 0.5, -10))
			var bow := PrismMesh.new(); bow.size = Vector3(7, 2.4, 3)
			_mesh(g, bow, hull, Vector3(0, -2.4, -9.5), Vector3.ONE, Vector3(PI / 2, 0, 0))
			_mesh(g, _bx(Vector3(7.2, 0.3, 23.2)), acc, Vector3(0, 2.0, 1.5))
			for s in [-1, 1]:
				_mesh(g, _cy(1.0, 5.0), dark, Vector3(s * 4.2, -0.6, 10), Vector3.ONE, Vector3(PI / 2, 0, 0))
				_mesh(g, _cy(0.8, 0.1), acc, Vector3(s * 4.2, -0.6, 12.55), Vector3.ONE, Vector3(PI / 2, 0, 0))
			_mesh(g, _bx(Vector3(3.6, 0.4, 5)), dark, Vector3(0, -2.0, 4.0))
			# interior fittings (local deck space)
			_mesh(g, _bx(Vector3(2.0, 1.1, 0.8)), dark, Vector3(0, -1.1, -9.0))
			_mesh(g, _bx(Vector3(0.9, 0.3, 0.05)), _m(Color("103040"), Color("30c0ff"), 0.8), Vector3(0, -0.5, -9.42), Vector3.ONE, Vector3(-0.5, 0, 0))
			_mesh(g, _bx(Vector3(1.4, 1.1, 0.7)), _m(Color("c8ccd2")), Vector3(-2.3, -1.15, -3.0), Vector3.ONE, Vector3(0, PI / 2, 0))
			_mesh(g, _bx(Vector3(1.0, 0.6, 0.05)), _m(Color("103040"), Color("30c0ff"), 1.5), Vector3(-1.9, -0.3, -3.0), Vector3.ONE, Vector3(0, PI / 2, 0))
			for i in 3: _mesh(g, _bx(Vector3(1.0, 1.0, 1.0)), _m(Color("8a6a30")), Vector3(2.2, -1.2 + (i % 2) * 1.0, 1.0 + i * 1.1))
			_mesh(g, _bx(Vector3(1.6, 0.1, 1.6)), acc, Vector3(0, -1.65, 3.5))
			var lamp := OmniLight3D.new(); lamp.light_color = Color("ffe8c0"); lamp.light_energy = 1.4; lamp.omni_range = 14; lamp.position = Vector3(0, 1.0, -2); g.add_child(lamp)
	return g

func make(kind: String, at: Vector3, yaw := 0.0, id := "") -> Vehicle:
	var v := Vehicle.new(); v.V = self; v.kind = kind; v.spec = SPEC[kind]
	if id == "": next_id += 1; id = "%s_%d" % [kind, next_id]
	v.id = id; v.pos = at; v.yaw = yaw; v.hp = v.spec.hp; v.battery = v.spec.battery
	v.node = _body(kind); add_child(v.node); v.node.position = at
	v.light = SpotLight3D.new(); v.light.spot_range = 60.0; v.light.spot_angle = 32.0; v.light.light_energy = 6.0; v.light.light_color = Color("e8f4ff")
	v.light.position = Vector3(0, 0.2, -2.0 if kind == "skipper" else -3.0 if kind == "ardent" else -10.5); v.node.add_child(v.light)
	if kind == "wayfarer":
		v.interior = Interior.new("wf_" + id, "Wayfarer deck", v.node)
		v.interior.boxes = [AABB(Vector3(-2.7, -1.7, -9.6), Vector3(5.4, 3.6, 17.0))]
		v.interior.pools = [AABB(Vector3(-0.8, -1.75, 2.7), Vector3(1.6, 0.4, 1.6))]
		var vv := v
		v.interior.air = func(): return vv.battery > 0.0 and not vv.flooded
		v.interior.exit_to = func(_l): return vv.node.global_transform * Vector3(0, -4.5, 3.5)
		v.cargo = ItemContainer.new(24, "Wayfarer Cargo")
	list.append(v); _ents_for(v)
	return v

func _ents_for(v: Vehicle) -> void:
	var mk := func(id: String, lp: Vector3, r: float, label: Callable, act: Callable, inside := ""):
		var e := {"id": v.id + "_" + id, "kind": "vehicle", "pos": v.node.global_transform * lp, "r": r, "inside": inside, "veh": v.id}
		e.moving = func(): return v.node.global_transform * lp
		e.label = label; e.act = act; v.ents.append(Game.ents.reg(e))
	if v.kind == "wayfarer":
		var iid: String = v.interior.id
		mk.call("board", Vector3(0, 3.2, 8), 3.0, func(): return "Board Wayfarer", func(): Game.player.enter_interior(v.interior, Vector3(0, -1.7, 6.0)))
		mk.call("board2", Vector3(0, -3.5, 3.5), 2.0, func(): return "Board Wayfarer (moon hatch)", func(): Game.player.enter_interior(v.interior, Vector3(0, -1.7, 1.8)))
		mk.call("helm", Vector3(0, -0.8, -9.0), 1.2, func(): return "Take the helm", func(): v.enter(), iid)
		mk.call("fab", Vector3(-2.0, -0.6, -3.0), 1.0, func(): return "Use Fabricator" if v.battery > 5.0 else "Fabricator — no power", func():
			if v.battery > 5.0: Game.ui.open_craft("wayfarer", v.id)
			else: Game.say("Wayfarer battery empty", "warn"), iid)
		mk.call("cargo", Vector3(2.2, -0.8, 2.0), 1.4, func(): return "Open cargo hold", func(): Game.ui.open_container(v.cargo, "Wayfarer Cargo"), iid)
		mk.call("exit", Vector3(0, 1.4, 6.5), 1.2, func(): return "Exit to the water", func(): Game.player.exit_interior(v.node.global_transform * Vector3(0, 3.6, 8.0)), iid)
		mk.call("ups", Vector3(1.0, -0.6, -9.0), 0.8, func(): return "Upgrade console", func(): Game.ui.open_upgrades(v), iid)
		mk.call("cell", Vector3(-1.0, -0.6, -9.0), 0.8, func(): return "Replace power cell (%d%%)" % int(100 * v.battery / v.max_battery()), func(): swap_cell(v), iid)
	else:
		mk.call("enter", Vector3(0, 0.6, 0), v.spec.r + 0.6, func():
			return "Enter %s  (%d%% hull, %d%% battery)" % [v.spec.name, int(100 * v.hp / v.max_hp()), int(100 * v.battery / v.max_battery())], func(): v.enter())

func swap_cell(v: Vehicle) -> void:
	if Game.inv.count("powercell") == 0: Game.say("Needs a Power Cell", "warn"); Sfx.play("deny"); return
	Game.inv.remove("powercell", 1); v.battery = v.max_battery(); Sfx.play("craft"); Game.say("%s battery replaced" % v.spec.name, "info")

func destroy(v: Vehicle) -> void:
	if not list.has(v): return
	Game.ocean.emit_bubbles(v.pos, 60, 3.0); Sfx.call_at("creak", v.pos, 2.0)
	Game.say("%s destroyed!" % v.spec.name, "warn")
	if v.piloted:
		var P = Game.player; v.exit_vehicle(true)
		if v.kind == "wayfarer": P.interior = null
		P.pos = v.pos + Vector3(0, 2, 0)
	if Game.player.interior == v.interior and v.interior != null: Game.player.exit_interior(v.pos + Vector3(0, 3, 0))
	for o in list:
		if o.docked == v.id: o.docked = ""
	for e in v.ents: Game.ents.remove_ent(e)
	if v.cargo:
		for s in v.cargo.slots:
			if s != null: Game.inv.add(s.id, s.n)
	v.node.queue_free(); list.erase(v)

## Called when a vehicle recipe finishes at a Cradle.
func build_vehicle(kind: String, cradle_i: int) -> void:
	var c: Dictionary = cradles[cradle_i]
	if kind == "driftjet_v": Game.give("driftjet"); return
	var at: Vector3 = c.pos + Vector3(0, -6.0 if kind != "wayfarer" else -9.0, 0)
	make(kind, at, c.node.rotation.y)
	Game.add_db("eq_" + kind); Sfx.play("chord"); Game.say("%s assembled beneath the Cradle" % SPEC[kind].name, "story")

func deploy_cradle(p: Vector3, yaw: float) -> int:
	var g := Node3D.new(); g.position = Vector3(p.x, 0.15, p.z); g.rotation.y = yaw
	var deck := _m(Color("ffcf3a")); var dark := _m(Color("40464e"))
	for s in [-1, 1]: _mesh(g, _cy(0.6, 9.0), deck, Vector3(s * 3.0, 0, 0), Vector3.ONE, Vector3(PI / 2, 0, 0))
	_mesh(g, _bx(Vector3(6.6, 0.25, 2.0)), dark, Vector3(0, 0.5, -3.5))
	_mesh(g, _bx(Vector3(6.6, 0.25, 2.0)), dark, Vector3(0, 0.5, 3.5))
	_mesh(g, _bx(Vector3(1.0, 1.2, 0.6)), _m(Color("303840"), Color("40c0ff"), 1.0), Vector3(2.6, 1.2, -3.5))
	for i in 4: _mesh(g, _bx(Vector3(0.15, 6, 0.15)), dark, Vector3((i % 2) * 6.0 - 3.0, -3.0, (i / 2) * 7.0 - 3.5))
	add_child(g)
	var i := cradles.size()
	var c := {"pos": g.position, "node": g}
	cradles.append(c)
	var e := {"id": "cradle_%d" % i, "kind": "cradle", "pos": g.global_transform * Vector3(2.6, 1.0, -3.5), "r": 2.0}
	e.moving = func(): return g.global_transform * Vector3(2.6, 1.0, -3.5)
	e.label = func(): return "Vehicle Cradle — build vehicles"
	e.act = func(): Game.ui.open_craft("bay", i)
	Game.ents.reg(e)
	return i

func update(dt: float) -> void:
	for v in list.duplicate(): v.update(dt)
	for c in cradles:
		c.node.position.y = 0.15 + sin(Game.time * 0.8 + c.pos.x) * 0.15

func nearest_repairable(o: Vector3, d: Vector3, reach: float):
	for v in list:
		if v.piloted: continue
		var t: float = (v.pos - o).dot(d)
		if t > 0.0 and t < reach + v.spec.r and (o + d * t).distance_to(v.pos) < v.spec.r + 1.0: return v
	return null

func save_data() -> Dictionary:
	var vl := []
	for v in list:
		vl.append({"id": v.id, "kind": v.kind, "pos": [v.pos.x, v.pos.y, v.pos.z], "yaw": v.yaw, "hp": v.hp, "battery": v.battery, "mods": v.mods, "lights": v.lights, "docked": v.docked,
			"cargo": v.cargo.to_data() if v.cargo else null})
	var cl := []
	for c in cradles: cl.append({"pos": [c.pos.x, c.pos.y, c.pos.z], "yaw": c.node.rotation.y})
	return {"list": vl, "cradles": cl, "next_id": next_id}

func load_data(d: Dictionary) -> void:
	next_id = int(d.get("next_id", 1))
	for c in d.get("cradles", []): deploy_cradle(Vector3(c.pos[0], c.pos[1], c.pos[2]), float(c.get("yaw", 0.0)))
	for vd in d.get("list", []):
		if not SPEC.has(vd.kind): continue
		var v := make(vd.kind, Vector3(vd.pos[0], vd.pos[1], vd.pos[2]), float(vd.yaw), vd.id)
		v.hp = float(vd.hp); v.battery = float(vd.battery); v.lights = bool(vd.get("lights", true)); v.docked = str(vd.get("docked", ""))
		var mm: Array = vd.get("mods", [null, null, null])
		for i in 3: v.mods[i] = mm[i] if i < mm.size() else null
		if v.cargo and vd.get("cargo") is Array: v.cargo.load_data(vd.cargo)
		v.node.position = v.pos; v.node.basis = v.basis()
