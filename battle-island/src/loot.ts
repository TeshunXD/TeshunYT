// World items and chests. Items are physical meshes that fall, bob and can be picked up.
import * as THREE from 'three';
import { ctx } from './ctx';
import { groundAt } from './collision';
import { type Item, itemColor, chestLoot, floorLoot, ammoFor } from './items';
import { lootSpots } from './world';
import { rng } from './util';
import { play } from './audio';
import { fx } from './fx';

export interface WItem { item: Item; mesh: THREE.Object3D; x: number; y: number; z: number; vy: number; vx: number; vz: number; alive: boolean; age: number }
export interface Chest { x: number; y: number; z: number; mesh: THREE.Group; open: boolean; ammo: boolean; glow: THREE.PointLight | null }
export const items: WItem[] = [];
export const chests: Chest[] = [];
const geo = { weapon: new THREE.BoxGeometry(0.9, 0.22, 0.22), consumable: new THREE.CylinderGeometry(0.2, 0.2, 0.42, 10), ammo: new THREE.BoxGeometry(0.4, 0.3, 0.3), mat: new THREE.OctahedronGeometry(0.28) };
const matCache = new Map<string, THREE.Material>();
const mat = (c: string) => { let m = matCache.get(c); if (!m) matCache.set(c, (m = new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.45, roughness: 0.4 }))); return m; };
const beamGeo = new THREE.CylinderGeometry(0.05, 0.25, 3, 6, 1, true);

export function spawnItem(item: Item, x: number, y: number, z: number, toss = true) {
  const g = new THREE.Group(), c = itemColor(item);
  const m = new THREE.Mesh(geo[item.kind], mat(c)); m.castShadow = true; g.add(m);
  if (item.kind === 'weapon' && item.rarity >= 2) { const b = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.25, depthWrite: false })); b.position.y = 1.4; g.add(b); }
  g.position.set(x, y, z); ctx.scene.add(g);
  const a = Math.random() * Math.PI * 2, s = toss ? 2 + Math.random() * 2 : 0;
  const w: WItem = { item, mesh: g, x, y, z, vy: toss ? 4 : 0, vx: Math.cos(a) * s, vz: Math.sin(a) * s, alive: true, age: 0 };
  items.push(w); return w;
}
export function removeItem(w: WItem) { w.alive = false; ctx.scene.remove(w.mesh); const i = items.indexOf(w); if (i >= 0) items.splice(i, 1); }

const chestBody = new THREE.BoxGeometry(1.2, 0.7, 0.8), chestLid = new THREE.BoxGeometry(1.24, 0.22, 0.84);
export function populateLoot(seed: number) {
  for (const w of [...items]) removeItem(w); for (const c of chests) ctx.scene.remove(c.mesh); chests.length = 0;
  const r = rng(seed);
  const gold = new THREE.MeshStandardMaterial({ color: 0xffc23d, emissive: 0x8a5a00, emissiveIntensity: 0.5, metalness: 0.6, roughness: 0.3 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x5a3b8c, roughness: 0.6 }), ammoM = new THREE.MeshStandardMaterial({ color: 0x4d6b3a, roughness: 0.8 });
  let lights = 0;
  for (const s of lootSpots) {
    if (r() < 0.2) continue;
    if (s.kind === 'chest' || s.kind === 'ammo') {
      const g = new THREE.Group(), isAmmo = s.kind === 'ammo';
      const b = new THREE.Mesh(chestBody, isAmmo ? ammoM : wood); b.position.y = 0.35; const l = new THREE.Mesh(chestLid, isAmmo ? ammoM : gold); l.position.y = 0.8; l.name = 'lid';
      b.castShadow = l.castShadow = true; g.add(b, l);
      if (isAmmo) g.scale.set(0.8, 0.6, 0.8);
      const jx = (r() - 0.5) * 1.5, jz = (r() - 0.5) * 1.5;
      g.position.set(s.x + jx, s.y, s.z + jz); g.rotation.y = Math.floor(r() * 4) * Math.PI / 2; ctx.scene.add(g);
      let glow: THREE.PointLight | null = null;
      if (!isAmmo && lights++ < 24) { glow = new THREE.PointLight(0xffc23d, 4, 6); glow.position.set(0, 1.2, 0); g.add(glow); }
      chests.push({ x: s.x + jx, y: s.y, z: s.z + jz, mesh: g, open: false, ammo: isAmmo, glow });
    } else for (const it of floorLoot(r)) spawnItem(it, s.x + (r() - 0.5) * 2, s.y + 0.3, s.z + (r() - 0.5) * 2, false);
  }
}
export function openChest(c: Chest) {
  if (c.open) return; c.open = true;
  const lid = c.mesh.getObjectByName('lid'); if (lid) { lid.position.set(0, 0.95, -0.35); lid.rotation.x = -1.2; }
  if (c.glow) c.glow.intensity = 0;
  const r = rng((Math.random() * 1e9) | 0);
  const loot = c.ammo ? [ammoFor((['light', 'medium', 'heavy', 'shells'] as const)[Math.floor(r() * 4)], 2), ammoFor('medium')] : chestLoot(r);
  for (const it of loot) spawnItem(it, c.x, c.y + 1, c.z);
  play(c.ammo ? 'pickup' : 'chest', c); fx.burst(c.x, c.y + 1, c.z, 0xffd36b, 20, 3, 0.08, 2, 0.8);
}
export function updateLoot(dt: number) {
  for (const w of items) {
    w.age += dt;
    if (w.vx || w.vz || w.vy) {
      w.vy -= 20 * dt; w.x += w.vx * dt; w.z += w.vz * dt; w.y += w.vy * dt;
      const g = groundAt(w.x, w.z, w.y + 0.5).y;
      if (w.y < g + 0.3) { w.y = g + 0.3; w.vy = 0; w.vx *= 0.5; w.vz *= 0.5; if (Math.abs(w.vx) < 0.1) w.vx = w.vz = 0; }
    }
    w.mesh.position.set(w.x, w.y + Math.sin(w.age * 2.5) * 0.08 + 0.2, w.z); w.mesh.children[0].rotation.y = w.age * 1.5;
  }
}
export function nearestItem(x: number, y: number, z: number, r = 2.4) {
  let best: WItem | null = null, bd = r;
  for (const w of items) { const d = Math.hypot(w.x - x, w.z - z, (w.y - y - 0.5) * 0.6); if (d < bd) { bd = d; best = w; } }
  return best;
}
export function nearestChest(x: number, y: number, z: number, r = 2.6) {
  let best: Chest | null = null, bd = r;
  for (const c of chests) { if (c.open) continue; const d = Math.hypot(c.x - x, c.z - z, (c.y - y) * 0.8); if (d < bd) { bd = d; best = c; } }
  return best;
}
