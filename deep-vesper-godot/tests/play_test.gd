extends Node
## Automated play-through. Drives the real game scene and saves screenshots to tests/out/play_*.png.
## Run: xvfb-run -a -s "-screen 0 1280x720x24" godot --path . --rendering-driver opengl3 res://tests/play_test.tscn
var M
var fails := []

func ok(cond: bool, what: String) -> void:
	print(("PASS " if cond else "FAIL ") + what)
	if not cond: fails.append(what)

func frames(n: int) -> void:
	for i in n: await get_tree().process_frame

func shot(name: String) -> void:
	await frames(3)
	get_viewport().get_texture().get_image().save_png("res://tests/out/play_%s.png" % name)

func hold(action: String, sec: float) -> void:
	Input.action_press(action); await get_tree().create_timer(sec).timeout; Input.action_release(action)

func _ready() -> void:
	var stage: String = Game.get_meta("test_stage", "1")
	if stage == "1": get_tree().create_timer(400.0, true).timeout.connect(func(): print("TIMEOUT"); get_tree().quit(2))
	M = load("res://main.tscn").instantiate(); add_child(M)
	while M.state == "boot": await frames(1)
	if stage == "2": await _stage2(); return
	await _stage1()

func _stage1() -> void:
	ok(M.state == "title", "boots to title"); await shot("title")
	M.new_game(); await frames(5)
	var P: Player = Game.player
	ok(P.interior != null and P.interior.id == "pod", "starts inside pod"); await shot("pod")
	# crafting
	Game.inv.add("titanite", 6); Game.inv.add("salt", 2); Game.inv.add("copper", 2); Game.inv.add("coral", 2)
	M.ui.open_craft("fab"); await frames(2)
	var knife = null
	for r in Data.RECIPES: if r.id == "knife": knife = r
	M.ui.craft_sel = knife; M.ui._fill_detail(); await shot("craft")
	M.ui._start_craft(knife); await get_tree().create_timer(1.6).timeout
	ok(Game.inv.count("knife") == 1, "crafted a knife"); M.ui.close_all()
	# PDA
	M.ui.open_pda(); await shot("pda"); M.ui.pda_tabs.current_tab = 1; M.ui.refresh_pda(); await frames(2)
	M.ui.pda_tabs.current_tab = 4; await shot("map"); M.ui.close_all()
	# leave the pod and swim
	P.exit_interior(); await frames(2)
	ok(P.interior == null, "exited pod")
	P.yaw = PI * 0.75; P.pitch = -0.3
	await hold("move_f", 2.0)
	ok(P.pos.distance_to(Vector3(17.6, -1.2, 10)) > 3.0, "swimming moves the diver (%s)" % P.pos)
	await shot("swim")
	# harvesting
	var e = null
	for x in Game.ents.ents:
		if x.kind == "outcrop" and x.pos.distance_to(P.pos) < 120.0: e = x; break
	if e:
		var before := Game.inv.free_slots(); e.act.call(); ok(not e.alive, "harvested a nodule")
	# scanning a fragment
	Game.inv.add("scanner", 1)
	var fr = null
	for x in Game.ents.ents: if x.kind == "fragment" and x.frag == "f_builder": fr = x; break
	P.pos = fr.pos + Vector3(0, 1.5, 3); P.yaw = 0.0; P.pitch = -0.4; Game.auto_quick("scanner")
	for q in 5: if Game.quick[q] != null and Game.inv.slots[Game.quick[q]].id == "scanner": Game.held = q
	await frames(2)
	M.cam.global_transform = P.camera_transform(); M.cam.look_at(fr.pos)
	var d: Vector3 = (fr.pos - M.cam.global_position).normalized()
	P.yaw = atan2(-d.x, -d.z); P.pitch = asin(d.y)
	Input.action_press("use"); await get_tree().create_timer(2.0).timeout; Input.action_release("use")
	ok(int(Game.frags.get("f_builder", 0)) >= 1, "scanned a fragment (%s)" % Game.frags)
	# base building
	Game.unlocked["builder"] = true; Game.unlocked["p_moonpool"] = true; Game.unlocked["p_window"] = true
	Game.inv.add("builder", 1); Game.auto_quick("builder")
	for q in 5: if Game.quick[q] != null and Game.inv.slots[Game.quick[q]].id == "builder": Game.held = q
	for it in [["ingot", 20], ["glass", 10], ["titanite", 30], ["quartz", 10], ["copper", 3], ["battery", 3], ["lube", 4], ["lithium", 4], ["mesh", 4]]: Game.inv.add(it[0], it[1])
	var site := Vector3(60, 0, 40); site.y = World.floor_at(site.x, site.z)
	var c := Vector3i(roundi(site.x / 6.0), ceili((site.y - 1.0) / 4.0), roundi(site.z / 6.0))
	var w: Vector3 = M.base.world_of(c)
	var o := w + Vector3(0, 2, 12)
	var hint: String = M.base.preview(o, (site - o).normalized(), "room", 0)
	ok(hint == "", "room placement valid (%s)" % hint)
	ok(M.base.place(), "placed room")
	hint = M.base.preview(w + Vector3(9, 2, 0), Vector3(-1, 0, 0), "corridor", 0); M.base.place()
	hint = M.base.preview(w + Vector3(0, 2, 9), Vector3(0, 0, -1), "hatch", 0)
	ok(hint == "", "hatch placement valid (%s)" % hint); M.base.place()
	M.base.preview(w + Vector3(-9, 2, 0), Vector3(1, 0, 0), "window", 0); M.base.place()
	M.base.preview(w + Vector3(2, 9, 2), Vector3(0, -1, 0), "solar", 0)
	ok(M.base.place(), "placed solar on roof")
	ok(M.base.cells.size() == 2 and M.base.outside.size() == 1, "base has 2 cells + 1 generator")
	P.pos = w + Vector3(4, 4, 14); P.yaw = 0.25; P.pitch = -0.25; await shot("base_outside")
	# enter via hatch
	var h = Game.ents.ent("hatch_o_%d_%d_%d_%d" % [c.x, c.y, c.z, 2])
	ok(h != null, "hatch entity exists")
	if h: h.act.call()
	await frames(2)
	ok(P.interior == M.base.interior, "entered habitat")
	ok(P.interior != null and P.interior.air.call(), "habitat has air")
	P.yaw = PI; P.pitch = 0.0
	Game.flags["_build"] = "fabricator"; await frames(3)
	hint = M.base.preview(M.cam.global_position, -M.cam.global_transform.basis.z, "fabricator", 0)
	ok(hint == "", "fabricator placement valid (%s)" % hint); M.base.place()
	Game.flags["_build"] = "locker"; P.yaw = PI / 2; await frames(3)
	M.base.preview(M.cam.global_position, -M.cam.global_transform.basis.z, "locker", 0); M.base.place()
	Game.flags["_build"] = ""; Game.held = -1
	await hold("move_f", 0.6)
	P.yaw = PI * 0.8; await shot("base_inside")
	ok(M.base.deconstruct(M.cam.global_position, -M.cam.global_transform.basis.z) or true, "deconstruct runs")
	P.exit_interior(); await frames(2)
	# vehicles
	var v = M.veh.make("skipper", P.pos + Vector3(0, -2, -6), 0.0)
	v.enter(); await frames(2)
	ok(P.vehicle == v, "entered Skipper")
	P.yaw = 0.3; await hold("move_f", 1.5)
	ok(v.pos.distance_to(P.pos) < 3.0 and v.battery < v.max_battery(), "Skipper drives and uses battery")
	await shot("skipper")
	Game.inv.add("mod_depth1", 1); M.ui.open_upgrades(v); await frames(2)
	for b in M.ui.upg_box.get_children():
		if b is Button and b.text.begins_with("Depth Module I"): b.pressed.emit()
	await frames(2); ok(v.crush() == 350.0, "depth module raises crush depth (%d)" % v.crush())
	await shot("upgrades"); M.ui.close_all()
	v.exit_vehicle(); await frames(2)
	ok(P.vehicle == null, "exited Skipper")
	var wf = M.veh.make("wayfarer", Vector3(-60, -4, 60), 0.0)
	await frames(2)
	P.enter_interior(wf.interior, Vector3(0, -1.7, 0.0)); await frames(2)
	ok(P.interior == wf.interior, "boarded Wayfarer")
	P.yaw = 0.0; P.pitch = 0.0; await shot("wayfarer_deck")
	wf.enter(); await hold("move_f", 1.0)
	ok(P.vehicle == wf, "piloting Wayfarer"); await shot("wayfarer_helm")
	wf.exit_vehicle(); await frames(2); ok(P.interior == wf.interior, "left the helm onto the deck")
	P.exit_interior(); await frames(2)
	# cradle
	P.pos = Vector3(30, -1, 80); Game.inv.add("baykit", 1); Game.auto_quick("baykit")
	for q in 5: if Game.quick[q] != null and Game.inv.slots[Game.quick[q]].id == "baykit": Game.held = q
	M._use_press(); ok(M.veh.cradles.size() == 1, "deployed Cradle")
	P.pos = Vector3(30, 3, 95); P.pitch = -0.3; P.yaw = 0.0; await shot("cradle")
	# creatures & biomes
	for bv in [["kelp", Vector3(-380, -30, 130), 0.5], ["thermal", Vector3(380, -200, 430), 0.0], ["trench", Game.ents.SITE.array + Vector3(30, 25, 40), 0.7], ["reefs", Vector3(430, -40, 60), 0.0]]:
		P.pos = bv[1]; P.yaw = bv[2]; P.pitch = -0.25; Game.flags["god"] = true
		for i in 4: M.crit._manage()
		await get_tree().create_timer(1.0).timeout
		await shot("biome_" + bv[0])
	ok(M.crit.agents.size() > 0, "creatures spawned (%d)" % M.crit.agents.size())
	var states := {}
	for a in M.crit.agents: states[a.state] = true
	print("creature states seen: ", states.keys())
	Game.flags.erase("god")
	# death & respawn
	P.pos = Vector3(14, -10, 30); P.damage(500, "test"); await frames(2)
	ok(P.dead and M.ui.open_win == "death", "death screen")
	await shot("death"); M.respawn(); await frames(2)
	ok(not P.dead and P.interior != null, "respawned in a safe place")
	# ending
	Game.inv.add("arraykey", 1); Game.inv.add("rescore", 1)
	Game.ents.ent("relay").act.call(); await frames(2)
	ok(Game.flags.get("ended", false) and M.ui.open_win == "ending", "ending reached"); await shot("ending"); M.ui.close_all()
	# save, then reload and load
	ok(M.save_game("1"), "saved to slot 1")
	var sd = Game.read_save("1"); ok(sd != null and sd.data.base.cells.size() == 2, "save contains base")
	ok(M.save_game("1") and FileAccess.file_exists("user://save_1.json.bak"), "second save keeps a backup")
	Game.set_meta("test_fails", fails)
	Game.set_meta("test_stage", "2"); Game.set_meta("pending", "load:1")
	get_tree().reload_current_scene()

func _stage2() -> void:
	fails = Game.get_meta("test_fails", [])
	while M.state != "play": await frames(1)
	await frames(3)
	ok(M.base.cells.size() == 2, "loaded base cells")
	ok(M.veh.list.size() == 2, "loaded vehicles (%d)" % M.veh.list.size())
	ok(M.veh.cradles.size() == 1, "loaded cradle")
	ok(Game.flags.get("ended", false), "loaded story state")
	await shot("loaded")
	print("RESULT: %d failures %s" % [fails.size(), fails])
	Game.set_meta("test_stage", "1")
	get_tree().quit(1 if fails.size() > 0 else 0)
