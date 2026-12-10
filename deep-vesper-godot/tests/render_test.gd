extends Node3D
# Renders a few biome views to PNGs for visual checks. Run with: godot --path . res://tests/render_test.tscn
func _ready():
	var t0 := Time.get_ticks_msec()
	World.bake(); print("bake ", Time.get_ticks_msec() - t0)
	var cam := Camera3D.new(); cam.far = 1400.0; add_child(cam)
	var oc := Ocean.new(); add_child(oc); oc.build(cam); print("build ", Time.get_ticks_msec() - t0)
	var views := [["sunlit", Vector3(30, -12, 40), Vector3(0, -20, 0)], ["kelp", Vector3(-360, -30, 120), Vector3(-400, -45, 140)], ["crimson", Vector3(40, -95, -400), Vector3(60, -115, -440)], ["cave", Vector3(-40, -165, -500), Vector3(40, -175, -520)], ["thermal", Vector3(360, -190, 400), Vector3(390, -225, 450)], ["surface", Vector3(0, 2, 60), Vector3(0, 0, 0)]]
	for v in views:
		cam.global_position = v[1]; cam.look_at(v[2])
		for i in 4: oc.update(0.05, cam, ""); await get_tree().process_frame
		get_viewport().get_texture().get_image().save_png("res://tests/out/%s.png" % v[0])
		print("shot ", v[0])
	get_tree().quit()
