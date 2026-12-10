class_name ItemContainer
extends RefCounted
## Slot container with stacks. Each slot is null or {"id", "n", "charge"?}.

signal changed

var size: int
var title: String
var slots: Array = []

func _init(n := 16, t := "Container") -> void:
	size = n; title = t; slots.resize(n); slots.fill(null)

func count(id: String) -> int:
	var c := 0
	for s in slots:
		if s != null and s.id == id: c += s.n
	return c

## Adds items; returns how many did not fit.
func add(id: String, n := 1, charge := -1.0) -> int:
	if not Data.ITEMS.has(id): return n
	var mx: int = Data.ITEMS[id].stack
	if charge < 0.0:
		for s in slots:
			if s != null and s.id == id and s.n < mx and not s.has("charge"):
				var k := mini(mx - s.n, n); s.n += k; n -= k
				if n == 0: changed.emit(); return 0
	for i in size:
		if n <= 0: break
		if slots[i] == null:
			var k := mini(mx, n)
			var st := {"id": id, "n": k}
			if charge >= 0.0: st.charge = charge
			elif Data.ITEMS[id].kind == "tool": st.charge = 100.0
			slots[i] = st; n -= k
	changed.emit()
	return n

func can_add(id: String, n := 1) -> bool:
	var mx: int = Data.ITEMS[id].stack; var room := 0
	for s in slots:
		if s == null: room += mx
		elif s.id == id: room += mx - s.n
	return room >= n

func remove(id: String, n := 1) -> bool:
	if count(id) < n: return false
	for i in range(size - 1, -1, -1):
		if n <= 0: break
		var s = slots[i]
		if s != null and s.id == id:
			var k := mini(s.n, n); s.n -= k; n -= k
			if s.n <= 0: slots[i] = null
	changed.emit()
	return true

func free_slots() -> int:
	return slots.count(null)

func has_all(cost: Dictionary) -> bool:
	for k in cost:
		if count(k) < cost[k]: return false
	return true

func missing(cost: Dictionary) -> Array:
	var out := []
	for k in cost:
		var h := count(k)
		if h < cost[k]: out.append({"id": k, "need": cost[k], "have": h})
	return out

func pay(cost: Dictionary) -> bool:
	if not has_all(cost): return false
	for k in cost: remove(k, cost[k])
	return true

static func move(a: ItemContainer, ai: int, b: ItemContainer, bi: int) -> void:
	var s = a.slots[ai]
	if s == null or (a == b and ai == bi): return
	var t = b.slots[bi]
	if t != null and t.id == s.id and not s.has("charge") and not t.has("charge"):
		var mx: int = Data.ITEMS[s.id].stack; var k := mini(mx - t.n, s.n)
		t.n += k; s.n -= k
		if s.n <= 0: a.slots[ai] = null
	else:
		b.slots[bi] = s; a.slots[ai] = t
	a.changed.emit()
	if b != a: b.changed.emit()

func to_data() -> Array:
	return slots.duplicate(true)

func load_data(arr: Array) -> void:
	slots.resize(size); slots.fill(null)
	for i in mini(arr.size(), size):
		var s = arr[i]
		if s is Dictionary and Data.ITEMS.has(s.get("id", "")):
			var st := {"id": s.id, "n": int(s.n)}
			if s.has("charge"): st.charge = float(s.charge)
			slots[i] = st
	changed.emit()
