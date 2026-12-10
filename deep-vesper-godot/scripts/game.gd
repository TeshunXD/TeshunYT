extends Node
## Global game state: time of day, flags, player inventory/equipment, unlocks, story progress,
## versioned save slots with backups, settings, and the input map.

signal toast(msg: String, kind: String)
signal banner(text: String)
signal log_opened(id: String)

const SAVE_VERSION := 2
const DAY_LEN := 1200.0
const SLOTS := ["1", "2", "3", "auto"]

var time := 0.0
var day := 0.3
var flags := {}
var inv := ItemContainer.new(40, "Inventory")
var equip := {"head": null, "body": null, "tank": null, "feet": null}
var quick: Array = [null, null, null, null, null] # indices into inv.slots
var held := -1
var unlocked := {}
var logs := {}
var db := {}
var frags := {}
var story_t := 0.0
var unread := 0
var settings := {"master": 0.8, "sfx": 0.9, "amb": 0.7, "sens": 1.0, "pad_sens": 1.0, "invert_y": false, "fov": 75.0, "quality": "auto", "show_fps": false}

# runtime references, set by main
var main: Node3D
var player
var ents
var crit
var base
var veh
var ocean
var ui

func _ready() -> void:
	_setup_input()
	load_settings()

func reset() -> void:
	time = 0.0; day = 0.3; flags = {}; equip = {"head": null, "body": null, "tank": null, "feet": null}
	quick = [null, null, null, null, null]; held = -1; unlocked = {}; logs = {}; db = {}; frags = {}; story_t = 0.0; unread = 0
	inv.load_data([])

func say(msg: String, kind := "info") -> void: toast.emit(msg, kind)

# ---------- inventory helpers ----------
func held_stack():
	if held < 0: return null
	var qi = quick[held]
	return inv.slots[qi] if qi != null else null

func held_id() -> String:
	var s = held_stack()
	return s.id if s != null else ""

func auto_quick(id: String) -> void:
	if not Data.ITEMS.get(id, {}).get("kind", "") in ["tool", "deploy"]: return
	for i in inv.size:
		var s = inv.slots[i]
		if s != null and s.id == id:
			if quick.has(i): return
			var q := quick.find(null)
			if q >= 0: quick[q] = i
			return

func fix_quick() -> void:
	for q in quick.size():
		var i = quick[q]
		if i != null and (inv.slots[i] == null or not Data.ITEMS[inv.slots[i].id].kind in ["tool", "deploy"]): quick[q] = null

func give(id: String, n := 1) -> bool:
	var left := inv.add(id, n)
	if left > 0:
		say("Inventory full — %s lost" % Data.item_name(id), "warn"); return false
	auto_quick(id); say("+%d %s" % [n, Data.item_name(id)], "item"); Sfx.play("pick")
	return true

func is_unlocked(id: String) -> bool: return unlocked.has(id)

func recipe_unlocked(r: Dictionary) -> bool: return not r.locked or unlocked.has(r.id)

# ---------- story ----------
func unlock_log(id: String) -> void:
	if logs.has(id): return
	logs[id] = true; db["log_" + id] = true; unread += 1
	say("Log added: %s" % Data.DATABANK.get("log_" + id, {}).get("title", id), "story"); Sfx.play("ping")

func add_db(id: String) -> bool:
	if not Data.DATABANK.has(id) or db.has(id): return false
	db[id] = true; unread += 1
	say("Databank: %s" % Data.DATABANK[id].title, "info")
	return true

func scan_fragment(fid: String) -> bool:
	var f := Data.fragment(fid)
	frags[fid] = int(frags.get(fid, 0)) + 1
	if frags[fid] >= f.need: unlock_fragment(f); return true
	say("%s: %d/%d scanned" % [f.name, frags[fid], f.need], "info")
	return false

func unlock_fragment(f: Dictionary) -> void:
	var names := []
	for u in f.unlocks:
		unlocked[u] = true; names.append(Data.item_name(u))
	frags[f.id] = f.need
	say("Blueprint acquired: " + ", ".join(names), "story"); Sfx.play("chord")

func complete_partial() -> bool:
	for f in Data.FRAGMENTS:
		var n := int(frags.get(f.id, 0))
		if n > 0 and n < f.need:
			unlock_fragment(f); return true
	return false

# ---------- saves ----------
func _path(slot: String) -> String: return "user://save_%s.json" % slot

func list_saves() -> Array:
	var out := []
	for s in SLOTS:
		var d = _read_file(_path(s))
		out.append(d.get("meta") if d is Dictionary else null)
	return out

func _read_file(p: String):
	if not FileAccess.file_exists(p): return null
	var f := FileAccess.open(p, FileAccess.READ)
	if f == null: return null
	var d = JSON.parse_string(f.get_as_text())
	return d if d is Dictionary else null

## Writes a slot. The previous file is copied to .bak first, and restored if the new write fails verification.
func write_save(slot: String, data: Dictionary, meta: Dictionary) -> bool:
	var p := _path(slot); var bak := p + ".bak"
	var had := FileAccess.file_exists(p)
	if had: DirAccess.copy_absolute(ProjectSettings.globalize_path(p), ProjectSettings.globalize_path(bak))
	meta.version = SAVE_VERSION; meta.saved_at = Time.get_unix_time_from_system(); meta.slot = slot
	var txt := JSON.stringify({"version": SAVE_VERSION, "meta": meta, "data": data})
	var f := FileAccess.open(p, FileAccess.WRITE)
	if f == null:
		return false
	f.store_string(txt); f.close()
	var check = _read_file(p)
	if check == null:
		if had: DirAccess.copy_absolute(ProjectSettings.globalize_path(bak), ProjectSettings.globalize_path(p))
		return false
	return true

func read_save(slot: String):
	for p in [_path(slot), _path(slot) + ".bak"]:
		var d = _read_file(p)
		if d != null: return _migrate(d)
	return null

func latest_slot() -> String:
	var best := ""; var bt := -1.0
	for m in list_saves():
		if m != null and float(m.saved_at) > bt: bt = float(m.saved_at); best = m.slot
	return best

func _migrate(d: Dictionary) -> Dictionary:
	var v := int(d.get("version", 1))
	if v < 2:
		d.data["vehicles"] = d.data.get("vehicles", {"list": [], "cradles": []}); v = 2
	d.version = v
	return d

func state_data() -> Dictionary:
	var f := {}
	for k in flags:
		if not String(k).begins_with("_"): f[k] = flags[k]
	return {"time": time, "day": day, "flags": f, "inv": inv.to_data(), "equip": equip.duplicate(true), "quick": quick.duplicate(), "held": held,
		"unlocked": unlocked.keys(), "logs": logs.keys(), "db": db.keys(), "frags": frags.duplicate(), "story_t": story_t}

func load_state(d: Dictionary) -> void:
	time = float(d.time); day = float(d.day); flags = d.get("flags", {})
	inv.load_data(d.get("inv", []))
	equip = {"head": null, "body": null, "tank": null, "feet": null}
	for k in d.get("equip", {}):
		var s = d.equip[k]
		if s is Dictionary and Data.ITEMS.has(s.get("id", "")): equip[k] = s
	quick = [null, null, null, null, null]
	var q: Array = d.get("quick", [])
	for i in mini(5, q.size()): quick[i] = null if q[i] == null else int(q[i])
	held = int(d.get("held", -1)); fix_quick()
	unlocked = {}; for u in d.get("unlocked", []): unlocked[u] = true
	logs = {}; for u in d.get("logs", []): logs[u] = true
	db = {}; for u in d.get("db", []): db[u] = true
	frags = d.get("frags", {}); story_t = float(d.get("story_t", 0.0))

# ---------- settings ----------
func load_settings() -> void:
	var d = _read_file("user://settings.json")
	if d is Dictionary: settings.merge(d, true)

func save_settings() -> void:
	var f := FileAccess.open("user://settings.json", FileAccess.WRITE)
	if f: f.store_string(JSON.stringify(settings))

# ---------- input map (keyboard + controller) ----------
func _key(action: String, keys: Array, pads := [], mouse := -1) -> void:
	if not InputMap.has_action(action): InputMap.add_action(action, 0.2)
	for k in keys:
		var e := InputEventKey.new(); e.physical_keycode = k; InputMap.action_add_event(action, e)
	for b in pads:
		var e := InputEventJoypadButton.new(); e.button_index = b; InputMap.action_add_event(action, e)
	if mouse >= 0:
		var e := InputEventMouseButton.new(); e.button_index = mouse; InputMap.action_add_event(action, e)

func _axis(action: String, axis: int, dir: float) -> void:
	var e := InputEventJoypadMotion.new(); e.axis = axis; e.axis_value = dir; InputMap.action_add_event(action, e)

func _setup_input() -> void:
	_key("move_f", [KEY_W]); _axis("move_f", JOY_AXIS_LEFT_Y, -1.0)
	_key("move_b", [KEY_S]); _axis("move_b", JOY_AXIS_LEFT_Y, 1.0)
	_key("move_l", [KEY_A]); _axis("move_l", JOY_AXIS_LEFT_X, -1.0)
	_key("move_r", [KEY_D]); _axis("move_r", JOY_AXIS_LEFT_X, 1.0)
	_key("look_l", []); _axis("look_l", JOY_AXIS_RIGHT_X, -1.0)
	_key("look_r", []); _axis("look_r", JOY_AXIS_RIGHT_X, 1.0)
	_key("look_u", []); _axis("look_u", JOY_AXIS_RIGHT_Y, -1.0)
	_key("look_d", []); _axis("look_d", JOY_AXIS_RIGHT_Y, 1.0)
	_key("up", [KEY_SPACE], [JOY_BUTTON_A]); _key("down", [KEY_C, KEY_CTRL], [JOY_BUTTON_B])
	_key("sprint", [KEY_SHIFT], [JOY_BUTTON_LEFT_STICK])
	_key("use", [], [], MOUSE_BUTTON_LEFT); _axis("use", JOY_AXIS_TRIGGER_RIGHT, 1.0)
	_key("alt", [], [], MOUSE_BUTTON_RIGHT); _axis("alt", JOY_AXIS_TRIGGER_LEFT, 1.0)
	_key("interact", [KEY_E], [JOY_BUTTON_X])
	_key("pda", [KEY_TAB], [JOY_BUTTON_Y])
	_key("pause", [KEY_ESCAPE], [JOY_BUTTON_START])
	_key("light", [KEY_F], [JOY_BUTTON_DPAD_UP])
	_key("build_menu", [KEY_B], [JOY_BUTTON_BACK])
	_key("rotate", [KEY_R], [JOY_BUTTON_DPAD_DOWN])
	_key("deconstruct", [KEY_Q], [JOY_BUTTON_RIGHT_STICK])
	_key("upgrades", [KEY_U], [JOY_BUTTON_DPAD_RIGHT])
	_key("next_tool", [], [JOY_BUTTON_RIGHT_SHOULDER]); _key("prev_tool", [], [JOY_BUTTON_LEFT_SHOULDER])
	for i in 5: _key("slot_%d" % (i + 1), [KEY_1 + i])
