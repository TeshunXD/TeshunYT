extends Node
## The ocean of Calyx: biomes, baked seafloor heightfield, cave tunnels (Glassstone Caverns), and the
## collision/ray queries every system shares. Surface is y = 0; the world is about ±1000 m.

const SIZE := 2200.0
const HALF := 1100.0
const RES := 5.0
const N := 441 # SIZE / RES + 1
const WORLD_R := 980.0
const SIG := 230.0
const CAVE_R := 9.0
const ENT_R := 16.0

var BIOMES := [
	{"id": "sunlit", "name": "Sunlit Expanse", "x": 0.0, "z": 0.0, "depth": -20.0, "fog": Color("2bb3c4"), "fog_deep": Color("13697d"), "density": 0.011, "floor": Color("d8c79a"), "floor2": Color("8fbf9a"), "blurb": "Warm shallows of pale sand and coral. Light reaches the floor here and life crowds toward it."},
	{"id": "kelp", "name": "Kelp Maze", "x": -380.0, "z": 130.0, "depth": -48.0, "fog": Color("2f8a6a"), "fog_deep": Color("13463a"), "density": 0.02, "floor": Color("5a6b3a"), "floor2": Color("3d4f2b"), "blurb": "Towering amber kelp forms corridors and dead ends. Something uses the shadows between the stalks."},
	{"id": "reefs", "name": "Forgotten Reefs", "x": 430.0, "z": 60.0, "depth": -64.0, "fog": Color("3b7fa8"), "fog_deep": Color("1b3b5e"), "density": 0.014, "floor": Color("9a8f86"), "floor2": Color("6f7a8c"), "blurb": "Bleached reef shelves wrapped around carved stone. Someone built here, long before any human ship arrived."},
	{"id": "crimson", "name": "Crimson Shelf", "x": 40.0, "z": -430.0, "depth": -112.0, "fog": Color("5a2a3a"), "fog_deep": Color("2a0f1c"), "density": 0.018, "floor": Color("5c3a3a"), "floor2": Color("8a3a3a"), "blurb": "A stepped plateau carpeted in red frond-weed. Iron-rich water stains everything rust."},
	{"id": "thermal", "name": "Thermal Basin", "x": 380.0, "z": 440.0, "depth": -225.0, "fog": Color("4a2f1a"), "fog_deep": Color("1f120a"), "density": 0.022, "floor": Color("2b2622"), "floor2": Color("6b3a1a"), "blurb": "Black rock split by glowing vents. The water shimmers with heat; minerals crust every chimney."},
	{"id": "trench", "name": "Abyssal Trench", "x": -230.0, "z": 560.0, "depth": -430.0, "fog": Color("0a1530"), "fog_deep": Color("02040b"), "density": 0.03, "floor": Color("1a1d26"), "floor2": Color("283048"), "blurb": "A cut in the world. Sunlight has never reached the floor. Listen before you descend."},
]
var CAVERNS := {"id": "caverns", "name": "Glassstone Caverns", "fog": Color("203a5a"), "fog_deep": Color("0b1628"), "density": 0.035, "blurb": "Tunnels beneath the Crimson Shelf lined with growing crystal that hums when touched by light."}
var RIM := {"id": "rim", "name": "The Rimward Drop", "fog": Color("06101e"), "fog_deep": Color("010203"), "density": 0.04, "blurb": "The edge of the shelf. The floor falls away into black. Nothing small lives out here."}

var H := PackedFloat32Array()
var B := PackedByteArray()
var HOLE := PackedByteArray()
var COL := PackedColorArray()
var ENTRANCES := [Vector2(-60, -395), Vector2(175, -370), Vector2(245, -575)]
var entrance_tops: Array = [] # Vector3
var cave_curves: Array = [] # Curve3D
var cave_pts := PackedVector3Array()
var cave_grid := {}
var solids := {}
var baked := false

var n2 := FastNoiseLite.new()
var n3 := FastNoiseLite.new()

func _init() -> void:
	for n in [n2, n3]:
		n.noise_type = FastNoiseLite.TYPE_VALUE_CUBIC
		n.seed = 1337
		n.frequency = 1.0
		n.fractal_type = FastNoiseLite.FRACTAL_FBM
	n2.fractal_octaves = 2
	n3.fractal_octaves = 3

func fbm2(x: float, z: float) -> float: return n2.get_noise_2d(x, z)
func fbm3(x: float, z: float) -> float: return n3.get_noise_2d(x, z)

func weights(x: float, z: float) -> PackedFloat32Array:
	var wx := x + fbm2(x / 300.0, z / 300.0) * 90.0
	var wz := z + fbm2(x / 300.0 + 7.0, z / 300.0) * 90.0
	var w := PackedFloat32Array(); w.resize(BIOMES.size())
	var s := 1e-6
	for i in BIOMES.size():
		var b: Dictionary = BIOMES[i]
		var v := exp(-((wx - b.x) ** 2 + (wz - b.z) ** 2) / (SIG * SIG))
		w[i] = v; s += v
	for i in w.size(): w[i] /= s
	return w

func raw_height(x: float, z: float, w: PackedFloat32Array) -> float:
	var h := 0.0
	for i in BIOMES.size():
		if w[i] < 0.002: continue
		var b: Dictionary = BIOMES[i]
		var d: float = b.depth
		match b.id:
			"sunlit": d += fbm3(x / 60.0, z / 60.0) * 5.0 + maxf(0.0, fbm2(x / 25.0, z / 25.0)) * 9.0
			"kelp": d += absf(fbm3(x / 70.0, z / 70.0)) * 18.0 - 6.0
			"reefs": d += roundf(fbm3(x / 90.0, z / 90.0) * 4.0) * 6.0 + fbm2(x / 20.0, z / 20.0) * 3.0
			"crimson": d += roundf(fbm3(x / 110.0, z / 110.0) * 5.0) * 9.0 + fbm2(x / 18.0, z / 18.0) * 2.0
			"thermal": d += -absf(fbm3(x / 50.0, z / 50.0)) * 40.0 + 15.0
			"trench": d += fbm3(x / 80.0, z / 80.0) * 35.0
		h += d * w[i]
	var r := Vector2(x, z * 0.95).length()
	var rim := clampf((r - 820.0) / 140.0, 0.0, 1.0)
	h = lerpf(h, -700.0 + fbm2(x / 100.0, z / 100.0) * 40.0, rim * rim)
	var tz := absf((z - 560.0) - (x + 230.0) * 0.35)
	var trench := clampf(1.0 - tz / 90.0, 0.0, 1.0) * clampf(1.0 - Vector2(x + 230.0, z - 560.0).length() / 380.0, 0.0, 1.0)
	h -= trench * trench * 160.0
	return minf(h, -6.0)

func bake() -> void:
	H.resize(N * N); B.resize(N * N); HOLE.resize(N * N); COL.resize(N * N); HOLE.fill(0)
	var ent := []
	for e in ENTRANCES: ent.append(Vector3(e.x, raw_height(e.x, e.y, weights(e.x, e.y)), e.y))
	var dark := Color("10141c")
	for j in N:
		for i in N:
			var x := i * RES - HALF; var z := j * RES - HALF
			var w := weights(x, z)
			var h := raw_height(x, z, w)
			for e in ent:
				var d := Vector2(x - e.x, z - e.z).length()
				if d < ENT_R * 1.8:
					var t := clampf(1.0 - (d - ENT_R * 0.5) / (ENT_R * 1.3), 0.0, 1.0)
					h = lerpf(h, e.y - 14.0, t * t * (3.0 - 2.0 * t))
					if d < CAVE_R * 0.8: HOLE[j * N + i] = 1
			H[j * N + i] = h
			var bi := 0
			for k in range(1, w.size()):
				if w[k] > w[bi]: bi = k
			B[j * N + i] = bi
			var v := fbm2(x / 9.0, z / 9.0) * 0.5 + 0.5
			var c := Color(0, 0, 0)
			for k in BIOMES.size():
				if w[k] < 0.01: continue
				var bc: Color = BIOMES[k].floor.lerp(BIOMES[k].floor2, v)
				c += bc * w[k]
			var rim := clampf((Vector2(x, z).length() - 820.0) / 140.0, 0.0, 1.0)
			COL[j * N + i] = Color(c.r, c.g, c.b).lerp(dark, rim)
	entrance_tops.clear()
	for e in ent: entrance_tops.append(Vector3(e.x, e.y - 14.0, e.z))
	_build_caves()
	baked = true

func floor_at(x: float, z: float) -> float:
	var fx := (x + HALF) / RES; var fz := (z + HALF) / RES
	var i := clampi(int(floor(fx)), 0, N - 2); var j := clampi(int(floor(fz)), 0, N - 2)
	var u := clampf(fx - i, 0.0, 1.0); var v := clampf(fz - j, 0.0, 1.0)
	return lerpf(lerpf(H[j * N + i], H[j * N + i + 1], u), lerpf(H[(j + 1) * N + i], H[(j + 1) * N + i + 1], u), v)

func hole_at(x: float, z: float) -> bool:
	var i := clampi(int(round((x + HALF) / RES)), 0, N - 1); var j := clampi(int(round((z + HALF) / RES)), 0, N - 1)
	return HOLE[j * N + i] == 1

func biome_index(x: float, z: float) -> int:
	var i := clampi(int(round((x + HALF) / RES)), 0, N - 1); var j := clampi(int(round((z + HALF) / RES)), 0, N - 1)
	return B[j * N + i]

func biome_at(p: Vector3) -> Dictionary:
	if p.y < floor_at(p.x, p.z) - 1.0 and cave_margin(p) > -2.0: return CAVERNS
	if Vector2(p.x, p.z).length() > 860.0: return RIM
	return BIOMES[biome_index(p.x, p.z)]

func biome_by_id(id: String) -> Dictionary:
	for b in BIOMES:
		if b.id == id: return b
	if id == "caverns": return CAVERNS
	return RIM

# ---------- caves ----------
func _curve(pts: Array) -> Curve3D:
	var c := Curve3D.new()
	for p in pts: c.add_point(p)
	# smooth handles (Catmull-Rom style)
	for i in c.point_count:
		var a := c.get_point_position(maxi(i - 1, 0)); var b := c.get_point_position(mini(i + 1, c.point_count - 1))
		var t := (b - a) * 0.25
		c.set_point_in(i, -t); c.set_point_out(i, t)
	c.bake_interval = 1.5
	return c

func _build_caves() -> void:
	var a: Vector3 = entrance_tops[0]; var b: Vector3 = entrance_tops[1]; var c: Vector3 = entrance_tops[2]
	cave_curves = [
		_curve([a + Vector3(0, 2, 0), a + Vector3(0, -14, -4), Vector3(-70, -150, -450), Vector3(-40, -165, -500), Vector3(40, -175, -520), Vector3(110, -168, -470), b + Vector3(-5, -16, -8), b + Vector3(0, 2, 0)]),
		_curve([Vector3(40, -175, -520), Vector3(30, -190, -580), Vector3(-20, -200, -620), Vector3(-90, -196, -600), Vector3(-120, -190, -560)]),
		_curve([Vector3(110, -168, -470), Vector3(180, -182, -520), c + Vector3(-6, -16, 4), c + Vector3(0, 2, 0)]),
	]
	cave_pts = PackedVector3Array(); cave_grid.clear()
	for cv in cave_curves:
		var baked_pts: PackedVector3Array = cv.get_baked_points()
		for p in baked_pts: cave_pts.append(p)
	for i in cave_pts.size():
		var k := Vector2i(int(floor(cave_pts[i].x / 16.0)), int(floor(cave_pts[i].z / 16.0)))
		if not cave_grid.has(k): cave_grid[k] = PackedInt32Array()
		cave_grid[k].append(i)

## Returns [margin, axis_point]: margin > 0 means the point is inside a tunnel by that many metres.
func cave_query(p: Vector3) -> Array:
	var best := -1e9; var bp := Vector3.ZERO; var found := false
	var ci := int(floor(p.x / 16.0)); var cj := int(floor(p.z / 16.0))
	for i in range(ci - 1, ci + 2):
		for j in range(cj - 1, cj + 2):
			var k := Vector2i(i, j)
			if not cave_grid.has(k): continue
			for idx in cave_grid[k]:
				var m := CAVE_R - p.distance_to(cave_pts[idx])
				if m > best: best = m; bp = cave_pts[idx]; found = true
	return [best, bp, found]

func cave_margin(p: Vector3) -> float: return cave_query(p)[0]

# ---------- solids ----------
func add_solid(kind: String, pos: Vector3, r: float, half := Vector3.ZERO, tag = null) -> Dictionary:
	var s := {"kind": kind, "pos": pos, "r": r, "half": half, "tag": tag, "keys": []}
	var ex := r if kind == "sphere" else half.x; var ez := r if kind == "sphere" else half.z
	for i in range(int(floor((pos.x - ex) / 24.0)), int(floor((pos.x + ex) / 24.0)) + 1):
		for j in range(int(floor((pos.z - ez) / 24.0)), int(floor((pos.z + ez) / 24.0)) + 1):
			var k := Vector2i(i, j)
			if not solids.has(k): solids[k] = []
			solids[k].append(s); s.keys.append(k)
	return s

func remove_solid(s: Dictionary) -> void:
	for k in s.keys:
		if solids.has(k): solids[k].erase(s)

func solids_near(x: float, z: float) -> Array:
	var out := []; var ci := int(floor(x / 24.0)); var cj := int(floor(z / 24.0))
	for i in range(ci - 1, ci + 2):
		for j in range(cj - 1, cj + 2):
			for s in solids.get(Vector2i(i, j), []):
				if not out.has(s): out.append(s)
	return out

## Push a sphere out of the seafloor, cave walls and solids. Returns [pos, vel, hit].
func collide(p: Vector3, r: float, v: Vector3) -> Array:
	var hit := false
	var g := floor_at(p.x, p.z)
	if p.y < g + r:
		var cq := cave_query(p)
		var hole := hole_at(p.x, p.z)
		if cq[2] and cq[0] > -8.0 and (hole or p.y < g - 0.5):
			if p.y < g - 0.5 and cq[0] < r:
				var d: Vector3 = p - cq[1]
				var n := d.normalized() if d.length() > 1e-4 else Vector3.UP
				p = cq[1] + n * (CAVE_R - r); hit = true
				var vn := v.dot(n)
				if vn > 0.0: v -= n * vn
		else:
			p.y = g + r; hit = true
			if v.y < 0.0: v.y = 0.0
	for s in solids_near(p.x, p.z):
		if s.kind == "sphere":
			var d: Vector3 = p - s.pos; var L := d.length(); var m: float = s.r + r
			if L < m and L > 1e-4:
				var n := d / L; p += n * (m - L); hit = true
				var vn := v.dot(n)
				if vn < 0.0: v -= n * vn
		else:
			var c: Vector3 = s.pos; var h: Vector3 = s.half
			var q := Vector3(clampf(p.x, c.x - h.x, c.x + h.x), clampf(p.y, c.y - h.y, c.y + h.y), clampf(p.z, c.z - h.z, c.z + h.z))
			var d := p - q; var L := d.length()
			if L < r:
				hit = true
				if L > 1e-4:
					var n := d / L; p += n * (r - L)
					var vn := v.dot(n)
					if vn < 0.0: v -= n * vn
				else:
					var o := [p.x - (c.x - h.x), c.x + h.x - p.x, p.y - (c.y - h.y), c.y + h.y - p.y, p.z - (c.z - h.z), c.z + h.z - p.z]
					var mi := 0
					for k in 6:
						if o[k] < o[mi]: mi = k
					var push: float = o[mi] + r
					match mi:
						0: p.x -= push
						1: p.x += push
						2: p.y -= push
						3: p.y += push
						4: p.z -= push
						5: p.z += push
	return [p, v, hit]

## March a ray against floor, caves and solids. Returns hit distance or -1.
func raycast(o: Vector3, d: Vector3, max_d: float, step := 0.5) -> float:
	var t := 0.0
	while t < max_d:
		var p := o + d * t
		var g := floor_at(p.x, p.z)
		if p.y < g and not (hole_at(p.x, p.z) and p.y > g - 0.5):
			if cave_margin(p) < 0.3: return t
		for s in solids_near(p.x, p.z):
			if s.kind == "sphere":
				if p.distance_to(s.pos) < s.r: return t
			else:
				var c: Vector3 = s.pos; var h: Vector3 = s.half
				if absf(p.x - c.x) < h.x and absf(p.y - c.y) < h.y and absf(p.z - c.z) < h.z: return t
		t += step
	return -1.0
