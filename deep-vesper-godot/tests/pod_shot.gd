extends Node
func _ready() -> void:
	var M = load("res://main.tscn").instantiate(); add_child(M)
	while M.state == "boot": await get_tree().process_frame
	M.new_game(); M.ui.fade_rect.color.a = 0.0
	for i in 10: await get_tree().process_frame
	get_viewport().get_texture().get_image().save_png("res://tests/out/pod_view.png")
	Game.player.pitch = 0.9
	for i in 5: await get_tree().process_frame
	get_viewport().get_texture().get_image().save_png("res://tests/out/pod_up.png")
	get_tree().quit()
