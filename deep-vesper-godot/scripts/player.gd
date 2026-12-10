class_name Player
extends RefCounted
## The diver: first-person swimming, walking inside interiors, piloting, survival stats.

var pos := Vector3(14, -2, 18)
var vel := Vector3.ZERO
var yaw := PI
var pitch := 0.0
var hp := 100.0
var o2 := 45.0
var food := 80.0
var water := 80.0
var temp := 22.0
var dead := false
var interior: Interior = null
var local := Vector3.ZERO
var local_yaw := 0.0
var vy := 0.0
var grounded := false
var vehicle = null
var spawn := {"kind": "pod"}
var hurt_t := 0.0
var bubble_t := 0.0
var step_t := 0.0
var warn_t := 0.0
var at_surface := false
var jet_on := false

func max_o2() -> float:
	var t = Game.equip.tank
	return 45.0 + (30.0 if t != null and t.id == "tank" else 75.0 if t != null and t.id == "tank2" else 0.0)

func crush() -> float:
	var b = Game.equip.body
	return 500.0 if b != null and b.id == "reinsuit" else 200.0

func depth() -> float:
	return maxf(0.0, -(vehicle.pos.y if vehicle else pos.y))

func equipped(slot: String, id: String) -> bool:
	var s = Game.equip[slot]
	return s != null and s.id == id

func enter_interior(it: Interior, local_feet: Vector3) -> void:
	interior = it; local = local_feet; vy = 0.0; vel = Vector3.ZERO; local_yaw = yaw - it.yaw()
	pos = it.to_world(local + Vector3(0, 1.62, 0))
	Sfx.play("hatch"); Game.say(it.title, "info")

func exit_interior(at = null) -> void:
	var it := interior
	if it == null: return
	var p: Vector3 = at if at != null else it.exit_to.call(local)
	interior = null; pos = p; vel = Vector3.ZERO
	Sfx.play("hatch"); Sfx.play("splash")
	if Game.ocean: Game.ocean.emit_bubbles(p, 30, 1.0)

func damage(n: float, src: String) -> void:
	if dead or Game.flags.get("god", false): return
	hp -= n * (0.8 if equipped("body", "reinsuit") else 1.0); hurt_t = 0.6
	Sfx.play("hurt"); if Game.ui: Game.ui.flash()
	if hp <= 0.0: die(src)

func silent_damage(n: float, src: String) -> void:
	if dead or Game.flags.get("god", false): return
	hp -= n
	if hp <= 0.0: die(src)

func die(src: String) -> void:
	hp = 0.0; dead = true
	if vehicle: vehicle.exit_vehicle(true)
	if Game.ui: Game.ui.death(src)

func update(dt: float, a: Dictionary) -> void:
	if dead: return
	yaw -= a.look_x; pitch = clampf(pitch - a.look_y, -1.5, 1.5)
	if vehicle:
		vehicle.drive(dt, a); pos = vehicle.seat()
	elif interior: _walk(dt, a)
	else: _swim(dt, a)
	_survive(dt, a)
	if hurt_t > 0.0: hurt_t -= dt

func camera_transform() -> Transform3D:
	var b: Basis
	if vehicle: b = vehicle.cam_basis(yaw, pitch)
	else: b = Basis.from_euler(Vector3(pitch, yaw, 0.0))
	if hurt_t > 0.0: b = b * Basis(Vector3.FORWARD, sin(Game.time * 60.0) * hurt_t * 0.02)
	return Transform3D(b, pos)

func _swim(dt: float, a: Dictionary) -> void:
	var fins := 1.25 if equipped("feet", "fins") else 1.0
	var held = Game.held_stack()
	jet_on = held != null and held.id == "driftjet" and a.use and float(held.get("charge", 0.0)) > 0.0
	var mx := 5.0 * fins * (1.45 if a.sprint else 1.0)
	if jet_on:
		mx = 13.0; held.charge = maxf(0.0, held.charge - dt * 0.9)
	var fwd := Vector3(-sin(yaw) * cos(pitch), sin(pitch), -cos(yaw) * cos(pitch))
	var right := Vector3(cos(yaw), 0.0, -sin(yaw))
	var want: Vector3 = fwd * (1.0 if jet_on else a.mz) + right * a.mx; want.y += a.up
	if want.length_squared() > 1.0: want = want.normalized()
	want *= mx
	var air := pos.y > -0.3
	vel = vel.lerp(want, 1.0 - exp(-(3.0 if jet_on else 4.0) * dt))
	if air: vel.y -= 14.0 * dt
	elif want.length_squared() < 0.01: vel.y += (-0.05 - vel.y) * dt
	pos += vel * dt
	if pos.y > 0.35: pos.y = 0.35; vel.y = minf(vel.y, 0.0)
	var r := World.collide(pos, 0.45, vel); pos = r[0]; vel = r[1]
	var rr := Vector2(pos.x, pos.z).length()
	if rr > 1120.0: pos.x *= 1120.0 / rr; pos.z *= 1120.0 / rr
	at_surface = pos.y > -0.6
	bubble_t -= dt * (0.4 + vel.length() * 0.2)
	if bubble_t < 0.0 and not at_surface:
		bubble_t = 2.2; Game.ocean.emit_bubbles(pos + Vector3(-sin(yaw), -0.25, -cos(yaw)) * 0.4, 6, 0.15); Sfx.play("bubbles")

func _walk(dt: float, a: Dictionary) -> void:
	var it := interior
	local_yaw -= a.look_x; yaw = local_yaw + it.yaw()
	var f := Vector3(-sin(local_yaw), 0, -cos(local_yaw)); var r := Vector3(cos(local_yaw), 0, -sin(local_yaw))
	var want: Vector3 = f * a.mz + r * a.mx
	if want.length_squared() > 1.0: want = want.normalized()
	want *= 5.0 if a.sprint else 3.2
	var ladder := it.on_ladder(local)
	if ladder and a.up != 0.0: vy = a.up * 3.0
	elif not ladder: vy -= 18.0 * dt
	else: vy = 0.0
	if grounded and a.up > 0.0 and not ladder: vy = 5.0; grounded = false
	var n := local + Vector3(want.x * dt, 0, 0)
	if it.fits(n): local = n
	n = local + Vector3(0, 0, want.z * dt)
	if it.fits(n): local = n
	var ny := local.y + vy * dt; var fl := it.floor_under(local)
	var ceil_ok := it.fits(Vector3(local.x, ny + 1.6, local.z)) or vy <= 0.0
	if ny <= fl: local.y = fl; vy = 0.0; grounded = true
	elif ceil_ok: local.y = ny; grounded = false
	else: vy = 0.0
	if fl == -INF: local.y = maxf(local.y, -50.0)
	if it.in_pool(local):
		exit_interior(it.to_world(local + Vector3(0, -2.5, 0))); return
	pos = it.to_world(local + Vector3(0, 1.62, 0))
	if grounded and want.length_squared() > 0.5:
		step_t -= dt * want.length()
		if step_t < 0.0: step_t = 1.6; Sfx.play("step")

func _survive(dt: float, a: Dictionary) -> void:
	var d := depth()
	var veh_air: bool = vehicle != null and vehicle.battery > 0.0 and not vehicle.flooded
	var air: bool = (at_surface and interior == null and vehicle == null) or (interior != null and interior.air.call()) or veh_air
	if air: o2 = minf(max_o2(), o2 + dt * 25.0)
	else:
		var deep := 1.0 if equipped("head", "rebreather") else 1.0 + clampf((d - 100.0) / 200.0, 0.0, 1.5)
		o2 -= dt * deep * (1.3 if a.sprint and vehicle == null else 1.0)
	if o2 <= 0.0: o2 = 0.0; silent_damage(dt * 8.0, "Drowning")
	food -= dt * 0.065; water -= dt * 0.085
	if food <= 0.0: food = 0.0; silent_damage(dt * 0.6, "Starvation")
	if water <= 0.0: water = 0.0; silent_damage(dt * 0.8, "Dehydration")
	if hp < 100.0 and food > 25.0 and water > 25.0: hp = minf(100.0, hp + dt * 0.5)
	var p: Vector3 = vehicle.pos if vehicle else pos
	var t := 21.0 if interior else 24.0 - clampf(d / 25.0, 0.0, 20.0)
	if World.biome_at(p).id == "thermal": t += 12.0
	for v in Game.ocean.vents:
		var dd := Vector3(v.x - p.x, (v.y - p.y) * 0.6, v.z - p.z).length()
		if dd < 14.0: t = maxf(t, 30.0 + v.w * (1.0 - dd / 14.0))
	temp = lerpf(temp, t, 1.0 - exp(-1.5 * dt))
	var exposed: bool = interior == null and vehicle == null
	if exposed and temp > 48.0 and not equipped("body", "thermsuit"): silent_damage(dt * (temp - 48.0) * 0.25, "Scalding heat")
	if exposed and d > crush(): silent_damage(dt * (3.0 + (d - crush()) / 12.0), "Crushing pressure")
	warn_t -= dt
	if warn_t < 0.0:
		warn_t = 3.0
		if not air and o2 < 12.0 and o2 > 0.0: Sfx.play("alarm"); Game.say("Oxygen low!", "warn")
		elif exposed and d > crush() - 15.0: Game.say("CRUSH DEPTH EXCEEDED — ascend!" if d > crush() else "Approaching suit depth limit", "warn")
		elif exposed and temp > 44.0 and not equipped("body", "thermsuit"): Game.say("Water temperature dangerous", "warn")
	if interior != null and interior.air.call():
		for s in Game.inv.slots:
			if s != null and s.has("charge") and s.charge < 100.0: s.charge = minf(100.0, s.charge + dt * 2.0)
	var held = Game.held_stack()
	var torch_on: bool = Game.flags.get("flash_on", false) and held != null and held.id == "torch" and float(held.get("charge", 0.0)) > 0.0 and vehicle == null
	Game.ocean.set_flashlight(torch_on, 1.3 if World.biome_at(p).id == "caverns" else 1.0)
	if torch_on: held.charge = maxf(0.0, held.charge - dt * 0.15)

func consume(id: String) -> bool:
	var d: Dictionary = Data.ITEMS.get(id, {})
	if not (d.has("food") or d.has("water") or d.has("heal")): return false
	if not Game.inv.remove(id, 1): return false
	food = clampf(food + d.get("food", 0), 0, 100); water = clampf(water + d.get("water", 0), 0, 100); hp = clampf(hp + d.get("heal", 0), 0, 100)
	Sfx.play("drink"); Game.say("Used %s" % d.name, "info")
	return true

func respawn() -> Array:
	dead = false; hp = 60.0; o2 = max_o2(); food = maxf(food, 40.0); water = maxf(water, 40.0); vel = Vector3.ZERO; vehicle = null
	var lost := []
	for i in Game.inv.size:
		var s = Game.inv.slots[i]
		if s != null and Data.ITEMS[s.id].kind == "resource" and randf() < 0.5:
			lost.append("%d× %s" % [s.n, Data.item_name(s.id)]); Game.inv.slots[i] = null
	Game.inv.changed.emit()
	if not (spawn.kind == "bed" and Game.base.respawn_at(str(spawn.get("id", "")), self)):
		enter_interior(Game.ents.pod_interior, Vector3(0, -2.6, 0.5))
	return lost

func save() -> Dictionary:
	return {"pos": [pos.x, pos.y, pos.z], "yaw": yaw, "pitch": pitch, "hp": hp, "o2": o2, "food": food, "water": water,
		"interior": interior.id if interior else "", "local": [local.x, local.y, local.z], "spawn": spawn, "vehicle": vehicle.id if vehicle else ""}

func load_state(d: Dictionary) -> void:
	pos = Vector3(d.pos[0], d.pos[1], d.pos[2]); yaw = d.yaw; pitch = d.pitch; hp = d.hp; o2 = d.o2; food = d.food; water = d.water
	spawn = d.get("spawn", {"kind": "pod"}); interior = null; vehicle = null; dead = false
	if d.get("interior", "") != "":
		var it: Interior = Game.ents.pod_interior if d.interior == "pod" else Game.base.interior_by_id(d.interior)
		if it == null: it = Game.veh.interior_by_id(d.interior)
		if it:
			interior = it; local = Vector3(d.local[0], d.local[1], d.local[2]); local_yaw = yaw - it.yaw()
	if d.get("vehicle", "") != "":
		var v = Game.veh.by_id(d.vehicle)
		if v: v.enter(true)
