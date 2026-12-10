extends SceneTree
func _init():
	var W = load("res://scripts/world.gd").new()
	var t := Time.get_ticks_msec()
	W.bake()
	print("bake ms ", Time.get_ticks_msec() - t, " floor(0,0)=", W.floor_at(0,0), " trench=", W.floor_at(-230,560), " biome=", W.biome_at(Vector3(-380, -40, 130)).name, " cave pts ", W.cave_pts.size())
	var r = W.collide(Vector3(0, -30, 0), 0.5, Vector3(0, -5, 0)); print("collide ", r)
	quit()
