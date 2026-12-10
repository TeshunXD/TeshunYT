class_name UI
extends CanvasLayer
## All interface: HUD (vitals, compass, quick bar, prompts, toasts), PDA (inventory with drag & drop,
## equipment, databank, logs, blueprints, map), crafting, containers, vehicle upgrades, build menu,
## title / pause / settings / save-load, death and ending screens. Built in code; works with mouse,
## keyboard and controller (every action is also a focusable button).

const ACC := Color("5ae0ff")
var theme_: Theme
var root: Control
var hud: Control
var bars := {}
var lbl_biome: Label
var lbl_obj: Label
var lbl_info: Label
var lbl_prompt: Label
var lbl_hint: Label
var lbl_fps: Label
var lbl_depth: Label
var compass: Control
var quickbar: HBoxContainer
var quick_slots: Array = []
var scan_bar: ProgressBar
var toasts: VBoxContainer
var banner_lbl: Label
var flash_rect: ColorRect
var fade_rect: ColorRect
var fade_lbl: Label
var cross: Control
var windows := {}
var open_win := ""
var container_store: ItemContainer
var craft_station := ""
var craft_ctx = null
var job := {}
var craft_sel := {}
var craft_detail: VBoxContainer
var craft_list: VBoxContainer
var craft_bar: ProgressBar
var inv_grid: GridContainer
var cont_grid: GridContainer
var cont_inv_grid: GridContainer
var equip_slots: Array = []
var pda_quick: Array = []
var pda_tabs: TabContainer
var db_list: VBoxContainer
var db_text: RichTextLabel
var log_list: VBoxContainer
var log_text: RichTextLabel
var bp_text: RichTextLabel
var map_ctl: Control
var upg_v = null
var upg_box: VBoxContainer
var build_grid: GridContainer
var pause_box: VBoxContainer
var slot_box: VBoxContainer
var slot_mode := "save"
var title_box: Control
var title_continue: Button
var loading: Control
var loading_lbl: Label
var loading_bar: ProgressBar
var log_view: RichTextLabel
var death_lbl: RichTextLabel
var end_text: RichTextLabel
var settings_box: VBoxContainer
var settings_back := ""
var stat_lbl: Label

func _init() -> void:
	layer = 10; process_mode = Node.PROCESS_MODE_ALWAYS

# ---------- helpers ----------
func _style(bg: Color, border := Color(ACC, 0.35), radius := 6, margin := 10) -> StyleBoxFlat:
	var s := StyleBoxFlat.new(); s.bg_color = bg; s.border_color = border; s.set_border_width_all(1); s.set_corner_radius_all(radius)
	s.content_margin_left = margin; s.content_margin_right = margin; s.content_margin_top = margin * 0.7; s.content_margin_bottom = margin * 0.7
	return s

func _make_theme() -> Theme:
	var t := Theme.new(); t.default_font_size = 15
	t.set_stylebox("panel", "PanelContainer", _style(Color(0.02, 0.07, 0.1, 0.93), Color(ACC, 0.4), 8, 14))
	t.set_stylebox("panel", "Panel", _style(Color(0.02, 0.07, 0.1, 0.93)))
	t.set_stylebox("normal", "Button", _style(Color(0.06, 0.16, 0.22, 0.95), Color(ACC, 0.3), 5, 10))
	t.set_stylebox("hover", "Button", _style(Color(0.1, 0.26, 0.34, 0.95), Color(ACC, 0.8), 5, 10))
	t.set_stylebox("focus", "Button", _style(Color(0.1, 0.26, 0.34, 0.6), Color(ACC, 1.0), 5, 10))
	t.set_stylebox("pressed", "Button", _style(Color(0.15, 0.4, 0.5, 0.95), ACC, 5, 10))
	t.set_stylebox("disabled", "Button", _style(Color(0.05, 0.08, 0.1, 0.8), Color(1, 1, 1, 0.1), 5, 10))
	t.set_color("font_color", "Button", Color("dff6ff")); t.set_color("font_disabled_color", "Button", Color(1, 1, 1, 0.35))
	t.set_color("font_color", "Label", Color("dff6ff"))
	t.set_color("default_color", "RichTextLabel", Color("dff6ff"))
	var bg := _style(Color(0, 0, 0, 0.5), Color(1, 1, 1, 0.15), 3, 0); var fill := _style(ACC, Color(0, 0, 0, 0), 3, 0)
	t.set_stylebox("background", "ProgressBar", bg); t.set_stylebox("fill", "ProgressBar", fill)
	t.set_stylebox("panel", "TabContainer", _style(Color(0.02, 0.07, 0.1, 0.0), Color(0, 0, 0, 0), 0, 6))
	t.set_stylebox("tab_selected", "TabContainer", _style(Color(0.1, 0.26, 0.34, 0.95), ACC, 4, 10))
	t.set_stylebox("tab_unselected", "TabContainer", _style(Color(0.04, 0.1, 0.14, 0.9), Color(ACC, 0.2), 4, 10))
	t.set_stylebox("tab_hovered", "TabContainer", _style(Color(0.08, 0.2, 0.26, 0.9), Color(ACC, 0.5), 4, 10))
	return t

func _label(text := "", size := 15, color := Color("dff6ff")) -> Label:
	var l := Label.new(); l.text = text; l.add_theme_font_size_override("font_size", size); l.add_theme_color_override("font_color", color)
	l.add_theme_color_override("font_shadow_color", Color(0, 0, 0, 0.8)); l.add_theme_constant_override("shadow_offset_x", 1); l.add_theme_constant_override("shadow_offset_y", 1)
	return l

func _btn(text: String, cb: Callable, minw := 0.0) -> Button:
	var b := Button.new(); b.text = text; b.pressed.connect(func(): Sfx.play("click"); cb.call())
	if minw > 0.0: b.custom_minimum_size.x = minw
	return b

func _rich() -> RichTextLabel:
	var r := RichTextLabel.new(); r.bbcode_enabled = true; r.scroll_active = true; r.fit_content = false; r.size_flags_vertical = Control.SIZE_EXPAND_FILL; r.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	return r

func _window(id: String, w: float, h: float, title: String) -> VBoxContainer:
	var p := PanelContainer.new(); p.set_anchors_preset(Control.PRESET_CENTER)
	p.offset_left = -w / 2; p.offset_right = w / 2; p.offset_top = -h / 2; p.offset_bottom = h / 2
	p.visible = false; root.add_child(p); windows[id] = p
	var v := VBoxContainer.new(); v.add_theme_constant_override("separation", 8); p.add_child(v)
	var top := HBoxContainer.new(); v.add_child(top)
	var t := _label(title, 20, ACC); t.size_flags_horizontal = Control.SIZE_EXPAND_FILL; top.add_child(t)
	if not id in ["title", "death", "ending", "loading"]: top.add_child(_btn("Close  [Esc]", func(): close_all()))
	return v

func _slot(src, i: int, eq := "", q := -1, hint := "") -> Slot:
	var s := Slot.new(); s.src = src; s.idx = i; s.equip_key = eq; s.quick_i = q; s.ui = self; s.hint = hint
	s.pressed.connect(func(): slot_click(s))
	s.gui_input.connect(func(e):
		if e is InputEventMouseButton and e.pressed and e.button_index == MOUSE_BUTTON_RIGHT: slot_alt(s))
	return s

# ---------- build ----------
func _ready() -> void:
	theme_ = _make_theme()
	root = Control.new(); root.set_anchors_preset(Control.PRESET_FULL_RECT); root.theme = theme_; root.mouse_filter = Control.MOUSE_FILTER_IGNORE; add_child(root)
	_build_hud(); _build_pda(); _build_craft(); _build_container(); _build_upgrades(); _build_build_menu()
	_build_pause(); _build_slots(); _build_settings(); _build_title(); _build_log(); _build_death(); _build_ending(); _build_loading()
	flash_rect = ColorRect.new(); flash_rect.color = Color(1, 0, 0, 0); flash_rect.set_anchors_preset(Control.PRESET_FULL_RECT); flash_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE; root.add_child(flash_rect)
	fade_rect = ColorRect.new(); fade_rect.color = Color(0, 0, 0, 0); fade_rect.set_anchors_preset(Control.PRESET_FULL_RECT); fade_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE; root.add_child(fade_rect)
	fade_lbl = _label("", 24); fade_lbl.set_anchors_preset(Control.PRESET_CENTER); fade_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER; fade_lbl.offset_left = -400; fade_lbl.offset_right = 400; fade_rect.add_child(fade_lbl)
	Game.toast.connect(_toast); Game.banner.connect(_banner)
	Game.inv.changed.connect(refresh_slots)

func _build_hud() -> void:
	hud = Control.new(); hud.set_anchors_preset(Control.PRESET_FULL_RECT); hud.mouse_filter = Control.MOUSE_FILTER_IGNORE; root.add_child(hud)
	var vit := VBoxContainer.new(); vit.set_anchors_preset(Control.PRESET_BOTTOM_LEFT); vit.offset_left = 18; vit.offset_top = -170; vit.offset_bottom = -18; vit.offset_right = 280; hud.add_child(vit)
	for k in [["hp", "HEALTH", Color("ff5a6a")], ["o2", "OXYGEN", Color("5ae0ff")], ["food", "FOOD", Color("ffb040")], ["water", "WATER", Color("5aa0ff")]]:
		var row := HBoxContainer.new(); vit.add_child(row)
		var l := _label(k[1], 12, Color(k[2], 0.9)); l.custom_minimum_size.x = 64; row.add_child(l)
		var b := ProgressBar.new(); b.custom_minimum_size = Vector2(150, 14); b.show_percentage = false; b.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		var f := _style(k[2], Color(0, 0, 0, 0), 3, 0); b.add_theme_stylebox_override("fill", f); row.add_child(b)
		var n := _label("100", 12); n.custom_minimum_size.x = 40; row.add_child(n)
		bars[k[0]] = [b, n]
	lbl_depth = _label("", 13); vit.add_child(lbl_depth)
	var tl := VBoxContainer.new(); tl.position = Vector2(18, 14); hud.add_child(tl)
	lbl_biome = _label("", 18, ACC); tl.add_child(lbl_biome)
	lbl_obj = _label("", 13, Color("ffe8a0")); tl.add_child(lbl_obj)
	lbl_info = _label("", 13, Color("a8f0c8")); tl.add_child(lbl_info)
	compass = Control.new(); compass.set_anchors_preset(Control.PRESET_CENTER_TOP); compass.offset_left = -260; compass.offset_right = 260; compass.offset_top = 10; compass.offset_bottom = 46
	compass.mouse_filter = Control.MOUSE_FILTER_IGNORE; compass.draw.connect(_draw_compass); hud.add_child(compass)
	cross = Control.new(); cross.set_anchors_preset(Control.PRESET_CENTER); cross.mouse_filter = Control.MOUSE_FILTER_IGNORE
	cross.draw.connect(func(): cross.draw_circle(Vector2.ZERO, 2.5, Color(1, 1, 1, 0.75)); cross.draw_arc(Vector2.ZERO, 9, 0, TAU, 24, Color(1, 1, 1, 0.2), 1.0)); hud.add_child(cross)
	lbl_prompt = _label("", 16); lbl_prompt.set_anchors_preset(Control.PRESET_CENTER); lbl_prompt.offset_left = -400; lbl_prompt.offset_right = 400; lbl_prompt.offset_top = 24; lbl_prompt.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER; hud.add_child(lbl_prompt)
	lbl_hint = _label("", 14, Color("ffcf8a")); lbl_hint.set_anchors_preset(Control.PRESET_CENTER); lbl_hint.offset_left = -400; lbl_hint.offset_right = 400; lbl_hint.offset_top = 50; lbl_hint.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER; hud.add_child(lbl_hint)
	scan_bar = ProgressBar.new(); scan_bar.set_anchors_preset(Control.PRESET_CENTER); scan_bar.offset_left = -90; scan_bar.offset_right = 90; scan_bar.offset_top = 80; scan_bar.offset_bottom = 92; scan_bar.show_percentage = false; scan_bar.max_value = 1.0; scan_bar.visible = false; hud.add_child(scan_bar)
	quickbar = HBoxContainer.new(); quickbar.set_anchors_preset(Control.PRESET_CENTER_BOTTOM); quickbar.offset_left = -150; quickbar.offset_right = 150; quickbar.offset_top = -78; quickbar.offset_bottom = -16; quickbar.alignment = BoxContainer.ALIGNMENT_CENTER; hud.add_child(quickbar)
	for i in 5:
		var s := _slot(null, -1, "", i, str(i + 1)); s.focus_mode = Control.FOCUS_NONE; s.mouse_filter = Control.MOUSE_FILTER_IGNORE; quickbar.add_child(s); quick_slots.append(s)
	toasts = VBoxContainer.new(); toasts.set_anchors_preset(Control.PRESET_TOP_RIGHT); toasts.offset_left = -440; toasts.offset_right = -18; toasts.offset_top = 60; toasts.alignment = BoxContainer.ALIGNMENT_BEGIN; toasts.mouse_filter = Control.MOUSE_FILTER_IGNORE; hud.add_child(toasts)
	banner_lbl = _label("", 34, Color(1, 1, 1, 0)); banner_lbl.set_anchors_preset(Control.PRESET_CENTER_TOP); banner_lbl.offset_left = -500; banner_lbl.offset_right = 500; banner_lbl.offset_top = 120; banner_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER; hud.add_child(banner_lbl)
	lbl_fps = _label("", 12); lbl_fps.set_anchors_preset(Control.PRESET_TOP_RIGHT); lbl_fps.offset_left = -90; lbl_fps.offset_top = 8; hud.add_child(lbl_fps)

func _build_pda() -> void:
	var v := _window("pda", 980, 620, "PDA")
	pda_tabs = TabContainer.new(); pda_tabs.size_flags_vertical = Control.SIZE_EXPAND_FILL; v.add_child(pda_tabs)
	# inventory
	var inv := HBoxContainer.new(); inv.name = "Inventory"; inv.add_theme_constant_override("separation", 18); pda_tabs.add_child(inv)
	var left := VBoxContainer.new(); inv.add_child(left)
	left.add_child(_label("Inventory — drag to move, click to use / equip / assign, right-click to drop", 12, Color(1, 1, 1, 0.6)))
	inv_grid = GridContainer.new(); inv_grid.columns = 8; left.add_child(inv_grid)
	for i in Game.inv.size: inv_grid.add_child(_slot(Game.inv, i))
	var right := VBoxContainer.new(); inv.add_child(right)
	right.add_child(_label("Equipment", 16, ACC))
	var eg := GridContainer.new(); eg.columns = 2; right.add_child(eg)
	for k in ["head", "body", "tank", "feet"]:
		var s := _slot(null, -1, k, -1, k.capitalize()); eg.add_child(s); equip_slots.append(s)
	right.add_child(_label("Quick slots (tools)", 16, ACC))
	var qh := HBoxContainer.new(); right.add_child(qh)
	for i in 5:
		var s := _slot(null, -1, "", i, str(i + 1)); qh.add_child(s); pda_quick.append(s)
	stat_lbl = _label("", 13); stat_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD; stat_lbl.custom_minimum_size.x = 300; right.add_child(stat_lbl)
	# databank / logs
	for tab in ["Databank", "Logs"]:
		var h := HBoxContainer.new(); h.name = tab; pda_tabs.add_child(h)
		var sc := ScrollContainer.new(); sc.custom_minimum_size.x = 280; sc.size_flags_vertical = Control.SIZE_EXPAND_FILL; h.add_child(sc)
		var list := VBoxContainer.new(); list.size_flags_horizontal = Control.SIZE_EXPAND_FILL; sc.add_child(list)
		var txt := _rich(); h.add_child(txt)
		if tab == "Databank": db_list = list; db_text = txt
		else: log_list = list; log_text = txt
	bp_text = _rich(); bp_text.name = "Blueprints"; pda_tabs.add_child(bp_text)
	map_ctl = Control.new(); map_ctl.name = "Map"; map_ctl.draw.connect(_draw_map); pda_tabs.add_child(map_ctl)
	pda_tabs.tab_changed.connect(func(_i): refresh_pda())

func _build_craft() -> void:
	var v := _window("craft", 900, 580, "Fabricator")
	var h := HBoxContainer.new(); h.size_flags_vertical = Control.SIZE_EXPAND_FILL; h.add_theme_constant_override("separation", 14); v.add_child(h)
	var sc := ScrollContainer.new(); sc.custom_minimum_size.x = 330; sc.size_flags_vertical = Control.SIZE_EXPAND_FILL; h.add_child(sc)
	craft_list = VBoxContainer.new(); craft_list.size_flags_horizontal = Control.SIZE_EXPAND_FILL; sc.add_child(craft_list)
	craft_detail = VBoxContainer.new(); craft_detail.size_flags_horizontal = Control.SIZE_EXPAND_FILL; h.add_child(craft_detail)
	craft_bar = ProgressBar.new(); craft_bar.max_value = 1.0; craft_bar.show_percentage = false; craft_bar.custom_minimum_size.y = 10; v.add_child(craft_bar)

func _build_container() -> void:
	var v := _window("container", 1000, 520, "Storage")
	var h := HBoxContainer.new(); h.add_theme_constant_override("separation", 30); v.add_child(h)
	var a := VBoxContainer.new(); h.add_child(a); a.add_child(_label("Inventory (click to store)", 14, ACC))
	cont_inv_grid = GridContainer.new(); cont_inv_grid.columns = 8; a.add_child(cont_inv_grid)
	for i in Game.inv.size: cont_inv_grid.add_child(_slot(Game.inv, i))
	var b := VBoxContainer.new(); h.add_child(b); b.add_child(_label("Container (click to take)", 14, ACC))
	cont_grid = GridContainer.new(); cont_grid.columns = 6; b.add_child(cont_grid)

func _build_upgrades() -> void:
	var v := _window("upgrades", 640, 420, "Vehicle Upgrades")
	upg_box = VBoxContainer.new(); v.add_child(upg_box)

func _build_build_menu() -> void:
	var v := _window("build", 940, 560, "Habitat Builder")
	v.add_child(_label("Pick a piece, then aim and press use to place. R rotates, Q deconstructs. Green = valid.", 13, Color(1, 1, 1, 0.65)))
	var sc := ScrollContainer.new(); sc.size_flags_vertical = Control.SIZE_EXPAND_FILL; v.add_child(sc)
	build_grid = GridContainer.new(); build_grid.columns = 3; build_grid.add_theme_constant_override("h_separation", 8); build_grid.add_theme_constant_override("v_separation", 8); sc.add_child(build_grid)

func _build_pause() -> void:
	pause_box = _window("pause", 380, 430, "Paused")
	for b in [["Resume", func(): close_all()], ["Save game", func(): open_slots("save")], ["Load game", func(): open_slots("load")], ["Settings", func(): open_settings("pause")],
			["Quit to title", func(): Game.main.to_title()], ["Quit game", func(): Game.main.quit_game()]]:
		pause_box.add_child(_btn(b[0], b[1]))

func _build_slots() -> void:
	var v := _window("slots", 560, 420, "Save slots")
	slot_box = VBoxContainer.new(); v.add_child(slot_box)

func _build_settings() -> void:
	var v := _window("settings", 560, 560, "Settings")
	settings_box = VBoxContainer.new(); v.add_child(settings_box)

func _build_title() -> void:
	var p := ColorRect.new(); p.color = Color(0, 0.02, 0.05, 0.35); p.set_anchors_preset(Control.PRESET_FULL_RECT); p.visible = false; root.add_child(p); windows["title"] = p; title_box = p
	var v := VBoxContainer.new(); v.set_anchors_preset(Control.PRESET_CENTER_LEFT); v.offset_left = 90; v.offset_top = -220; v.offset_right = 520; v.offset_bottom = 260; v.add_theme_constant_override("separation", 10); p.add_child(v)
	v.add_child(_label("DEEP VESPER", 60, Color("bff4ff")))
	v.add_child(_label("An ocean-world survival game", 18, Color(ACC, 0.9)))
	v.add_child(Control.new())
	title_continue = _btn("Continue", func(): Game.main.continue_game(), 260); v.add_child(title_continue)
	v.add_child(_btn("New game", func(): Game.main.new_game(), 260))
	v.add_child(_btn("Load game", func(): open_slots("load"), 260))
	v.add_child(_btn("Settings", func(): open_settings("title"), 260))
	v.add_child(_btn("Quit", func(): Game.main.quit_game(), 260))
	var help := _label("WASD swim · Mouse look · Space/C up/down · Shift sprint · E interact · Click use tool · Tab PDA · F light · B build · 1–5 tools · Esc pause\nController: sticks move/look · A/B up/down · X interact · RT use · Y PDA · Start pause · bumpers switch tool", 13, Color(1, 1, 1, 0.6))
	help.set_anchors_preset(Control.PRESET_BOTTOM_WIDE); help.offset_top = -64; help.offset_left = 90; p.add_child(help)

func _build_log() -> void:
	var v := _window("log", 720, 480, "Data log")
	log_view = _rich(); v.add_child(log_view)

func _build_death() -> void:
	var v := _window("death", 560, 360, "Signal lost")
	death_lbl = _rich(); v.add_child(death_lbl)
	v.add_child(_btn("Respawn", func(): Game.main.respawn()))

func _build_ending() -> void:
	var v := _window("ending", 760, 520, "Deep Vesper")
	end_text = _rich(); v.add_child(end_text)
	v.add_child(_btn("Keep exploring", func(): close_all()))
	v.add_child(_btn("Quit to title", func(): Game.main.to_title()))

func _build_loading() -> void:
	var p := ColorRect.new(); p.color = Color("02060c"); p.set_anchors_preset(Control.PRESET_FULL_RECT); root.add_child(p); loading = p
	var v := VBoxContainer.new(); v.set_anchors_preset(Control.PRESET_CENTER); v.offset_left = -260; v.offset_right = 260; v.offset_top = -60; v.offset_bottom = 60; p.add_child(v)
	v.add_child(_label("DEEP VESPER", 40, Color("bff4ff")))
	loading_lbl = _label("Loading…", 15); v.add_child(loading_lbl)
	loading_bar = ProgressBar.new(); loading_bar.max_value = 1.0; loading_bar.show_percentage = false; loading_bar.custom_minimum_size.y = 8; v.add_child(loading_bar)

# ---------- window management ----------
func any_open() -> bool: return open_win != ""
func blocks_game() -> bool: return open_win in ["pause", "slots", "settings", "title", "death", "ending", "loading"] or (open_win != "" and get_tree().paused)

func _show(id: String) -> void:
	for k in windows: windows[k].visible = k == id
	open_win = id
	if id != "": _focus_first(windows[id])

func _focus_first(n: Node) -> void:
	await get_tree().process_frame
	for c in n.find_children("*", "Button", true, false):
		if c.visible and not c.disabled and c.focus_mode != Control.FOCUS_NONE: c.grab_focus(); return

func close_all() -> void:
	if open_win in ["title", "death", "loading"]: return
	if open_win == "settings" and settings_back != "": var b := settings_back; settings_back = ""; Game.save_settings(); Game.main.apply_settings(); _back_to(b); return
	if open_win == "slots" and Game.main.state != "play": _back_to("title"); return
	if open_win == "slots": _back_to("pause"); return
	_show(""); get_tree().paused = false

func _back_to(id: String) -> void:
	if id == "title": show_title()
	elif id == "pause": _show("pause")
	else: _show("")

func toggle_pause() -> void:
	if open_win == "pause": close_all()
	elif open_win != "": close_all()
	else: _show("pause"); get_tree().paused = true

func show_title() -> void:
	title_continue.visible = Game.latest_slot() != ""
	hud.visible = false; _show("title")

func hide_title() -> void: hud.visible = true; _show("")

func set_loading(text: String, k: float) -> void:
	loading.visible = text != ""; loading_lbl.text = text; loading_bar.value = k

# ---------- PDA & inventory ----------
func open_pda(tab := "") -> void:
	if open_win == "pda": close_all(); return
	_show("pda")
	if tab == "logs": pda_tabs.current_tab = 2
	refresh_pda()

func refresh_slots() -> void:
	for g in [inv_grid, cont_inv_grid, cont_grid]:
		if g: for s in g.get_children(): s.refresh()
	for s in equip_slots + pda_quick + quick_slots: s.refresh()

func refresh_pda() -> void:
	refresh_slots()
	var P = Game.player
	if P: stat_lbl.text = "Health %d · Oxygen %ds / %ds · Food %d · Water %d\nTemperature %d °C · Suit depth limit %d m\nDay %d, %s" % [P.hp, P.o2, P.max_o2(), P.food, P.water, P.temp, P.crush(), int(Game.time / Game.DAY_LEN) + 1, _clock()]
	var tab := pda_tabs.get_current_tab_control().name
	if tab == "Databank" or tab == "Logs":
		var list := db_list if tab == "Databank" else log_list; var txt := db_text if tab == "Databank" else log_text
		for c in list.get_children(): c.queue_free()
		var cats := {}
		for id in Game.db:
			var e = Data.DATABANK.get(id)
			if e == null or ((e.cat == "Logs") != (tab == "Logs")): continue
			if not cats.has(e.cat): cats[e.cat] = []
			cats[e.cat].append(e)
		if cats.is_empty(): txt.text = "[i]Nothing here yet. Scan creatures, plants and wrecks with the Hand Scanner; download terminals to collect logs.[/i]"
		for cat in cats:
			list.add_child(_label(cat, 14, ACC))
			for e in cats[cat]:
				var en: Dictionary = e
				list.add_child(_btn(en.title, func(): txt.text = "[b][font_size=20]%s[/font_size][/b]\n\n%s" % [en.title, en.text]))
		Game.unread = 0
	elif tab == "Blueprints":
		var s := "[b]Fragments[/b]  (scan wreckage to collect blueprints)\n\n"
		for f in Data.FRAGMENTS:
			var n := int(Game.frags.get(f.id, 0)); var names := []
			for u in f.unlocks: names.append(Data.item_name(u))
			var col := "#7dffa0" if n >= f.need else "#ffe080" if n > 0 else "#7aa0b0"
			s += "[color=%s]%s  %d/%d[/color] → %s\n" % [col, f.name, mini(n, f.need), f.need, ", ".join(names)]
		s += "\n[b]Known recipes[/b]\n"
		for r in Data.RECIPES:
			if Game.recipe_unlocked(r): s += Data.item_name(r.id) + "  "
		bp_text.text = s
	elif tab == "Map": map_ctl.queue_redraw()

func _clock() -> String:
	var h := fmod(Game.day * 24.0 + 0.0, 24.0)
	return "%02d:%02d" % [int(h), int(fmod(h, 1.0) * 60)]

func _swap_quick(a: int, b: int) -> void:
	for q in 5:
		if Game.quick[q] == a: Game.quick[q] = b
		elif Game.quick[q] == b: Game.quick[q] = a

## Drag and drop between any two slots.
func drop(from: Slot, to: Slot) -> void:
	var s = from.stack()
	if s == null: return
	if to.quick_i >= 0:
		if from.src == Game.inv and Data.ITEMS[s.id].kind in ["tool", "deploy"]:
			for q in 5:
				if Game.quick[q] == from.idx: Game.quick[q] = null
			Game.quick[to.quick_i] = from.idx
		refresh_slots(); return
	if to.equip_key != "":
		if Data.ITEMS[s.id].get("slot", "") != to.equip_key or from.src == null: Sfx.play("deny"); return
		var old = Game.equip[to.equip_key]; Game.equip[to.equip_key] = s; from.src.slots[from.idx] = old
		from.src.changed.emit(); Sfx.play("pick"); refresh_slots(); return
	if from.equip_key != "":
		var t = to.src.slots[to.idx]
		if t == null: to.src.slots[to.idx] = s; Game.equip[from.equip_key] = null
		elif Data.ITEMS[t.id].get("slot", "") == from.equip_key: to.src.slots[to.idx] = s; Game.equip[from.equip_key] = t
		else: Sfx.play("deny"); return
		to.src.changed.emit(); refresh_slots(); return
	if from.src != null and to.src != null:
		if from.src == Game.inv and to.src == Game.inv: _swap_quick(from.idx, to.idx)
		ItemContainer.move(from.src, from.idx, to.src, to.idx)
		Game.fix_quick(); refresh_slots()

func _transfer(a: ItemContainer, i: int, b: ItemContainer) -> void:
	var s = a.slots[i]
	if s == null: return
	var left := b.add(s.id, s.n, float(s.charge) if s.has("charge") else -1.0)
	if left == s.n: Game.say("No room", "warn"); Sfx.play("deny"); return
	if left == 0: a.slots[i] = null
	else: s.n = left
	a.changed.emit(); Game.fix_quick(); Sfx.play("pick"); refresh_slots()

func slot_click(s: Slot) -> void:
	var st = s.stack()
	if s.quick_i >= 0 and open_win == "pda":
		Game.quick[s.quick_i] = null; refresh_slots(); return
	if st == null: return
	if s.equip_key != "":
		if Game.inv.add(st.id, 1) == 0: Game.equip[s.equip_key] = null; Sfx.play("pick")
		refresh_slots(); return
	if open_win == "container" and container_store != null:
		_transfer(s.src, s.idx, container_store if s.src == Game.inv else Game.inv); return
	var d: Dictionary = Data.ITEMS[st.id]
	match d.kind:
		"food", "drink": Game.player.consume(st.id)
		"equip":
			var old = Game.equip[d.slot]; Game.equip[d.slot] = st; s.src.slots[s.idx] = old; s.src.changed.emit(); Sfx.play("pick"); Game.say("Equipped %s" % d.name, "info")
		"tool", "deploy":
			var q: int = Game.quick.find(s.idx)
			if q >= 0: Game.quick[q] = null
			else:
				var f: int = Game.quick.find(null)
				if f >= 0: Game.quick[f] = s.idx; Game.say("%s → quick slot %d" % [d.name, f + 1], "info")
				else: Game.say("Quick slots full — drag onto a slot to replace", "warn")
		_: Game.say(d.desc, "info")
	refresh_slots()

func slot_alt(s: Slot) -> void:
	var st = s.stack()
	if st == null or s.src == null: return
	if Data.ITEMS[st.id].kind == "story": Game.say("You should keep that.", "warn"); return
	s.src.slots[s.idx] = null; s.src.changed.emit(); Game.fix_quick()
	Game.say("Dropped %s" % Data.item_name(st.id), "info"); Game.ocean.emit_bubbles(Game.player.pos, 8); refresh_slots()

# ---------- containers ----------
func open_container(store: ItemContainer, title: String) -> void:
	container_store = store
	for c in cont_grid.get_children(): c.queue_free()
	for i in store.size: cont_grid.add_child(_slot(store, i))
	(windows.container.get_child(0).get_child(0).get_child(0) as Label).text = title
	if not store.changed.is_connected(refresh_slots): store.changed.connect(refresh_slots)
	_show("container"); refresh_slots()

# ---------- crafting ----------
func open_craft(station: String, ctx = null) -> void:
	craft_station = station; craft_ctx = ctx; craft_sel = {}
	(windows.craft.get_child(0).get_child(0).get_child(0) as Label).text = "Vehicle Cradle" if station == "bay" else "Fabricator"
	_show("craft"); _fill_craft()

func _recipes() -> Array:
	var out := []
	for r in Data.RECIPES:
		if (r.station == "bay") == (craft_station == "bay") and Game.recipe_unlocked(r): out.append(r)
	return out

func _fill_craft() -> void:
	for c in craft_list.get_children(): c.queue_free()
	var cat := ""; var first: Button = null
	for r in _recipes():
		if r.cat != cat: cat = r.cat; craft_list.add_child(_label(cat, 14, ACC))
		var rr: Dictionary = r
		var ok := Game.inv.has_all(r.cost)
		var b := _btn(("● " if ok else "○ ") + Data.item_name(r.id), func(): craft_sel = rr; _fill_detail())
		b.alignment = HORIZONTAL_ALIGNMENT_LEFT
		if not ok: b.add_theme_color_override("font_color", Color(1, 1, 1, 0.5))
		craft_list.add_child(b)
		if first == null: first = b
	if craft_sel.is_empty():
		var rs := _recipes()
		if not rs.is_empty(): craft_sel = rs[0]
	_fill_detail()

func _fill_detail() -> void:
	for c in craft_detail.get_children(): c.queue_free()
	if craft_sel.is_empty(): return
	var r := craft_sel; var vid: String = r.vehicle
	craft_detail.add_child(_label(Data.item_name(r.id), 22, ACC))
	var desc := ""
	if vid != "": desc = Data.DATABANK.get("eq_" + vid, {}).get("text", "")
	else: desc = Data.ITEMS[r.out].desc
	var d := _label(desc, 14); d.autowrap_mode = TextServer.AUTOWRAP_WORD; d.custom_minimum_size.x = 480; craft_detail.add_child(d)
	craft_detail.add_child(_label("Requires:", 15, ACC))
	for k in r.cost:
		var have := Game.inv.count(k); var need: int = r.cost[k]
		craft_detail.add_child(_label("   %s   %d / %d%s" % [Data.item_name(k), have, need, "" if have >= need else "   — missing %d" % (need - have)], 15, Color("7dffa0") if have >= need else Color("ff7a6a")))
	var miss := Game.inv.missing(r.cost)
	var b := _btn("Fabricate  (%.1fs)" % r.time, func(): _start_craft(r), 220)
	b.disabled = not miss.is_empty() or not job.is_empty()
	craft_detail.add_child(b)
	if craft_station == "base": craft_detail.add_child(_label("Uses 3 habitat power", 12, Color(1, 1, 1, 0.6)))
	if craft_station == "wayfarer": craft_detail.add_child(_label("Uses 5 Wayfarer battery", 12, Color(1, 1, 1, 0.6)))

func _start_craft(r: Dictionary) -> void:
	if not job.is_empty(): return
	if craft_station == "base" and not Game.base.draw(craft_ctx, 3.0): Game.say("Not enough habitat power", "warn"); Sfx.play("deny"); return
	if craft_station == "wayfarer":
		var v = Game.veh.by_id(craft_ctx)
		if v == null or v.battery < 5.0: Game.say("Wayfarer battery too low", "warn"); return
		v.battery -= 5.0
	if r.vehicle == "wayfarer" or r.vehicle == "skipper" or r.vehicle == "ardent":
		pass
	if not Game.inv.pay(r.cost): Sfx.play("deny"); return
	job = {"r": r, "t": 0.0, "station": craft_station, "ctx": craft_ctx}; Sfx.play("craft"); _fill_craft()

func _finish_craft() -> void:
	var r: Dictionary = job.r
	if r.vehicle != "": Game.veh.build_vehicle(r.vehicle, int(job.ctx))
	elif Game.inv.add(r.out, r.n) > 0: Game.say("Inventory full — %s dropped" % Data.item_name(r.out), "warn")
	else: Game.auto_quick(r.out); Game.say("Fabricated %s" % Data.item_name(r.out), "item")
	Game.flags["crafted"] = int(Game.flags.get("crafted", 0)) + 1
	Sfx.play("pick"); job = {}
	if open_win == "craft": _fill_craft()

# ---------- upgrades ----------
func open_upgrades(v) -> void:
	upg_v = v; _show("upgrades"); _fill_upgrades()

func _fill_upgrades() -> void:
	for c in upg_box.get_children(): c.queue_free()
	var v = upg_v
	upg_box.add_child(_label("%s — crush depth %d m%s%s" % [v.spec.name, v.crush(), ", armoured" if v.has_mod("mod_armor") else "", ", efficient" if v.has_mod("mod_eff") else ""], 15))
	upg_box.add_child(_label("Module slots (click to remove):", 14, ACC))
	var h := HBoxContainer.new(); upg_box.add_child(h)
	for i in 3:
		var m = v.mods[i]; var ii := i
		h.add_child(_btn(Data.item_name(m) if m != null else "— empty —", func():
			if v.mods[ii] != null and Game.inv.add(v.mods[ii], 1) == 0: v.mods[ii] = null; _fill_upgrades(), 180))
	upg_box.add_child(_label("Modules in inventory (click to install):", 14, ACC))
	var any := false
	for id in ["mod_depth1", "mod_depth2", "mod_armor", "mod_eff"]:
		if Game.inv.count(id) > 0:
			any = true; var mid: String = id
			upg_box.add_child(_btn("%s — %s" % [Data.item_name(id), Data.ITEMS[id].desc], func():
				var f: int = v.mods.find(null)
				if f < 0: Game.say("All module slots are full", "warn"); return
				if v.mods.has(mid): Game.say("Already installed", "warn"); return
				Game.inv.remove(mid, 1); v.mods[f] = mid; Sfx.play("build"); _fill_upgrades()))
	if not any: upg_box.add_child(_label("None. Fabricate modules at a fabricator.", 13, Color(1, 1, 1, 0.5)))
	upg_box.add_child(_btn("Replace power cell (%d%%)" % int(100 * v.battery / v.max_battery()), func(): Game.veh.swap_cell(v); _fill_upgrades()))

# ---------- build menu ----------
func open_build_menu() -> void:
	if Game.held_id() != "builder": Game.say("Hold the Habitat Builder to choose a piece", "warn"); return
	for c in build_grid.get_children(): c.queue_free()
	for p in Data.PIECES:
		if p.get("locked", false) and not Game.unlocked.has("p_" + p.id): continue
		var pid: String = p.id; var cost := []
		for k in p.cost: cost.append("%d %s" % [p.cost[k], Data.item_name(k)])
		var ok := Game.inv.has_all(p.cost)
		var b := _btn("%s\n%s" % [p.name, ", ".join(cost)], func(): Game.flags["_build"] = pid; Game.flags["_rot"] = 0; close_all(); Game.say("Placing %s" % p.name, "info"), 280)
		b.tooltip_text = p.desc; b.alignment = HORIZONTAL_ALIGNMENT_LEFT
		if not ok: b.add_theme_color_override("font_color", Color(1, 0.6, 0.55))
		build_grid.add_child(b)
	_show("build")

# ---------- logs, settings, slots ----------
func open_log(id: String) -> void:
	var e: Dictionary = Data.DATABANK.get(id, {})
	log_view.text = "[b][font_size=20]%s[/font_size][/b]\n\n%s" % [e.get("title", id), e.get("text", "")]
	_show("log")

func open_slots(mode: String) -> void:
	slot_mode = mode
	(windows.slots.get_child(0).get_child(0).get_child(0) as Label).text = "Save game" if mode == "save" else "Load game"
	for c in slot_box.get_children(): c.queue_free()
	var metas := Game.list_saves()
	for i in Game.SLOTS.size():
		var slot: String = Game.SLOTS[i]; var m = metas[i]
		if mode == "save" and slot == "auto": continue
		var desc := "empty"
		if m != null: desc = "Day %d · %s · %s" % [int(m.get("day", 1)), m.get("biome", "?"), Time.get_datetime_string_from_unix_time(int(m.saved_at)).replace("T", " ")]
		var name := "Autosave" if slot == "auto" else "Slot " + slot
		var b := _btn("%s — %s" % [name, desc], func():
			if slot_mode == "save":
				if Game.main.save_game(slot): Game.say("Saved to %s" % name, "info")
				else: Game.say("Save failed — previous save kept", "warn")
				open_slots("save")
			elif m != null: Game.main.load_game(slot), 480)
		b.disabled = mode == "load" and m == null
		slot_box.add_child(b)
	slot_box.add_child(_label("Each save keeps a backup copy; a failed write never replaces a good save.", 12, Color(1, 1, 1, 0.5)))
	_show("slots")

func open_settings(back: String) -> void:
	settings_back = back
	for c in settings_box.get_children(): c.queue_free()
	var S := Game.settings
	for row in [["master", "Master volume", 0.0, 1.0], ["sfx", "Effects volume", 0.0, 1.0], ["amb", "Ambience volume", 0.0, 1.0], ["sens", "Mouse sensitivity", 0.2, 3.0], ["pad_sens", "Controller look speed", 0.2, 3.0], ["fov", "Field of view", 60.0, 100.0]]:
		var h := HBoxContainer.new(); settings_box.add_child(h)
		var l := _label(row[1], 14); l.custom_minimum_size.x = 200; h.add_child(l)
		var sl := HSlider.new(); sl.min_value = row[2]; sl.max_value = row[3]; sl.step = 0.01 if row[3] <= 3.0 else 1.0; sl.value = float(S[row[0]]); sl.custom_minimum_size.x = 240; sl.focus_mode = Control.FOCUS_ALL; h.add_child(sl)
		var key: String = row[0]; var val := _label("%.2f" % S[key], 13); h.add_child(val)
		sl.value_changed.connect(func(x): S[key] = x; val.text = "%.2f" % x; Game.main.apply_settings())
	for row in [["invert_y", "Invert look Y"], ["show_fps", "Show FPS"]]:
		var cb := CheckBox.new(); cb.text = row[1]; cb.button_pressed = bool(S[row[0]]); var key: String = row[0]
		cb.toggled.connect(func(x): S[key] = x; Game.main.apply_settings()); settings_box.add_child(cb)
	var h2 := HBoxContainer.new(); settings_box.add_child(h2); h2.add_child(_label("Graphics quality", 14))
	var ob := OptionButton.new()
	for q in ["auto", "low", "medium", "high"]: ob.add_item(q)
	ob.selected = ["auto", "low", "medium", "high"].find(S.quality)
	ob.item_selected.connect(func(i): S.quality = ["auto", "low", "medium", "high"][i]; Game.main.apply_settings()); h2.add_child(ob)
	settings_box.add_child(_btn("Done", func(): close_all()))
	_show("settings")

# ---------- events ----------
func flash() -> void: flash_rect.color.a = 0.35

func fade(text: String) -> void:
	fade_rect.color.a = 1.0; fade_lbl.text = text

func death(src: String) -> void:
	Sfx.play("hurt")
	death_lbl.text = "[font_size=22]You died.[/font_size]\n\nCause: [color=#ff8a7a]%s[/color]\n\nYou will wake in your last safe place. Some raw resources will be lost." % src
	_show("death")

func ending() -> void:
	end_text.text = "[font_size=22]%s[/font_size]\n\n%s\n\n[color=#7aa0b0]Deep Vesper — an original game. Thank you for playing. The ocean is still yours to explore; your save continues from here.[/color]" % [Data.DATABANK.log_ending.title, Data.DATABANK.log_ending.text]
	_show("ending")

func _toast(msg: String, kind: String) -> void:
	var col: Color = {"warn": Color("ff9a7a"), "story": Color("ffe08a"), "item": Color("a8f0c8")}.get(kind, Color("dff6ff"))
	for c in toasts.get_children():
		if c.text == msg: c.set_meta("t", 4.0); return
	var l := _label(msg, 15, col); l.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT; l.autowrap_mode = TextServer.AUTOWRAP_WORD; l.set_meta("t", 4.5 if kind != "story" else 7.0)
	toasts.add_child(l)
	while toasts.get_child_count() > 6: toasts.get_child(0).free()

func _banner(text: String) -> void:
	banner_lbl.text = text; banner_lbl.set_meta("t", 3.5)

# ---------- per-frame ----------
func _process(dt: float) -> void:
	flash_rect.color.a = maxf(0.0, flash_rect.color.a - dt * 1.2)
	if fade_rect.color.a > 0.0: fade_rect.color.a = maxf(0.0, fade_rect.color.a - dt * 0.4); fade_lbl.modulate.a = fade_rect.color.a
	for c in toasts.get_children():
		var t: float = c.get_meta("t") - dt; c.set_meta("t", t); c.modulate.a = clampf(t, 0.0, 1.0)
		if t <= 0.0: c.queue_free()
	if banner_lbl.has_meta("t"):
		var t: float = banner_lbl.get_meta("t") - dt; banner_lbl.set_meta("t", t); banner_lbl.add_theme_color_override("font_color", Color(1, 1, 1, clampf(t, 0.0, 1.0)))
	if not job.is_empty() and not get_tree().paused:
		job.t += dt; craft_bar.value = job.t / float(job.r.time)
		if job.t >= float(job.r.time): _finish_craft(); craft_bar.value = 0.0
	if open_win == "pda" and pda_tabs.get_current_tab_control().name == "Map": map_ctl.queue_redraw()

func update_hud(prompt: String, hint: String, scan: float, info: String) -> void:
	var P = Game.player
	_bar("hp", P.hp, 100.0); _bar("o2", P.o2, P.max_o2()); _bar("food", P.food, 100.0); _bar("water", P.water, 100.0)
	(bars.o2[1] as Label).text = "%ds" % int(P.o2)
	var low: bool = P.o2 < 12.0 and fmod(Game.time, 0.6) < 0.3
	bars.o2[0].modulate = Color(1, 0.4, 0.4) if low else Color.WHITE
	lbl_depth.text = "Depth %d m   ·   %d °C   ·   %s%s" % [P.depth(), P.temp, _clock(), "   ·   %d unread" % Game.unread if Game.unread > 0 else ""]
	var b := World.biome_at(P.vehicle.pos if P.vehicle else P.pos)
	lbl_biome.text = (P.interior.title if P.interior else b.name)
	lbl_obj.text = "> " + Game.main.objective()
	lbl_info.text = info
	lbl_prompt.text = prompt; lbl_hint.text = hint
	scan_bar.visible = scan >= 0.0; scan_bar.value = maxf(scan, 0.0)
	lbl_fps.visible = Game.settings.show_fps; lbl_fps.text = "%d fps" % Engine.get_frames_per_second()
	for s in quick_slots: s.selected = Game.held == s.quick_i; s.refresh()
	compass.queue_redraw()

func _bar(k: String, v: float, mx: float) -> void:
	var b: ProgressBar = bars[k][0]; b.max_value = mx; b.value = v; (bars[k][1] as Label).text = str(int(v))

func _draw_compass() -> void:
	var c := compass; var w := c.size.x; var P = Game.player
	if P == null or not is_instance_valid(Game.ents) or Game.main != get_parent(): return
	c.draw_rect(Rect2(Vector2.ZERO, c.size), Color(0, 0.05, 0.08, 0.45))
	var f := c.get_theme_default_font()
	var yaw: float = P.yaw
	var head := fposmod(-yaw, TAU) # 0 = north (-z), clockwise
	for i in 24:
		var a := i * TAU / 24.0; var d := wrapf(a - head, -PI, PI)
		if absf(d) > 1.2: continue
		var x := w / 2 + d / 1.2 * w / 2
		var lab: String = ["N", "", "", "NE", "", "", "E", "", "", "SE", "", "", "S", "", "", "SW", "", "", "W", "", "", "NW", "", ""][i]
		c.draw_line(Vector2(x, 0), Vector2(x, 8 if lab == "" else 12), Color(1, 1, 1, 0.5))
		if lab != "": c.draw_string(f, Vector2(x - 10, 28), lab, HORIZONTAL_ALIGNMENT_CENTER, 20, 13, Color.WHITE)
	var pp: Vector3 = P.vehicle.pos if P.vehicle else P.pos
	for mk in Game.ents.markers:
		if not mk.visible.call(): continue
		var mp: Vector3 = Game.ents.marker_pos(mk); var dv := mp - pp
		var a := atan2(dv.x, -dv.z); var d := wrapf(a - head, -PI, PI)
		if absf(d) > 1.2: continue
		var x := w / 2 + d / 1.2 * w / 2
		c.draw_circle(Vector2(x, 18), 5, mk.color)
		c.draw_string(f, Vector2(x - 60, 48), "%s %dm" % [mk.name, int(dv.length())], HORIZONTAL_ALIGNMENT_CENTER, 120, 11, mk.color)
	c.draw_line(Vector2(w / 2, 0), Vector2(w / 2, c.size.y), ACC, 2.0)

func _draw_map() -> void:
	if not is_instance_valid(Game.ents) or Game.main != get_parent(): return
	var c := map_ctl; var sz := c.size; var ctr := sz / 2; var k: float = minf(sz.x, sz.y) * 0.47 / World.WORLD_R
	var f := c.get_theme_default_font()
	c.draw_circle(ctr, World.WORLD_R * k, Color(0.03, 0.1, 0.16))
	for b in World.BIOMES:
		var p := ctr + Vector2(b.x, b.z) * k
		c.draw_circle(p, 230 * k, Color(b.fog, 0.45))
		c.draw_string(f, p + Vector2(-80, 4), b.name, HORIZONTAL_ALIGNMENT_CENTER, 160, 13, Color(1, 1, 1, 0.8))
	c.draw_arc(ctr, World.WORLD_R * k, 0, TAU, 64, Color(1, 0.3, 0.3, 0.6), 2.0)
	c.draw_string(f, ctr + Vector2(-80, -World.WORLD_R * k - 6), "Rimward Drop", HORIZONTAL_ALIGNMENT_CENTER, 160, 12, Color(1, 0.5, 0.5))
	for mk in Game.ents.markers:
		if not mk.visible.call(): continue
		var mp: Vector3 = Game.ents.marker_pos(mk); var p := ctr + Vector2(mp.x, mp.z) * k
		c.draw_circle(p, 5, mk.color); c.draw_string(f, p + Vector2(8, 4), mk.name, HORIZONTAL_ALIGNMENT_LEFT, -1, 12, mk.color)
	for v in Game.veh.list:
		var p := ctr + Vector2(v.pos.x, v.pos.z) * k; c.draw_rect(Rect2(p - Vector2(3, 3), Vector2(6, 6)), Color("ffd060"))
	for cc in Game.base.cells:
		var w: Vector3 = Game.base.world_of(cc); c.draw_rect(Rect2(ctr + Vector2(w.x, w.z) * k - Vector2(2, 2), Vector2(4, 4)), Color("a0ffc0"))
	var P = Game.player; var pp: Vector3 = P.vehicle.pos if P.vehicle else P.pos
	var p0 := ctr + Vector2(pp.x, pp.z) * k; var dir := Vector2(-sin(P.yaw), -cos(P.yaw))
	c.draw_colored_polygon(PackedVector2Array([p0 + dir * 10, p0 + dir.orthogonal() * 5 - dir * 5, p0 - dir.orthogonal() * 5 - dir * 5]), Color.WHITE)
	c.draw_string(f, Vector2(10, sz.y - 10), "North is up. Markers appear as you discover sites.", HORIZONTAL_ALIGNMENT_LEFT, -1, 12, Color(1, 1, 1, 0.5))
