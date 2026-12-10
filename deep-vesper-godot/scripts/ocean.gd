class_name Ocean
extends Node3D
## Rendering of the ocean: seafloor tiles with caustics, water surface, fog and light by depth/biome/time,
## cave tunnels with crystals, instanced vegetation with sway, vents, marine snow, pooled bubbles.

const OCEAN_SHADER := """
shader_type spatial;
render_mode %s;
global uniform float caus_k;
uniform vec4 albedo : source_color = vec4(1.0);
uniform vec4 emit : source_color = vec4(0.0, 0.0, 0.0, 1.0);
uniform float emit_k = 0.0;
uniform bool use_vcol = false;
uniform bool caustics = true;
uniform float sway = 0.0;
uniform float sway_h = 30.0;
uniform float rough = 0.8;
uniform float metal = 0.0;
varying vec3 wpos;
float causF(vec2 p) {
	float t = TIME * 0.5; vec2 i = p; float c = 0.0;
	for (int n = 0; n < 3; n++) {
		float tt = t * (1.0 - 3.5 / float(n + 1));
		i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
		c += 1.0 / length(vec2(p.x / (sin(i.x + tt) / 0.006), p.y / (cos(i.y + tt) / 0.006)));
	}
	c /= 3.0; c = 1.17 - pow(c, 1.4);
	return pow(clamp(c, 0.0, 1.0), 7.0);
}
void vertex() {
	if (sway > 0.0) {
		vec3 ip = MODEL_MATRIX[3].xyz;
		float hk = pow(clamp(VERTEX.y / sway_h, 0.0, 1.0), 1.6);
		VERTEX.x += sin(TIME * 0.7 + ip.x * 0.07 + ip.z * 0.05) * sway * hk;
		VERTEX.z += cos(TIME * 0.55 + ip.z * 0.09) * sway * 0.7 * hk;
	}
	wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}
void fragment() {
	vec3 c = albedo.rgb;
	if (use_vcol) c *= COLOR.rgb;
	ALBEDO = c;
	ROUGHNESS = rough;
	METALLIC = metal;
	vec3 e = emit.rgb * emit_k;
	if (caustics) {
		float cd = clamp(1.0 + wpos.y / 140.0, 0.0, 1.0) * clamp(-wpos.y * 0.5, 0.0, 1.0);
		vec3 wn = (INV_VIEW_MATRIX * vec4(NORMAL, 0.0)).xyz;
		e += vec3(0.55, 0.85, 1.0) * causF(wpos.xz * 0.09) * cd * caus_k * 0.3 * (0.4 + 0.6 * clamp(wn.y, 0.0, 1.0)) * c;
	}
	EMISSION = e;
}
"""

var env: Environment
var sun: DirectionalLight3D
var flash: SpotLight3D
var water: MeshInstance3D
var snow: MeshInstance3D
var snow_mat: ShaderMaterial
var bubbles: MultiMeshInstance3D
var b_pos: PackedVector3Array
var b_vel: PackedFloat32Array
var b_life: PackedFloat32Array
var b_head := 0
const BUBBLES := 400
var vents: Array = [] # Vector4(x, y, z, heat)
var kelp_spots: Array = []
var _shaders := {}
var vent_t := 0.0
var sun_k := 1.0
var underwater := true
var cur_density := 0.012

func _shader(mode: String) -> Shader:
	if not _shaders.has(mode):
		var s := Shader.new(); s.code = OCEAN_SHADER % mode; _shaders[mode] = s
	return _shaders[mode]

func mat(color: Color, opts := {}) -> ShaderMaterial:
	var m := ShaderMaterial.new()
	m.shader = _shader(opts.get("mode", "cull_back"))
	m.set_shader_parameter("albedo", color)
	m.set_shader_parameter("use_vcol", opts.get("vcol", false))
	m.set_shader_parameter("caustics", opts.get("caustics", true))
	m.set_shader_parameter("sway", opts.get("sway", 0.0))
	m.set_shader_parameter("sway_h", opts.get("sway_h", 30.0))
	m.set_shader_parameter("rough", opts.get("rough", 0.8))
	m.set_shader_parameter("metal", opts.get("metal", 0.0))
	if opts.has("emit"):
		m.set_shader_parameter("emit", opts.emit); m.set_shader_parameter("emit_k", opts.get("emit_k", 1.0))
	return m

func build(cam: Camera3D) -> void:
	if not World.has_meta("caus_k"):
		World.set_meta("caus_k", true)
		RenderingServer.global_shader_parameter_add(&"caus_k", RenderingServer.GLOBAL_VAR_TYPE_FLOAT, 1.0)
	var we := WorldEnvironment.new(); env = Environment.new()
	env.background_mode = Environment.BG_COLOR; env.background_color = Color("2bb3c4")
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR; env.ambient_light_color = Color("9fe8ff"); env.ambient_light_energy = 0.8
	env.fog_enabled = true; env.fog_mode = Environment.FOG_MODE_EXPONENTIAL; env.fog_density = 0.012; env.fog_light_color = Color("2bb3c4"); env.fog_sky_affect = 1.0
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC; env.tonemap_exposure = 1.1
	env.glow_enabled = true; env.glow_intensity = 0.5; env.glow_bloom = 0.05
	we.environment = env; add_child(we)
	sun = DirectionalLight3D.new(); sun.light_color = Color("fff4e0"); sun.light_energy = 1.6; sun.shadow_enabled = false; add_child(sun)
	flash = SpotLight3D.new(); flash.light_color = Color("fff2d0"); flash.spot_range = 60.0; flash.spot_angle = 26.0; flash.light_energy = 0.0; flash.spot_attenuation = 1.2
	flash.position = Vector3(0.3, -0.2, 0); cam.add_child(flash)
	_build_terrain()
	_build_water(); _build_caves()
	_build_decor()
	_build_particles()

# ---------- terrain ----------
func _build_terrain() -> void:
	var T := 8; var per := float(World.N - 1) / T
	var m := mat(Color.WHITE, {"vcol": true, "rough": 0.95})
	for tj in T:
		for ti in T:
			var i0 := int(ti * per); var i1 := int((ti + 1) * per); var j0 := int(tj * per); var j1 := int((tj + 1) * per)
			var w := i1 - i0 + 1; var h := j1 - j0 + 1
			var verts := PackedVector3Array(); var cols := PackedColorArray(); var idx := PackedInt32Array()
			verts.resize(w * h); cols.resize(w * h)
			for j in h:
				for i in w:
					var gi := i0 + i; var gj := j0 + j; var g := gj * World.N + gi
					verts[j * w + i] = Vector3(gi * World.RES - World.HALF, World.H[g], gj * World.RES - World.HALF)
					cols[j * w + i] = World.COL[g]
			for j in h - 1:
				for i in w - 1:
					var gi := i0 + i; var gj := j0 + j
					if World.HOLE[gj * World.N + gi] or World.HOLE[gj * World.N + gi + 1] or World.HOLE[(gj + 1) * World.N + gi] or World.HOLE[(gj + 1) * World.N + gi + 1]: continue
					var a := j * w + i; var b := a + 1; var c := a + w; var d := c + 1
					idx.append_array([a, b, c, b, d, c])
			var normals := PackedVector3Array(); normals.resize(verts.size()); normals.fill(Vector3.ZERO)
			for k in range(0, idx.size(), 3):
				var n := (verts[idx[k + 2]] - verts[idx[k]]).cross(verts[idx[k + 1]] - verts[idx[k]])
				normals[idx[k]] += n; normals[idx[k + 1]] += n; normals[idx[k + 2]] += n
			for k in normals.size(): normals[k] = normals[k].normalized()
			var arr := []; arr.resize(Mesh.ARRAY_MAX)
			arr[Mesh.ARRAY_VERTEX] = verts; arr[Mesh.ARRAY_NORMAL] = normals; arr[Mesh.ARRAY_COLOR] = cols; arr[Mesh.ARRAY_INDEX] = idx
			var am := ArrayMesh.new(); am.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr); am.surface_set_material(0, m)
			var mi := MeshInstance3D.new(); mi.mesh = am; mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF; add_child(mi)

func _build_water() -> void:
	var pm := PlaneMesh.new(); pm.size = Vector2(2600, 2600)
	var sh := Shader.new()
	sh.code = """
shader_type spatial;
render_mode cull_disabled, unshaded, blend_mix, depth_draw_never;
uniform vec4 below : source_color = vec4(0.56, 0.9, 1.0, 0.85);
uniform vec4 above : source_color = vec4(0.06, 0.37, 0.47, 0.92);
uniform float day_k = 1.0;
void fragment() {
	float r = sin(TIME * 0.8 + UV.x * 900.0) * cos(TIME * 0.6 + UV.y * 800.0) * 0.06;
	if (FRONT_FACING) { ALBEDO = above.rgb * (0.3 + 0.7 * day_k) + r; ALPHA = above.a; }
	else { ALBEDO = below.rgb * (0.15 + 0.85 * day_k) + r; ALPHA = below.a; }
}
"""
	var m := ShaderMaterial.new(); m.shader = sh; pm.material = m
	water = MeshInstance3D.new(); water.mesh = pm; add_child(water)

# ---------- caves ----------
func _tube(curve: Curve3D, r: float, segs := 12) -> ArrayMesh:
	var L := curve.get_baked_length(); var n := int(ceil(L / 3.0))
	var verts := PackedVector3Array(); var norms := PackedVector3Array(); var idx := PackedInt32Array()
	var up := Vector3.UP
	for i in n + 1:
		var d := L * i / n
		var p := curve.sample_baked(d)
		var p2 := curve.sample_baked(minf(L, d + 0.5)); var p1 := curve.sample_baked(maxf(0.0, d - 0.5))
		var t := (p2 - p1).normalized()
		var n1 := up.cross(t).normalized()
		if n1.length() < 0.1: n1 = Vector3.RIGHT
		var n2 := t.cross(n1).normalized()
		for s in segs:
			var a := TAU * s / segs
			var dir := n1 * cos(a) + n2 * sin(a)
			verts.append(p + dir * r); norms.append(-dir)
	for i in n:
		for s in segs:
			var a := i * segs + s; var b := i * segs + (s + 1) % segs; var c := a + segs; var d := b + segs
			idx.append_array([a, c, b, b, c, d])
	var arr := []; arr.resize(Mesh.ARRAY_MAX); arr[Mesh.ARRAY_VERTEX] = verts; arr[Mesh.ARRAY_NORMAL] = norms; arr[Mesh.ARRAY_INDEX] = idx
	var am := ArrayMesh.new(); am.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr); return am

func _build_caves() -> void:
	var m := mat(Color("3a4660"), {"mode": "cull_disabled", "caustics": false, "emit": Color("0a1a30"), "emit_k": 1.0})
	var rng := RandomNumberGenerator.new(); rng.seed = 77
	var mm := MultiMesh.new(); mm.transform_format = MultiMesh.TRANSFORM_3D
	var cm := PrismMesh.new(); cm.size = Vector3(0.8, 2.6, 0.8)
	var cmat := StandardMaterial3D.new(); cmat.albedo_color = Color("7ab8ff"); cmat.emission_enabled = true; cmat.emission = Color("3a7aff"); cmat.emission_energy_multiplier = 2.0
	cm.material = cmat; mm.mesh = cm
	var xs: Array = []
	for cv in World.cave_curves:
		var tube := MeshInstance3D.new(); tube.mesh = _tube(cv, World.CAVE_R); tube.material_override = m; add_child(tube)
		var L: float = cv.get_baked_length(); var d := 0.0
		while d < L:
			var p: Vector3 = cv.sample_baked(d); var t: Vector3 = (cv.sample_baked(minf(L, d + 0.5)) - cv.sample_baked(maxf(0, d - 0.5))).normalized()
			var n1 := Vector3.UP.cross(t).normalized(); var n2 := t.cross(n1).normalized(); var a := rng.randf() * TAU
			var dir := (n1 * cos(a) + n2 * sin(a)).normalized()
			var basis := Basis(Quaternion(Vector3.UP, -dir)).scaled(Vector3.ONE * (0.5 + rng.randf() * 1.3))
			xs.append(Transform3D(basis, p + dir * (World.CAVE_R - 0.4)))
			d += 1.4
		for u in [0.15, 0.5, 0.85]:
			var l := OmniLight3D.new(); l.light_color = Color("5a9aff"); l.light_energy = 3.0; l.omni_range = 40.0; l.position = cv.sample_baked(L * u); add_child(l)
	mm.instance_count = xs.size()
	for i in xs.size(): mm.set_instance_transform(i, xs[i])
	var mmi := MultiMeshInstance3D.new(); mmi.multimesh = mm; add_child(mmi)

# ---------- decoration ----------
func _scatter(n: int, seed: int, pick: Callable) -> Array:
	var rng := RandomNumberGenerator.new(); rng.seed = seed; var out := []; var tries := 0
	while out.size() < n and tries < n * 30:
		tries += 1
		var x := (rng.randf() * 2.0 - 1.0) * World.WORLD_R; var z := (rng.randf() * 2.0 - 1.0) * World.WORLD_R; var y := World.floor_at(x, z)
		var r := rng.randf()
		if pick.call(x, z, y, r): out.append(Vector4(x, y, z, r))
	return out

func _bw(id: String, x: float, z: float) -> float:
	var w := World.weights(x, z)
	for i in World.BIOMES.size():
		if World.BIOMES[i].id == id: return w[i]
	return 0.0

func _instanced(mesh: Mesh, material: Material, pts: Array, xf: Callable, colors := []) -> void:
	var chunks := {}
	for p in pts:
		var k := Vector2i(int(floor(p.x / 200.0)), int(floor(p.z / 200.0)))
		if not chunks.has(k): chunks[k] = []
		chunks[k].append(p)
	for k in chunks:
		var a: Array = chunks[k]
		var mm := MultiMesh.new(); mm.transform_format = MultiMesh.TRANSFORM_3D; mm.use_colors = colors.size() > 0; mm.mesh = mesh; mm.instance_count = a.size()
		for i in a.size():
			mm.set_instance_transform(i, xf.call(a[i]))
			if colors.size() > 0: mm.set_instance_color(i, colors[(i * 7 + k.x) % colors.size()])
		var mmi := MultiMeshInstance3D.new(); mmi.multimesh = mm; mmi.material_override = material
		mmi.visibility_range_end = 450.0; mmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF; add_child(mmi)

func _crossed(w: float, h: float, segs: int) -> ArrayMesh:
	var st := SurfaceTool.new(); st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for rot in [0.0, PI / 2]:
		var b := Basis(Vector3.UP, rot)
		for s in segs:
			var y0 := h * s / segs; var y1 := h * (s + 1) / segs
			var a := b * Vector3(-w / 2, y0, 0); var bb := b * Vector3(w / 2, y0, 0); var c := b * Vector3(-w / 2, y1, 0); var d := b * Vector3(w / 2, y1, 0)
			var n := b * Vector3(0, 0, 1)
			for v in [a, bb, c, bb, d, c]: st.set_normal(n); st.add_vertex(v)
	return st.commit()

func _build_decor() -> void:
	var kelp := _scatter(2600, 11, func(x, z, y, r): return _bw("kelp", x, z) > 0.45 and y < -18 and r < _bw("kelp", x, z))
	kelp_spots = kelp
	_instanced(_crossed(1.6, 34, 10), mat(Color("c89030"), {"mode": "cull_disabled", "sway": 2.4, "sway_h": 34.0, "rough": 0.7, "emit": Color("2a1a00")}), kelp,
		func(p): var h := minf(0.5 + p.w * 0.9, (-p.y - 2.0) / 34.0); return Transform3D(Basis(Vector3.UP, p.w * 6.0).scaled(Vector3(1, h, 1)), Vector3(p.x, p.y - 0.5, p.z)))
	var cone := CylinderMesh.new(); cone.top_radius = 0.0; cone.bottom_radius = 0.25; cone.height = 2.2; cone.radial_segments = 3; cone.rings = 1
	_instanced(_offset(cone, 1.1), mat(Color("5ab070"), {"mode": "cull_disabled", "sway": 0.5, "sway_h": 2.2}), _scatter(5000, 12, func(x, z, y, r): return (_bw("sunlit", x, z) > 0.4 or _bw("reefs", x, z) > 0.5) and y > -80),
		func(p): return Transform3D(Basis(Vector3.UP, p.w * 9.0).scaled(Vector3.ONE * (0.6 + p.w)), Vector3(p.x, p.y, p.z)))
	var coral := SphereMesh.new(); coral.radius = 1.0; coral.height = 1.2; coral.radial_segments = 8; coral.rings = 4
	_instanced(coral, _vcol_mat(), _scatter(1800, 13, func(x, z, y, r): return (_bw("sunlit", x, z) > 0.35 or _bw("reefs", x, z) > 0.35) and y > -90),
		func(p): return Transform3D(Basis(Vector3.UP, p.w * 7.0).scaled(Vector3(1.4, 0.8, 1.4) * (0.6 + p.w * 2.2)), Vector3(p.x, p.y + 0.3, p.z)),
		[Color("f08a9a"), Color("ffb060"), Color("c080ff"), Color("60d0c0"), Color("f0f0e0")])
	var pillar := CylinderMesh.new(); pillar.top_radius = 0.4; pillar.bottom_radius = 0.7; pillar.height = 5; pillar.radial_segments = 6
	_instanced(_offset(pillar, 2.5), mat(Color("d8c0b0")), _scatter(900, 14, func(x, z, y, r): return _bw("reefs", x, z) > 0.4),
		func(p): return Transform3D(Basis.from_euler(Vector3((p.w - .5) * .3, 0, (p.w - .5) * .3)).scaled(Vector3(1, 0.5 + p.w * 2, 1)), Vector3(p.x, p.y, p.z)))
	_instanced(_crossed(1.2, 3, 3), mat(Color("c03040"), {"mode": "cull_disabled", "sway": 0.6, "sway_h": 3.0, "emit": Color("300008")}), _scatter(4500, 15, func(x, z, y, r): return _bw("crimson", x, z) > 0.45),
		func(p): return Transform3D(Basis(Vector3.UP, p.w * 7.0).scaled(Vector3.ONE * (0.7 + p.w * 1.2)), Vector3(p.x, p.y, p.z)))
	# boulders, with collision
	var rock := SphereMesh.new(); rock.radius = 1.0; rock.height = 2.0; rock.radial_segments = 7; rock.rings = 4
	var rocks := _scatter(1400, 16, func(x, z, y, r): return Vector2(x, z).length() > 40)
	for p in rocks:
		var sc: float = 1.5 + p.w * p.w * 7.0
		World.add_solid("sphere", Vector3(p.x, p.y + sc * 0.3, p.z), sc * 0.78)
	_instanced(rock, mat(Color("6a6a70"), {"rough": 1.0}), rocks,
		func(p): var sc: float = 1.5 + p.w * p.w * 7.0; return Transform3D(Basis.from_euler(Vector3(p.w * 3, p.w * 5, 0)).scaled(Vector3(sc, sc * 0.7, sc)), Vector3(p.x, p.y + sc * 0.3, p.z)))
	# thermal vents
	var vg := CylinderMesh.new(); vg.top_radius = 1.2; vg.bottom_radius = 3.4; vg.height = 12; vg.radial_segments = 7
	var vpts := _scatter(70, 17, func(x, z, y, r): return _bw("thermal", x, z) > 0.6)
	for p in vpts:
		var k: float = 0.6 + p.w
		vents.append(Vector4(p.x, p.y + 12.0 * k, p.z, 70.0 + p.w * 30.0))
		World.add_solid("sphere", Vector3(p.x, p.y + 4.0 * k, p.z), 3.0 * k)
	_instanced(_offset(vg, 6.0), mat(Color("2a2420"), {"emit": Color("401000"), "rough": 1.0}), vpts,
		func(p): return Transform3D(Basis().scaled(Vector3.ONE * (0.6 + p.w)), Vector3(p.x, p.y - 0.5, p.z)))
	var glow := SphereMesh.new(); glow.radius = 1.1; glow.height = 2.2; glow.radial_segments = 8; glow.rings = 4
	var gm := StandardMaterial3D.new(); gm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED; gm.albedo_color = Color("ff7a20")
	_instanced(glow, gm, vpts, func(p): var k: float = 0.6 + p.w; return Transform3D(Basis().scaled(Vector3.ONE * k), Vector3(p.x, p.y + 12.0 * k - 0.6, p.z)))
	# trench glow stalks
	var tg := CylinderMesh.new(); tg.top_radius = 0.08; tg.bottom_radius = 0.15; tg.height = 6; tg.radial_segments = 4
	var tm := StandardMaterial3D.new(); tm.albedo_color = Color("203050"); tm.emission_enabled = true; tm.emission = Color("40a0ff"); tm.emission_energy_multiplier = 1.5
	_instanced(_offset(tg, 3.0), tm, _scatter(1600, 18, func(x, z, y, r): return y < -280 and Vector2(x, z).length() < 900),
		func(p): return Transform3D(Basis.from_euler(Vector3((p.w - .5) * .5, 0, (p.w - .5) * .5)).scaled(Vector3(1, 0.5 + p.w * 2, 1)), Vector3(p.x, p.y, p.z)))
	var ag := SphereMesh.new(); ag.radius = 0.6; ag.height = 1.2; ag.radial_segments = 6; ag.rings = 3
	var am := StandardMaterial3D.new(); am.albedo_color = Color("601020"); am.emission_enabled = true; am.emission = Color("ff3050")
	_instanced(ag, am, _scatter(700, 19, func(x, z, y, r): return _bw("crimson", x, z) > 0.5),
		func(p): return Transform3D(Basis().scaled(Vector3.ONE * (0.5 + p.w)), Vector3(p.x, p.y + 0.3, p.z)))

func _vcol_mat() -> StandardMaterial3D:
	var m := StandardMaterial3D.new(); m.vertex_color_use_as_albedo = true; m.roughness = 0.9; return m

func _offset(m: PrimitiveMesh, dy: float) -> ArrayMesh:
	var arr := m.get_mesh_arrays(); var v: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
	for i in v.size(): v[i].y += dy
	arr[Mesh.ARRAY_VERTEX] = v
	var am := ArrayMesh.new(); am.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr); return am

# ---------- particles ----------
func _build_particles() -> void:
	var n := 3000; var rng := RandomNumberGenerator.new(); rng.seed = 5
	var pts := PackedVector3Array(); pts.resize(n)
	for i in n: pts[i] = Vector3(rng.randf() - 0.5, rng.randf() - 0.5, rng.randf() - 0.5) * 70.0
	var arr := []; arr.resize(Mesh.ARRAY_MAX); arr[Mesh.ARRAY_VERTEX] = pts
	var am := ArrayMesh.new(); am.add_surface_from_arrays(Mesh.PRIMITIVE_POINTS, arr)
	am.custom_aabb = AABB(Vector3(-1e5, -1e5, -1e5), Vector3(2e5, 2e5, 2e5))
	var sh := Shader.new()
	sh.code = """
shader_type spatial;
render_mode unshaded, blend_mix, depth_draw_never, cull_disabled, skip_vertex_transform;
uniform vec3 cam_pos;
uniform float alpha = 0.55;
varying float va;
void vertex() {
	vec3 p = VERTEX + vec3(sin(TIME * 0.2 + VERTEX.y) * 0.6, -TIME * 0.25, cos(TIME * 0.17 + VERTEX.x) * 0.6);
	p = mod(p - cam_pos + 35.0, 70.0) - 35.0 + cam_pos;
	vec4 mv = VIEW_MATRIX * vec4(p, 1.0);
	VERTEX = mv.xyz;
	float d = -mv.z;
	POINT_SIZE = clamp(90.0 / d, 1.0, 5.0);
	va = smoothstep(35.0, 8.0, d) * step(p.y, 0.0);
}
void fragment() { ALBEDO = vec3(0.82, 0.94, 1.0); ALPHA = alpha * va; }
"""
	snow_mat = ShaderMaterial.new(); snow_mat.shader = sh; am.surface_set_material(0, snow_mat)
	snow = MeshInstance3D.new(); snow.mesh = am; add_child(snow)
	# pooled bubbles: one multimesh of billboards
	var q := QuadMesh.new(); q.size = Vector2(0.12, 0.12)
	var bm := StandardMaterial3D.new(); bm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED; bm.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	bm.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA; bm.albedo_color = Color(0.88, 0.97, 1.0, 0.75); q.material = bm
	var mm := MultiMesh.new(); mm.transform_format = MultiMesh.TRANSFORM_3D; mm.mesh = q; mm.instance_count = BUBBLES
	bubbles = MultiMeshInstance3D.new(); bubbles.multimesh = mm; bubbles.custom_aabb = AABB(Vector3(-1e5, -1e5, -1e5), Vector3(2e5, 2e5, 2e5)); add_child(bubbles)
	b_pos.resize(BUBBLES); b_vel.resize(BUBBLES); b_life.resize(BUBBLES); b_life.fill(0.0)
	for i in BUBBLES: b_pos[i] = Vector3(0, 9999, 0); mm.set_instance_transform(i, Transform3D(Basis(), b_pos[i]))

func emit_bubbles(p: Vector3, n: int, spread := 0.3) -> void:
	for k in n:
		var i := b_head; b_head = (b_head + 1) % BUBBLES
		b_pos[i] = p + Vector3(randf() - .5, randf() - .5, randf() - .5) * spread; b_vel[i] = 1.0 + randf() * 1.5; b_life[i] = 3.0 + randf() * 3.0

func set_flashlight(on: bool, k := 1.0) -> void: flash.light_energy = 4.0 * k if on else 0.0

func update(dt: float, cam: Camera3D, inside: String) -> void:
	var mm := bubbles.multimesh
	for i in BUBBLES:
		if b_life[i] <= 0.0: continue
		b_life[i] -= dt; b_pos[i].y += b_vel[i] * dt; b_pos[i].x += sin(Game.time * 3.0 + i) * dt * 0.3
		if b_life[i] <= 0.0 or b_pos[i].y > -0.1: b_life[i] = 0.0; b_pos[i].y = 9999.0
		mm.set_instance_transform(i, Transform3D(Basis(), b_pos[i]))
	vent_t -= dt
	if vent_t < 0.0:
		vent_t = 0.15
		for v in vents:
			if absf(v.x - cam.global_position.x) < 90 and absf(v.z - cam.global_position.z) < 90: emit_bubbles(Vector3(v.x, v.y, v.z), 2, 0.8)
	# time of day and depth
	var ang := (Game.day - 0.25) * TAU; var sun_h := sin(ang)
	sun_k = clampf(sun_h * 2.0 + 0.15, 0.04, 1.0)
	var sun_dir := Vector3(cos(ang), maxf(0.1, sun_h), 0.3).normalized()
	sun.look_at_from_position(Vector3.ZERO, -sun_dir, Vector3.FORWARD if absf(sun_dir.y) > 0.99 else Vector3.UP)
	var p := cam.global_position; underwater = p.y < 0.0
	var depth_k := clampf(exp(p.y / 90.0), 0.0, 1.0) if underwater else 1.0
	var b := World.biome_at(p)
	sun.light_energy = 1.6 * sun_k * depth_k
	env.ambient_light_energy = (0.25 + 0.75 * sun_k) * (0.12 + 0.88 * depth_k) + 0.11
	RenderingServer.global_shader_parameter_set(&"caus_k", sun_k)
	water.material_override = null
	(water.mesh.material as ShaderMaterial).set_shader_parameter("day_k", sun_k)
	if underwater:
		var fc: Color = b.fog.lerp(b.fog_deep, clampf(-p.y / 260.0, 0.0, 1.0))
		fc = fc * (0.12 + 0.88 * sun_k * (0.25 + 0.75 * depth_k)); fc.a = 1.0
		if b.id == "caverns": fc = Color("0c1a30")
		var target: float = b.density * (1.0 if b.id == "caverns" else 1.0 + clampf(-p.y / 400.0, 0.0, 1.0))
		cur_density = lerpf(cur_density, target, 1.0 - exp(-dt * 2.0))
		env.fog_light_color = fc; env.fog_density = cur_density; env.background_color = fc
		env.ambient_light_color = Color("9fe8ff").lerp(fc, 0.5)
		snow_mat.set_shader_parameter("alpha", 0.55)
	else:
		var sky := Color("8fd0ff").lerp(Color("0a1028"), 1.0 - sun_k)
		if sun_h > -0.1 and sun_h < 0.25: sky = sky.lerp(Color("ff9a60"), 0.35 * (1.0 - absf(sun_h - 0.07) / 0.18))
		env.fog_light_color = sky; env.fog_density = 0.0012; env.background_color = sky; env.ambient_light_color = Color("cfe8ff")
		snow_mat.set_shader_parameter("alpha", 0.0)
	if inside != "":
		env.fog_density = 0.004; snow_mat.set_shader_parameter("alpha", 0.0)
	water.visible = inside != "pod"
	water.global_position = Vector3(p.x, 0, p.z)
	snow_mat.set_shader_parameter("cam_pos", p)
