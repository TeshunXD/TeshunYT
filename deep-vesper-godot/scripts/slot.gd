class_name Slot
extends Button
## One inventory cell. Shows an item icon (colour tile + glyph), stack count and tool charge.
## Supports mouse drag-and-drop and click/controller-accept actions; the UI decides what they do.

var src = null          # ItemContainer, or null for equipment / quick slots
var idx := -1
var equip_key := ""     # "head" | "body" | "tank" | "feet"
var quick_i := -1       # quick-bar index
var ui
var hint := ""
var selected := false

func _init() -> void:
	custom_minimum_size = Vector2(56, 56); focus_mode = Control.FOCUS_ALL; flat = true
	mouse_filter = Control.MOUSE_FILTER_STOP

func stack():
	if src != null: return src.slots[idx]
	if equip_key != "": return Game.equip[equip_key]
	if quick_i >= 0:
		var qi = Game.quick[quick_i]
		return Game.inv.slots[qi] if qi != null else null
	return null

func refresh() -> void:
	var s = stack()
	tooltip_text = ("%s\n%s" % [Data.ITEMS[s.id].name, Data.ITEMS[s.id].desc]) if s != null else hint
	queue_redraw()

func _draw() -> void:
	var r := Rect2(Vector2(2, 2), size - Vector2(4, 4))
	var foc := has_focus() or is_hovered()
	draw_rect(r, Color(0.05, 0.12, 0.17, 0.92))
	draw_rect(r, Color(0.35, 0.85, 1.0, 0.9 if foc or selected else 0.25), false, 2.0 if foc or selected else 1.0)
	var s = stack(); var f := get_theme_default_font()
	if s == null:
		if hint != "": draw_string(f, Vector2(4, size.y / 2 + 5), hint, HORIZONTAL_ALIGNMENT_CENTER, size.x - 8, 11, Color(1, 1, 1, 0.3))
		return
	var d: Dictionary = Data.ITEMS[s.id]; var c: Color = d.color
	var tile := Rect2(Vector2(8, 8), size - Vector2(16, 16))
	draw_rect(tile, Color(c, 0.35)); draw_rect(tile, c, false, 2.0)
	draw_string(f, Vector2(8, size.y / 2 + 6), d.glyph, HORIZONTAL_ALIGNMENT_CENTER, size.x - 16, 17, Color.WHITE)
	if s.n > 1: draw_string(f, Vector2(4, size.y - 6), str(s.n), HORIZONTAL_ALIGNMENT_RIGHT, size.x - 8, 12, Color("ffe080"))
	if s.has("charge"):
		var k: float = clampf(s.charge / 100.0, 0.0, 1.0)
		draw_rect(Rect2(Vector2(8, size.y - 8), Vector2((size.x - 16) * k, 3)), Color("40ff90") if k > 0.25 else Color("ff5040"))

func _get_drag_data(_p: Vector2):
	if stack() == null: return null
	var s = stack(); var l := Label.new(); l.text = Data.ITEMS[s.id].glyph
	l.add_theme_font_size_override("font_size", 22); set_drag_preview(l)
	return {"slot": self}

func _can_drop_data(_p: Vector2, d) -> bool: return d is Dictionary and d.has("slot") and d.slot != self

func _drop_data(_p: Vector2, d) -> void: ui.drop(d.slot, self)
