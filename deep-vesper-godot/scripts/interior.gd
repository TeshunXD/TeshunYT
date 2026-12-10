class_name Interior
extends RefCounted
## A walkable interior (escape pod, habitat, Wayfarer deck). Boxes are in the anchor's local space,
## so an interior can move (the pod bobs, the Wayfarer drives) and the player moves with it.

const R := 0.32
var id := ""
var title := ""
var anchor: Node3D
var boxes: Array = []   # AABB
var ladders: Array = [] # AABB
var pools: Array = []   # AABB: stepping in drops you into the water
var air: Callable
var exit_to: Callable   # (local: Vector3) -> world Vector3

func _init(i: String, t: String, a: Node3D) -> void:
	id = i; title = t; anchor = a; air = func(): return true

func _inside(p: Vector3) -> bool:
	for b in boxes:
		if (b as AABB).grow(0.001).has_point(p): return true
	return false

## True if a standing body (feet at p) fits within the union of the boxes.
func fits(p: Vector3) -> bool:
	for o in [Vector2.ZERO, Vector2(R, 0), Vector2(-R, 0), Vector2(0, R), Vector2(0, -R)]:
		if not _inside(Vector3(p.x + o.x, p.y + 0.15, p.z + o.y)): return false
	return true

func floor_under(p: Vector3) -> float:
	var best := -INF
	for b in boxes:
		var a: AABB = b
		if p.x >= a.position.x and p.x <= a.end.x and p.z >= a.position.z and p.z <= a.end.z and a.position.y <= p.y + 0.3 and a.end.y > p.y:
			best = maxf(best, a.position.y)
	return best

func on_ladder(p: Vector3) -> bool:
	for b in ladders:
		if (b as AABB).has_point(p + Vector3(0, 0.5, 0)): return true
	return false

func in_pool(p: Vector3) -> bool:
	for b in pools:
		if (b as AABB).has_point(p + Vector3(0, 0.1, 0)): return true
	return false

func to_world(local: Vector3) -> Vector3: return anchor.global_transform * local
func to_local(world: Vector3) -> Vector3: return anchor.global_transform.affine_inverse() * world
func yaw() -> float: return anchor.global_transform.basis.get_euler().y
