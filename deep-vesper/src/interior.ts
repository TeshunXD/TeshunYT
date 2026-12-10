// Walkable interiors (escape pod, base modules, the Wayfarer deck). Boxes are in the anchor's local space,
// so an interior can move (the pod bobs, the Wayfarer drives) and the player moves with it.
import * as THREE from 'three';

export interface Interior {
  id: string;
  anchor: THREE.Object3D;
  boxes: THREE.Box3[];
  ladders?: THREE.Box3[];
  pools?: THREE.Box3[]; // stepping in drops you into the water (moonpool)
  air: () => boolean;
  exitTo: (local: THREE.Vector3) => THREE.Vector3; // world point to drop the player at when leaving through a hatch
  name: string;
}
const R = 0.32;
const tmp = new THREE.Vector3();
/** True if a standing body (feet at p, radius R) fits within the union of the boxes. */
export function fits(it: Interior, p: THREE.Vector3) {
  const pts = [[0, 0], [R, 0], [-R, 0], [0, R], [0, -R]];
  for (const [dx, dz] of pts) {
    let ok = false;
    for (const b of it.boxes) { tmp.set(p.x + dx, p.y + 0.15, p.z + dz); if (b.containsPoint(tmp)) { ok = true; break; } }
    if (!ok) return false;
  }
  return true;
}
/** Floor height under p: the lowest min.y of boxes that contain p horizontally and are at or below p. */
export function floorUnder(it: Interior, p: THREE.Vector3) {
  let best = -Infinity;
  for (const b of it.boxes) if (p.x >= b.min.x && p.x <= b.max.x && p.z >= b.min.z && p.z <= b.max.z && b.min.y <= p.y + 0.3 && b.max.y > p.y) best = Math.max(best, b.min.y);
  return best;
}
export function onLadder(it: Interior, p: THREE.Vector3) { return !!it.ladders?.some(b => b.containsPoint(tmp.set(p.x, p.y + 0.5, p.z))); }
export function inPool(it: Interior, p: THREE.Vector3) { return !!it.pools?.some(b => b.containsPoint(tmp.set(p.x, p.y + 0.1, p.z))); }
export const toWorld = (it: Interior, local: THREE.Vector3, out = new THREE.Vector3()) => out.copy(local).applyMatrix4(it.anchor.matrixWorld);
export const toLocal = (it: Interior, world: THREE.Vector3, out = new THREE.Vector3()) => out.copy(world).applyMatrix4(new THREE.Matrix4().copy(it.anchor.matrixWorld).invert());
export const anchorYaw = (it: Interior) => { const e = new THREE.Euler().setFromQuaternion(it.anchor.getWorldQuaternion(new THREE.Quaternion()), 'YXZ'); return e.y; };
