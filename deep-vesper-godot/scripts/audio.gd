extends Node
## Synthesised audio. Every sound is generated at startup into an AudioStreamWAV (no audio files).
## Flat UI/body sounds use a pool of AudioStreamPlayer; creature calls and world sounds use pooled
## AudioStreamPlayer3D so they are positioned in space. An ambient drone loops and follows depth.

const RATE := 22050
var sounds := {}
var flat: Array = []
var spatial: Array = []
var amb: AudioStreamPlayer
var amb_deep: AudioStreamPlayer
var engine: AudioStreamPlayer
var _fi := 0
var _si := 0
var last := {}

func _ready() -> void:
	_bake()
	for i in 10:
		var p := AudioStreamPlayer.new(); add_child(p); flat.append(p)
	for i in 10:
		var p := AudioStreamPlayer3D.new(); p.max_distance = 260.0; p.unit_size = 18.0; p.attenuation_model = AudioStreamPlayer3D.ATTENUATION_INVERSE_DISTANCE
		add_child(p); spatial.append(p)
	amb = _loop(sounds.amb); amb_deep = _loop(sounds.amb_deep); engine = _loop(sounds.engine)

func _loop(s: AudioStreamWAV) -> AudioStreamPlayer:
	var p := AudioStreamPlayer.new(); p.stream = s; p.volume_db = -80.0; add_child(p); p.play(); return p

func _vol(k: float, cat := "sfx") -> float:
	var v: float = float(Game.settings.master) * float(Game.settings.get(cat, 1.0)) * k
	return linear_to_db(maxf(v, 0.0001))

## Plays a named non-spatial sound. Rapid repeats of the same sound are throttled.
func play(name: String, k := 1.0) -> void:
	if not sounds.has(name): return
	var now := Time.get_ticks_msec()
	if now - int(last.get(name, -1000)) < 60: return
	last[name] = now
	var p: AudioStreamPlayer = flat[_fi]; _fi = (_fi + 1) % flat.size()
	p.stream = sounds[name]; p.volume_db = _vol(k * _gain(name)); p.pitch_scale = randf_range(0.94, 1.06); p.play()

## Plays a creature call or world sound at a position in space.
func call_at(name: String, pos: Vector3, k := 1.0) -> void:
	var key := name if sounds.has(name) else "call_" + name
	if not sounds.has(key): key = "bite" if name == "bite" else "chirp"
	var p: AudioStreamPlayer3D = spatial[_si]; _si = (_si + 1) % spatial.size()
	if not p.is_inside_tree(): return
	p.global_position = pos; p.stream = sounds[key]; p.volume_db = _vol(k * _gain(key)); p.pitch_scale = randf_range(0.9, 1.1); p.play()

func _gain(n: String) -> float:
	match n:
		"step", "bubbles": return 0.35
		"call_hollowmaw", "call_vaultback", "call_gloomwhisper": return 1.6
	return 0.8

## Called every frame by main: ambience follows depth and biome; engine hum follows vehicle throttle.
func update(depth: float, inside: bool, throttle: float) -> void:
	var k := clampf(depth / 300.0, 0.0, 1.0)
	amb.volume_db = _vol((0.5 if inside else 1.0) * (1.0 - k * 0.7) * 0.5, "amb")
	amb_deep.volume_db = _vol((0.3 if inside else 1.0) * k * 0.7, "amb")
	engine.volume_db = _vol(throttle * 0.35) if throttle > 0.01 else -80.0
	engine.pitch_scale = 0.8 + throttle * 0.6

# ---------- synthesis ----------
func _wav(data: PackedFloat32Array, loop := false) -> AudioStreamWAV:
	var b := PackedByteArray(); b.resize(data.size() * 2)
	for i in data.size(): b.encode_s16(i * 2, int(clampf(data[i], -1.0, 1.0) * 32000.0))
	var w := AudioStreamWAV.new(); w.format = AudioStreamWAV.FORMAT_16_BITS; w.mix_rate = RATE; w.stereo = false; w.data = b
	if loop: w.loop_mode = AudioStreamWAV.LOOP_FORWARD; w.loop_begin = 0; w.loop_end = data.size()
	return w

## Generic voice: frequency sweep f0→f1, waveform mix, noise, attack/decay envelope, optional vibrato.
func _tone(dur: float, f0: float, f1: float, opt := {}) -> PackedFloat32Array:
	var n := int(dur * RATE); var out := PackedFloat32Array(); out.resize(n)
	var ph := 0.0; var noise: float = opt.get("noise", 0.0); var sq: float = opt.get("square", 0.0)
	var atk: float = opt.get("atk", 0.01); var vib: float = opt.get("vib", 0.0); var vibf: float = opt.get("vibf", 6.0)
	var lp := 0.0; var lpk: float = opt.get("lp", 1.0); var amp: float = opt.get("amp", 0.6); var curve: float = opt.get("curve", 1.0)
	for i in n:
		var t := float(i) / RATE; var u := t / dur
		var f := lerpf(f0, f1, pow(u, curve)) * (1.0 + vib * sin(TAU * vibf * t))
		ph += TAU * f / RATE
		var s := sin(ph) * (1.0 - sq) + signf(sin(ph)) * sq * 0.5
		s = s * (1.0 - noise) + (randf() * 2.0 - 1.0) * noise
		lp += (s - lp) * lpk; s = lp
		var env := minf(1.0, t / atk) * pow(1.0 - u, opt.get("decay", 1.5))
		out[i] = s * env * amp
	return out

func _mix(a: PackedFloat32Array, b: PackedFloat32Array, at := 0.0) -> PackedFloat32Array:
	var off := int(at * RATE); var n := maxi(a.size(), b.size() + off); var out := PackedFloat32Array(); out.resize(n)
	for i in a.size(): out[i] = a[i]
	for i in b.size(): out[i + off] += b[i]
	return out

func _bake() -> void:
	seed(7)
	sounds.pick = _wav(_mix(_tone(0.08, 660, 880, {"amp": 0.4}), _tone(0.12, 990, 1320, {"amp": 0.35}), 0.06))
	sounds.knife = _wav(_tone(0.18, 2400, 900, {"noise": 0.7, "lp": 0.5, "decay": 2.5}))
	sounds.hurt = _wav(_tone(0.3, 180, 70, {"square": 0.6, "noise": 0.3, "lp": 0.3, "amp": 0.7}))
	sounds.hatch = _wav(_mix(_tone(0.25, 120, 60, {"noise": 0.5, "lp": 0.15}), _tone(0.5, 300, 200, {"noise": 0.9, "lp": 0.05, "atk": 0.15, "amp": 0.4}), 0.1))
	sounds.splash = _wav(_tone(0.6, 800, 200, {"noise": 0.95, "lp": 0.2, "decay": 2.0}))
	sounds.bubbles = _wav(_mix(_mix(_tone(0.05, 600, 1200, {"amp": 0.3}), _tone(0.05, 700, 1400, {"amp": 0.25}), 0.07), _tone(0.05, 500, 1100, {"amp": 0.2}), 0.15))
	sounds.step = _wav(_tone(0.07, 140, 90, {"noise": 0.6, "lp": 0.2, "amp": 0.5, "decay": 3.0}))
	sounds.alarm = _wav(_mix(_tone(0.18, 880, 880, {"square": 0.5, "decay": 0.2, "amp": 0.35}), _tone(0.18, 660, 660, {"square": 0.5, "decay": 0.2, "amp": 0.35}), 0.22))
	sounds.ping = _wav(_tone(0.8, 1320, 1320, {"decay": 2.5, "amp": 0.4, "vib": 0.003}))
	var chord := _tone(1.4, 392, 392, {"decay": 1.8, "atk": 0.05, "amp": 0.25})
	chord = _mix(chord, _tone(1.3, 494, 494, {"decay": 1.8, "atk": 0.05, "amp": 0.22}), 0.08)
	sounds.chord = _wav(_mix(chord, _tone(1.2, 587, 587, {"decay": 1.8, "atk": 0.05, "amp": 0.2}), 0.16))
	sounds.drink = _wav(_mix(_tone(0.1, 300, 500, {"amp": 0.3}), _tone(0.1, 350, 600, {"amp": 0.3}), 0.14))
	sounds.craft = _wav(_mix(_tone(0.5, 200, 800, {"square": 0.3, "noise": 0.2, "lp": 0.3, "decay": 0.6, "amp": 0.35}), _tone(0.2, 1200, 1600, {"amp": 0.3}), 0.5))
	sounds.scan = _wav(_tone(0.6, 400, 1600, {"vib": 0.05, "vibf": 18.0, "amp": 0.3, "decay": 0.5}))
	sounds.build = _wav(_mix(_tone(0.15, 220, 110, {"noise": 0.4, "lp": 0.3, "amp": 0.6}), _tone(0.4, 500, 900, {"amp": 0.3}), 0.15))
	sounds.decon = _wav(_tone(0.5, 900, 200, {"noise": 0.3, "lp": 0.4, "amp": 0.4}))
	sounds.click = _wav(_tone(0.03, 1800, 1500, {"amp": 0.25, "decay": 3.0}))
	sounds.deny = _wav(_tone(0.2, 220, 180, {"square": 0.6, "amp": 0.3}))
	sounds.engine_start = _wav(_tone(0.8, 60, 220, {"square": 0.4, "lp": 0.2, "atk": 0.3, "decay": 0.8, "amp": 0.5}))
	sounds.dock = _wav(_mix(_tone(0.3, 150, 90, {"noise": 0.5, "lp": 0.2}), _tone(0.6, 600, 900, {"amp": 0.25}), 0.3))
	sounds.creak = _wav(_tone(1.2, 70, 55, {"square": 0.3, "noise": 0.3, "lp": 0.05, "vib": 0.08, "vibf": 3.0, "atk": 0.3, "amp": 0.6}))
	sounds.pulse = _wav(_mix(_tone(0.8, 1600, 100, {"square": 0.5, "decay": 1.2, "amp": 0.5}), _tone(0.8, 60, 40, {"amp": 0.6}), 0.0))
	sounds.bite = _wav(_mix(_tone(0.12, 300, 80, {"noise": 0.6, "lp": 0.4, "amp": 0.8}), _tone(0.2, 90, 50, {"square": 0.5, "amp": 0.6}), 0.05))
	sounds.chirp = _wav(_tone(0.2, 900, 1400, {"amp": 0.25}))
	# creature calls (each species has its own voice)
	sounds.call_glimmerfin = _wav(_tone(0.12, 2200, 2600, {"amp": 0.15}))
	sounds.call_reedkit = _wav(_tone(0.2, 700, 500, {"square": 0.2, "amp": 0.2}))
	sounds.call_lanternpip = _wav(_tone(0.3, 1800, 2400, {"vib": 0.02, "vibf": 12.0, "amp": 0.15}))
	sounds.call_chimejelly = _wav(_mix(_tone(1.0, 1568, 1568, {"decay": 2.5, "amp": 0.18}), _tone(1.0, 2093, 2093, {"decay": 2.5, "amp": 0.12}), 0.15))
	sounds.call_frondlurker = _wav(_tone(0.6, 160, 90, {"noise": 0.5, "lp": 0.1, "atk": 0.2, "amp": 0.6}))
	sounds.call_spinebar = _wav(_tone(0.4, 260, 200, {"square": 0.4, "vib": 0.1, "vibf": 20.0, "amp": 0.35}))
	sounds.call_razorwake = _wav(_tone(0.5, 500, 1200, {"square": 0.3, "noise": 0.2, "lp": 0.4, "curve": 0.4, "amp": 0.45}))
	sounds.call_cragscuttle = _wav(_mix(_mix(_tone(0.04, 3000, 2000, {"noise": 0.8, "amp": 0.4}), _tone(0.04, 3000, 2000, {"noise": 0.8, "amp": 0.4}), 0.09), _tone(0.04, 3000, 2000, {"noise": 0.8, "amp": 0.4}), 0.18))
	sounds.call_vaultback = _wav(_tone(3.5, 180, 70, {"vib": 0.02, "vibf": 2.0, "atk": 0.6, "decay": 1.2, "amp": 0.5}))
	sounds.call_cinderray = _wav(_tone(1.5, 90, 60, {"noise": 0.4, "lp": 0.06, "atk": 0.5, "amp": 0.6}))
	var maw := _tone(2.5, 110, 45, {"square": 0.5, "noise": 0.25, "lp": 0.12, "vib": 0.05, "vibf": 4.0, "atk": 0.4, "decay": 0.8, "amp": 0.7})
	for i in 6: maw = _mix(maw, _tone(0.03, 4000, 3000, {"noise": 0.9, "amp": 0.5}), 2.4 + i * 0.07)
	sounds.call_hollowmaw = _wav(maw)
	sounds.call_gloomwhisper = _wav(_mix(_tone(2.5, 330, 300, {"vib": 0.04, "vibf": 5.0, "atk": 0.8, "amp": 0.3}), _tone(2.5, 495, 450, {"vib": 0.04, "vibf": 5.0, "atk": 0.8, "amp": 0.2}), 0.3))
	# loops
	var n := RATE * 4; var a := PackedFloat32Array(); a.resize(n); var d := PackedFloat32Array(); d.resize(n); var e := PackedFloat32Array(); e.resize(RATE)
	var lp1 := 0.0; var lp2 := 0.0
	for i in n:
		var t := float(i) / RATE
		lp1 += ((randf() * 2.0 - 1.0) - lp1) * 0.02
		lp2 += ((randf() * 2.0 - 1.0) - lp2) * 0.004
		# loop-safe: frequencies are whole multiples of 0.25 Hz over a 4 s buffer
		a[i] = lp1 * 0.9 * (0.7 + 0.3 * sin(TAU * 0.25 * t)) + sin(TAU * 55.0 * t) * 0.05
		d[i] = lp2 * 2.5 + sin(TAU * 41.0 * t) * 0.12 * (0.6 + 0.4 * sin(TAU * 0.5 * t)) + sin(TAU * 61.5 * t) * 0.05
	for i in RATE:
		var t := float(i) / RATE
		e[i] = (sin(TAU * 90.0 * t) * 0.4 + signf(sin(TAU * 45.0 * t)) * 0.15 + (randf() - 0.5) * 0.15) * 0.6
	sounds.amb = _wav(a, true); sounds.amb_deep = _wav(d, true); sounds.engine = _wav(e, true)
