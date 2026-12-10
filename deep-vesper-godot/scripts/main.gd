extends Node3D
## Boot, title, game loop, tool use, interaction, story triggers, autosave and the ending.

var state := "boot" # boot | title | play
var cam: Camera3D
var P: Player
var ui: UI
var ocean: Ocean
var ents: Ents
var base: Base
var veh: Vehicles
var crit: Creatures
var mouse := Vector2.ZERO
var scan_t := 0.0
var scan_key := ""
var use_cd := 0.0
var autosave_t := 240.0
var last_biome := ""
var title_a := 0.0
var fps_acc := 0.0
var fps_n := 0
var res_scale := 1.0

func _ready() -> void:
	Game.main = self; get_tree().paused = false
	ui = UI.new(); add_child(ui); Game.ui = ui
	ui.set_loading("Generating the ocean of Calyx…", 0.05)
	await _frames(2)
	World.solids = {}
	if not World.baked: World.bake()
	ui.set_loading("Growing reefs, kelp and crystal…", 0.35)
	await _frames(1)
	cam = Camera3D.new(); cam.far = 1400.0; cam.near = 0.05; add_child(cam)
	ocean = Ocean.new(); add_child(ocean); ocean.build(cam); Game.ocean = ocean
	ui.set_loading("Placing resources, wrecks and sites…", 0.75)
	await _frames(1)
	ents = Ents.new(); add_child(ents); Game.ents = ents; ents.build()
	base = Base.new(); add_child(base); Game.base = base
	veh = Vehicles.new(); add_child(veh); Game.veh = veh
	crit = Creatures.new(); add_child(crit); Game.crit = crit
	P = Player.new(); Game.player = P
	apply_settings()
	ui.set_loading("", 1.0)
	var pend: String = Game.get_meta("pending", "")
	Game.set_meta("pending", "")
	if pend == "new": new_game()
	elif pend.begins_with("load:"): load_game(pend.substr(5))
	else: _to_title_screen()

func _frames(n: int) -> void:
	for i in n: await get_tree().process_frame

# ---------- flow ----------
func _to_title_screen() -> void:
	state = "title"; Game.reset(); Game.flags["god"] = true; ui.show_title()
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE

func new_game() -> void:
	if state == "play": Game.set_meta("pending", "new"); get_tree().reload_current_scene(); return
	Game.reset(); P = Player.new(); Game.player = P
	for it in [["scanner", 1], ["water", 2], ["kelp_bar", 2], ["medkit", 1]]: Game.inv.add(it[0], it[1])
	Game.auto_quick("scanner"); Game.held = 0
	Game.add_db("log_pod"); Game.logs["pod"] = true; Game.add_db("eq_pod"); Game.unread = 1
	crit.spawn_fixed()
	_begin()
	P.yaw = 0.0; P.enter_interior(ents.pod_interior, Vector3(0, -2.6, 0.6))
	ui.fade("Escape Pod 7 — the ocean world Calyx")
	Game.say("Your ship is gone. The pod's fabricator still works. (E to interact, Tab for the PDA)", "story")

func continue_game() -> void:
	var s := Game.latest_slot()
	if s != "": load_game(s)

func load_game(slot: String) -> void:
	if state == "play": Game.set_meta("pending", "load:" + slot); get_tree().paused = false; get_tree().reload_current_scene(); return
	var d = Game.read_save(slot)
	if d == null or not d.get("data") is Dictionary: Game.say("That save could not be read", "warn"); return
	var D: Dictionary = d.data
	Game.reset(); P = Player.new(); Game.player = P
	Game.load_state(D.game)
	ents.load_data(D.get("ents", {})); base.load_data(D.get("base", {})); veh.load_data(D.get("vehicles", {}))
	crit.spawn_fixed()
	_begin()
	P.load_state(D.player)
	if Game.flags.get("ended", false): ents.relay_glow.scale = Vector3.ONE * 2.0
	ui.fade("Loaded %s" % ("autosave" if slot == "auto" else "slot " + slot))

func _begin() -> void:
	state = "play"; ui.hide_title(); last_biome = ""; autosave_t = 240.0
	Game.flags.erase("god")

func to_title() -> void:
	get_tree().paused = false; Game.set_meta("pending", ""); get_tree().reload_current_scene()

func quit_game() -> void: get_tree().quit()

func save_game(slot: String) -> bool:
	if state != "play" or P.dead: return false
	var data := {"game": Game.state_data(), "player": P.save(), "ents": ents.save_data(), "base": base.save_data(), "vehicles": veh.save_data()}
	var b := World.biome_at(P.pos)
	return Game.write_save(slot, data, {"day": int(Game.time / Game.DAY_LEN) + 1, "biome": b.name})

func respawn() -> void:
	var lost := P.respawn(); ui._show("")
	if not lost.is_empty(): Game.say("Lost: " + ", ".join(lost), "warn")

func ending() -> void:
	Game.flags["ended"] = true; Game.unlock_log("ending"); Sfx.play("chord")
	ents.relay_glow.scale = Vector3.ONE * 2.0; ocean.emit_bubbles(ents.SITE.array + Vector3(0, 8, 0), 80, 6.0)
	ui.ending(); save_game("auto")

func apply_settings() -> void:
	var S := Game.settings
	if cam: cam.fov = float(S.fov)
	match S.quality:
		"low": res_scale = 0.6
		"medium": res_scale = 0.8
		"high": res_scale = 1.0
	get_viewport().scaling_3d_scale = res_scale
	get_viewport().scaling_3d_mode = Viewport.SCALING_3D_MODE_BILINEAR

func objective() -> String:
	var F := Game.flags
	if F.get("ended", false): return "The call went out. Calyx is yours to explore."
	if int(F.get("crafted", 0)) == 0: return "Use the pod Fabricator (E) — gather titanite and salt for a Survival Knife"
	if not Game.logs.has("radio2"): return "Gather resources, scan wreckage for blueprints, keep breathing"
	if not F.get("read_camp2", false): return "Investigate the Redline Survey Camp in the Forgotten Reefs"
	if not F.get("got_fork", false): return "Find the Lantern Facility in the Thermal Basin (225 m)"
	if Game.inv.count("rescore") == 0: return "Fabricate a Resonance Core: lumen, void glass, deep alloy, logic chip"
	return "Take the core and tuning fork to the Lumen Array in the Abyssal Trench"

# ---------- input ----------
func _input(e: InputEvent) -> void:
	if e is InputEventMouseMotion and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED: mouse += e.relative
	if e.is_action_pressed("pause"):
		if state == "play" and not ui.open_win in ["death", "ending"]: ui.toggle_pause()
		elif state == "title" and ui.open_win in ["slots", "settings"]: ui.close_all()
		elif ui.open_win == "ending": ui.close_all()
		get_viewport().set_input_as_handled(); return
	if state != "play" or ui.blocks_game() or P.dead: return
	if e.is_action_pressed("pda"):
		if ui.open_win in ["", "pda"]: ui.open_pda()
		else: ui.close_all()
		return
	if ui.any_open():
		if e.is_action_pressed("interact") and ui.open_win != "pda": ui.close_all()
		return
	if e.is_action_pressed("interact"): _interact()
	elif e.is_action_pressed("light"):
		if P.vehicle: P.vehicle.lights = not P.vehicle.lights
		else:
			Game.flags["flash_on"] = not Game.flags.get("flash_on", false)
			if Game.held_id() != "torch" and Game.flags.flash_on: Game.say("Hold the Dive Light to use it", "info")
		Sfx.play("click")
	elif e.is_action_pressed("build_menu"): ui.open_build_menu()
	elif e.is_action_pressed("rotate"): Game.flags["_rot"] = (int(Game.flags.get("_rot", 0)) + 1) % 2
	elif e.is_action_pressed("deconstruct"):
		if Game.held_id() == "builder" and not base.deconstruct(cam.global_position, -cam.global_transform.basis.z): Sfx.play("deny")
	elif e.is_action_pressed("upgrades"):
		if P.vehicle: ui.open_upgrades(P.vehicle)
	elif e.is_action_pressed("alt"):
		if Game.flags.get("_build", "") != "": Game.flags["_build"] = ""; base.hide_ghost()
	elif e.is_action_pressed("next_tool"): _cycle(1)
	elif e.is_action_pressed("prev_tool"): _cycle(-1)
	elif e is InputEventMouseButton and e.pressed and e.button_index in [MOUSE_BUTTON_WHEEL_UP, MOUSE_BUTTON_WHEEL_DOWN]: _cycle(1 if e.button_index == MOUSE_BUTTON_WHEEL_DOWN else -1)
	elif e.is_action_pressed("use"): _use_press()
	for i in 5:
		if e.is_action_pressed("slot_%d" % (i + 1)): Game.held = -1 if Game.held == i else i; Sfx.play("click")

func _cycle(dir: int) -> void:
	for k in range(1, 7):
		var i: int = posmod(Game.held + dir * k, 6) - 1
		if i == -1 or Game.quick[i] != null: Game.held = i; Sfx.play("click"); return

func _actions(dt: float) -> Dictionary:
	var S := Game.settings; var a := {"look_x": 0.0, "look_y": 0.0, "mx": 0.0, "mz": 0.0, "up": 0.0, "sprint": false, "use": false}
	if ui.any_open() or P.dead: mouse = Vector2.ZERO; return a
	var inv_y := -1.0 if S.invert_y else 1.0
	a.look_x = mouse.x * 0.0022 * float(S.sens) + Input.get_axis("look_l", "look_r") * dt * 2.6 * float(S.pad_sens)
	a.look_y = (mouse.y * 0.0022 * float(S.sens) + Input.get_axis("look_u", "look_d") * dt * 2.0 * float(S.pad_sens)) * inv_y
	mouse = Vector2.ZERO
	a.mz = Input.get_axis("move_b", "move_f"); a.mx = Input.get_axis("move_l", "move_r"); a.up = Input.get_axis("down", "up")
	a.sprint = Input.is_action_pressed("sprint"); a.use = Input.is_action_pressed("use")
	return a

# ---------- interaction ----------
func _inside_id() -> String: return P.interior.id if P.interior else ""

func _target_ent():
	var inside := _inside_id()
	return ents.pick(cam.global_position, -cam.global_transform.basis.z, 3.4, func(e): return e.get("inside", "") == inside)

func _interact() -> void:
	if P.vehicle: P.vehicle.exit_vehicle(); return
	var e = _target_ent()
	if e: e.act.call(); return
	if P.interior == null:
		var a = crit.pick_agent(cam.global_position, -cam.global_transform.basis.z, 2.8)
		if a and crit.catch_agent(a): return

func _prompt() -> String:
	if P.vehicle: return "E: leave the helm" if P.vehicle.kind == "wayfarer" else "E: exit %s" % P.vehicle.spec.name
	var e = _target_ent()
	if e: return "E: " + str(e.label.call())
	if P.interior == null:
		var a = crit.pick_agent(cam.global_position, -cam.global_transform.basis.z, 2.8)
		if a and a.sp.has("food") and a.sp.size == "small": return "E: catch %s" % a.sp.name
	return ""

# ---------- tools ----------
func _use_press() -> void:
	var id := Game.held_id(); var s = Game.held_stack()
	var o := cam.global_position; var d := -cam.global_transform.basis.z
	if use_cd > 0.0 or P.vehicle: return
	match id:
		"knife":
			use_cd = 0.5; Sfx.play("knife")
			if crit.hit_agent(o, d, 2.6, 18.0) == null:
				var e = _target_ent()
				if e and e.get("needs", "") == "knife": e.act.call()
		"builder":
			if Game.flags.get("_build", "") == "": ui.open_build_menu()
			else: base.place()
		"stasis":
			if float(s.charge) < 10.0: Game.say("Pulse Emitter needs charge", "warn"); Sfx.play("deny"); return
			s.charge -= 10.0; use_cd = 2.0; Sfx.play("pulse"); ui.flash_rect.color = Color(0.7, 0.8, 1.0, 0.4)
			var n := crit.scare(P.pos, 30.0); ocean.emit_bubbles(P.pos + d * 2.0, 30, 2.0)
			if n > 0: Game.say("Pulse: %d creatures startled" % n, "info")
		"baykit":
			if P.interior != null or P.pos.y < -5.0: Game.say("Deploy the Cradle at the surface", "warn"); return
			var f := Vector3(-sin(P.yaw), 0, -cos(P.yaw))
			veh.deploy_cradle(P.pos + f * 10.0, P.yaw); Game.inv.remove("baykit", 1); Game.fix_quick(); Sfx.play("build")
			Game.say("Vehicle Cradle deployed. Use its console to build vehicles.", "story")
		"repair":
			if P.interior != null or base.cells.size() > 0:
				if base.repair_at(P.pos if P.interior else o + d * 3.0): Sfx.play("craft"); s.charge = maxf(0.0, s.charge - 5.0); Game.say("Leak welded", "info"); use_cd = 0.8

func _tools(dt: float, a: Dictionary) -> Array:
	use_cd -= dt
	var id := Game.held_id(); var s = Game.held_stack(); var hint := ""; var scan := -1.0
	var o := cam.global_position; var d := -cam.global_transform.basis.z
	if id != "builder" or P.vehicle: base.hide_ghost()
	if P.vehicle: return [hint, scan]
	if s != null and s.has("charge") and float(s.charge) <= 0.0 and id in ["scanner", "torch", "repair", "stasis", "driftjet"]:
		return ["%s battery empty — it recharges inside the pod or a powered habitat" % Data.item_name(id), scan]
	match id:
		"scanner":
			var key := ""; var label := ""
			var e = ents.pick(o, d, 6.0, func(x): return x.get("inside", "") == _inside_id() and (x.frag != "" or x.scan != ""))
			if e:
				if e.frag != "": key = "frag:" + e.id; label = Data.fragment(e.frag).name
				elif not Game.db.has(e.scan): key = "db:" + e.scan; label = Data.DATABANK[e.scan].title
				else: hint = "Already in the databank"
			if key == "" and P.interior == null:
				var ag = crit.pick_agent(o, d, 18.0)
				if ag and not Game.db.has("sp_" + ag.sp.id): key = "db:sp_" + ag.sp.id; label = ag.sp.name
				elif ag: hint = "%s — already in the databank" % ag.sp.name
			if key != "":
				if hint == "": hint = "Hold use to scan: " + label
				if a.use:
					if scan_key != key: scan_key = key; scan_t = 0.0; Sfx.play("scan")
					scan_t += dt / 1.6; s.charge = maxf(0.0, s.charge - dt * 0.6); scan = scan_t
					if scan_t >= 1.0: _scan_done(key, e); scan_key = ""; scan_t = 0.0
				else: scan_key = ""; scan_t = 0.0
		"builder":
			var piece: String = Game.flags.get("_build", "")
			if piece == "": hint = "Press B (or use) to choose a piece"; base.hide_ghost()
			else:
				var h := base.preview(o, d, piece, int(Game.flags.get("_rot", 0)))
				var pc := Data.piece(piece); var miss := Game.inv.missing(pc.cost); var ms := []
				for m in miss: ms.append("%s %d/%d" % [Data.item_name(m.id), m.have, m.need])
				hint = "%s — %s%s" % [pc.name, h if h != "" else "use to place", ("   Missing: " + ", ".join(ms)) if not ms.is_empty() else ""]
				if P.interior == base.interior or base.target.get("kind", "") == "cell":
					var c = base.target.get("cell", base.cell_of(P.local))
					if base.group_at(c): hint += "\n" + base.status_text(c)
		"repair":
			var v = veh.nearest_repairable(o, d, 4.0)
			if v:
				hint = "Hold use to repair %s (%d%%)" % [v.spec.name, int(100 * v.hp / v.max_hp())]
				if a.use and v.hp < v.max_hp():
					v.hp = minf(v.max_hp(), v.hp + dt * 30.0); s.charge = maxf(0.0, s.charge - dt * 1.2)
					if randf() < dt * 8.0: ocean.emit_bubbles(o + d * 2.0, 2, 0.4)
			else: hint = "Aim at a vehicle, or click inside a flooding habitat to weld leaks"
		"stasis": hint = "Use: startle nearby predators (10 charge)"
		"baykit": hint = "Use at the surface to deploy a Vehicle Cradle"
		"torch": hint = "" if Game.flags.get("flash_on", false) else "F: switch on the light"
		"driftjet": hint = "Hold use to be pulled forward"
	return [hint, scan]

func _scan_done(key: String, e) -> void:
	Sfx.play("ping")
	if key.begins_with("frag:"):
		var f := Data.fragment(e.frag)
		Game.scan_fragment(f.id); ents.remove_ent(e)
	else:
		var id := key.substr(3)
		if Game.add_db(id) and id.begins_with("sp_"): Game.flags["scanned"] = int(Game.flags.get("scanned", 0)) + 1

# ---------- story ----------
func _story(dt: float) -> void:
	Game.story_t += dt
	if Game.story_t > 75.0 and not Game.logs.has("radio1"): Game.unlock_log("radio1")
	if not Game.logs.has("radio2") and (Game.story_t > 420.0 or int(Game.flags.get("crafted", 0)) >= 4):
		Game.unlock_log("radio2"); Game.flags["show_camp"] = true; Game.add_db("site_camp")
	if Game.flags.get("read_camp2", false): Game.add_db("site_lantern")
	if Game.flags.get("show_array", false): Game.add_db("site_array")
	var r := Vector2(P.pos.x, P.pos.z).length()
	if r > 830.0 and not Game.flags.get("rim_warn", false):
		Game.flags["rim_warn"] = true; Game.say("Sonar: a very large contact is moving beyond the shelf edge.", "warn"); Sfx.play("alarm")

# ---------- frame ----------
func _process(dt: float) -> void:
	dt = minf(dt, 0.1)
	if state == "boot": return
	if state == "title":
		title_a += dt * 0.05
		var c := ents.POD_HOME + Vector3(cos(title_a) * 22.0, -7.0 + sin(title_a * 0.7) * 2.0, sin(title_a) * 22.0)
		cam.global_position = c; cam.look_at(ents.POD_HOME + Vector3(0, -4, 0))
		Game.time += dt; Game.day = 0.34
		ents.update(dt); ocean.update(dt, cam, ""); Sfx.update(7.0, false, 0.0)
		return
	var a := _actions(dt)
	Game.time += dt; Game.day = fmod(Game.day + dt / Game.DAY_LEN, 1.0)
	P.update(dt, a)
	veh.update(dt); base.update(dt); ents.update(dt); crit.update(dt)
	cam.global_transform = P.camera_transform()
	ocean.update(dt, cam, _inside_id())
	var t := _tools(dt, a) if not ui.any_open() and not P.dead else ["", -1.0]
	_story(dt)
	var where: Vector3 = P.vehicle.pos if P.vehicle else P.pos
	var b := World.biome_at(where)
	if P.interior == null and b.id != last_biome:
		if last_biome != "": Game.banner.emit(b.name)
		last_biome = b.id
		if not Game.flags.get("visited_" + b.id, false):
			Game.flags["visited_" + b.id] = true
			if b.id != "sunlit": Game.say(b.blurb, "story")
	autosave_t -= dt
	if autosave_t <= 0.0 and not P.dead and not ui.any_open():
		autosave_t = 240.0
		if save_game("auto"): Game.say("Autosaved", "info")
	var info := ""
	if P.vehicle: info = P.vehicle.hud()
	elif P.interior and P.interior.id.begins_with("wf_"):
		var v = veh.interior_by_id(P.interior.id)
		for vv in veh.list:
			if vv.interior == P.interior: info = vv.hud()
	elif P.interior == base.interior: info = base.status_text(base.cell_of(P.local + Vector3(0, 0.5, 0)))
	Sfx.update(P.depth(), P.interior != null or P.vehicle != null, P.vehicle.throttle if P.vehicle else 0.0)
	ui.update_hud(_prompt() if not ui.any_open() else "", t[0], t[1], info)
	var want := Input.MOUSE_MODE_CAPTURED if not ui.any_open() and not P.dead else Input.MOUSE_MODE_VISIBLE
	if Input.mouse_mode != want and DisplayServer.get_name() != "headless": Input.mouse_mode = want
	if Game.settings.quality == "auto":
		fps_acc += Engine.get_frames_per_second(); fps_n += 1
		if fps_n >= 180:
			var avg := fps_acc / fps_n; fps_acc = 0.0; fps_n = 0
			if avg < 38.0 and res_scale > 0.55: res_scale -= 0.1; get_viewport().scaling_3d_scale = res_scale
			elif avg > 58.0 and res_scale < 1.0: res_scale = minf(1.0, res_scale + 0.1); get_viewport().scaling_3d_scale = res_scale
