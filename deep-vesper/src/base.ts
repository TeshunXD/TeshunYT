// Modular habitat building: grid placement with preview, attachments, interior items, power, oxygen, integrity,
// storage, deconstruction, and walkable interiors generated from the connected modules.
import * as THREE from 'three';
import { G } from './ctx';
import { PIECES, PIECE, PieceId, ITEMS } from './data';
import { floorAt, raycast, addSolid, removeSolid, Solid, inCave } from './world';
import { Interior } from './interior';
import { Container } from './inventory';
import { vents, oceanMat } from './scene';
import { clamp } from './util';

export const CELL = 6, CH = 4.5, FLOOR = -1.6;
type Face = 'px' | 'nx' | 'pz' | 'nz';
const FACES: Face[] = ['px', 'nx', 'pz', 'nz'];
const FDIR: Record<Face, [number, number]> = { px: [1, 0], nx: [-1, 0], pz: [0, 1], nz: [0, -1] };
interface Attach { face: Face; type: PieceId }
interface Item { id: number; type: PieceId; lx: number; ly: number; lz: number; rot: number; store?: Container }
export interface Module { id: number; type: PieceId; i: number; j: number; k: number; rot: number; hp: number; attach: Attach[]; items: Item[]; mesh: THREE.Group; solid: Solid | null }
interface Outside { id: number; type: PieceId; x: number; y: number; z: number; rot: number; mesh: THREE.Group }
export interface BaseInfo { id: string; mods: Module[]; power: number; gen: number; use: number; energy: number; cap: number; integrity: number; air: boolean; interior: Interior; depth: number }

const mods = new Map<string, Module>(); const outs: Outside[] = []; let nextId = 1;
export let bases: BaseInfo[] = [];
const ck = (i: number, j: number, k: number) => `${i},${j},${k}`;
const center = (m: { i: number; j: number; k: number }) => new THREE.Vector3(m.i * CELL, m.k * CH, m.j * CELL);
const anchor = new THREE.Object3D(); anchor.updateMatrixWorld();
const energyStore: Record<string, number> = {};

// ---------- materials ----------
const M = {
  hull: () => oceanMat({ color: 0xc8ccd4, roughness: 0.45, metalness: 0.4, side: THREE.DoubleSide }),
  dark: () => oceanMat({ color: 0x3a4250, roughness: 0.7, metalness: 0.3, side: THREE.DoubleSide }),
  glass: () => new THREE.MeshStandardMaterial({ color: 0x9fe0ff, transparent: true, opacity: 0.25, roughness: 0.05, metalness: 0.1, side: THREE.DoubleSide, depthWrite: false }),
  strip: () => new THREE.MeshBasicMaterial({ color: 0x9fe8ff }),
  ghostOk: new THREE.MeshBasicMaterial({ color: 0x40ff90, transparent: true, opacity: 0.35, depthWrite: false }),
  ghostBad: new THREE.MeshBasicMaterial({ color: 0xff4040, transparent: true, opacity: 0.35, depthWrite: false }),
};
const hullM = M.hull(), darkM = M.dark(), glassM = M.glass(), stripM = M.strip();

function hasNeighbor(m: { i: number; j: number; k: number }, f: Face) { const [di, dj] = FDIR[f]; const n = mods.get(ck(m.i + di, m.j + dj, m.k)); return !!n && connects(n, f === 'px' ? 'nx' : f === 'nx' ? 'px' : f === 'pz' ? 'nz' : 'pz') && connects(m as Module, f); }
function connects(m: { type: PieceId; rot: number }, f: Face) {
  if (m.type === 'foundation') return false;
  if (m.type === 'corridor' || m.type === 'ladder') return m.rot === 0 ? f === 'px' || f === 'nx' : f === 'pz' || f === 'nz';
  return true;
}
/** Builds the visual for a cell module, hiding walls that open onto connected neighbours. */
function buildModuleMesh(m: Module) {
  const g = m.mesh; g.clear(); g.position.copy(center(m));
  const wall = (f: Face, h: number, w = CELL) => { const pl = new THREE.Mesh(new THREE.PlaneGeometry(w, h), hullM); const [di, dj] = FDIR[f]; pl.position.set(di * CELL / 2, FLOOR + h / 2, dj * CELL / 2); pl.rotation.y = di ? Math.PI / 2 : 0; return pl; };
  const floor = (w: number, d: number) => { const f = new THREE.Mesh(new THREE.BoxGeometry(w, 0.2, d), darkM); f.position.y = FLOOR - 0.1; return f; };
  const strip = (len: number, ry: number, y: number) => { const s = new THREE.Mesh(new THREE.BoxGeometry(len, 0.06, 0.06), stripM); s.position.y = y; s.rotation.y = ry; return s; };
  const below = mods.get(ck(m.i, m.j, m.k - 1));
  switch (m.type) {
    case 'foundation': {
      const f = new THREE.Mesh(new THREE.BoxGeometry(CELL, 0.6, CELL), darkM); f.position.y = FLOOR - 0.5; g.add(f);
      const fy = floorAt(g.position.x, g.position.z) - g.position.y;
      for (const [x, z] of [[-2.6, -2.6], [2.6, -2.6], [-2.6, 2.6], [2.6, 2.6]]) { const h = Math.max(0.2, FLOOR - 0.8 - fy); const l = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.35, h), darkM); l.position.set(x, FLOOR - 0.8 - h / 2, z); g.add(l); }
      break;
    }
    case 'corridor': case 'ladder': {
      const tube = new THREE.CylinderGeometry(1.5, 1.5, CELL, 14, 1, true); tube.rotateZ(Math.PI / 2); const t = new THREE.Mesh(tube, hullM); t.position.y = FLOOR + 1.35; t.rotation.y = m.rot ? Math.PI / 2 : 0; g.add(t);
      const fl = floor(m.rot ? 1.9 : CELL, m.rot ? CELL : 1.9); g.add(fl); g.add(strip(CELL, m.rot ? Math.PI / 2 : 0, FLOOR + 2.7));
      for (const s of [-2.2, 0, 2.2]) { const ring = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.1, 6, 16), darkM); ring.rotation.y = m.rot ? 0 : Math.PI / 2; ring.position.set(m.rot ? 0 : s, FLOOR + 1.35, m.rot ? s : 0); g.add(ring); }
      if (m.type === 'ladder') { const sh = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, CH, 12, 1, true), hullM); sh.position.y = FLOOR + 1.35 + CH / 2; g.add(sh); for (let y = 0; y < 5; y++) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.06, 0.06), stripM); r.position.set(0, FLOOR + 0.5 + y * 0.9, -0.9); g.add(r); } }
      break;
    }
    case 'room': case 'moonpool': {
      for (const f of FACES) if (!hasNeighbor(m, f)) g.add(wall(f, 3.6)); else { const lintel = wall(f, 0.9); lintel.position.y = FLOOR + 3.15; g.add(lintel); for (const s of [-1, 1]) { const side = wall(f, 3.6, 1.8); const [di, dj] = FDIR[f]; side.position.x += dj ? s * 2.1 : 0; side.position.z += di ? s * 2.1 : 0; g.add(side); } }
      const ceil = new THREE.Mesh(new THREE.BoxGeometry(CELL, 0.2, CELL), hullM); ceil.position.y = FLOOR + 3.7; if (!mods.get(ck(m.i, m.j, m.k + 1))?.type.match(/room|moonpool/)) g.add(ceil);
      if (m.type === 'room') { if (below?.type !== 'ladder') g.add(floor(CELL, CELL)); }
      else { for (const [x, z, w, d] of [[0, -2.4, 6, 1.2], [0, 2.4, 6, 1.2], [-2.4, 0, 1.2, 3.6], [2.4, 0, 1.2, 3.6]]) { const f = new THREE.Mesh(new THREE.BoxGeometry(w, 0.2, d), darkM); f.position.set(x, FLOOR - 0.1, z); g.add(f); } const water = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 3.6), new THREE.MeshBasicMaterial({ color: 0x2aa0c0, transparent: true, opacity: 0.6 })); water.rotation.x = -Math.PI / 2; water.position.y = FLOOR - 0.4; g.add(water); }
      g.add(strip(CELL - 0.4, 0, FLOOR + 3.5), strip(CELL - 0.4, Math.PI / 2, FLOOR + 3.5));
      break;
    }
    case 'observatory': {
      if (below?.type !== 'ladder') g.add(floor(CELL, CELL));
      const d = new THREE.Mesh(new THREE.SphereGeometry(3, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), glassM); d.position.y = FLOOR + 0.6; g.add(d);
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 0.8, 20, 1, true), hullM); ring.position.y = FLOOR + 0.2; g.add(ring);
      break;
    }
  }
  for (const a of m.attach) g.add(attachMesh(a));
  for (const it of m.items) g.add(itemMesh(it));
  if (m.type !== 'foundation') { const l = new THREE.PointLight(0xdff4ff, 6, 9, 1.5); l.position.y = FLOOR + 2.8; l.visible = false; l.userData.cabin = true; g.add(l); }
}
function attachMesh(a: Attach) {
  const g = new THREE.Group(); const [di, dj] = FDIR[a.face]; g.position.set(di * (CELL / 2 + 0.02), FLOOR + 1.5, dj * (CELL / 2 + 0.02)); g.rotation.y = di ? Math.PI / 2 : 0;
  if (a.type === 'hatch') { const d = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.2, 16), darkM); d.rotation.x = Math.PI / 2; const r = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.08, 6, 18), new THREE.MeshBasicMaterial({ color: 0x40ff90 })); g.add(d, r); }
  if (a.type === 'window') { const w = new THREE.Mesh(new THREE.CircleGeometry(1.1, 18), new THREE.MeshBasicMaterial({ color: 0xbff0ff, transparent: true, opacity: 0.55, side: THREE.DoubleSide })); const r = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.09, 6, 18), darkM); g.add(w, r); }
  if (a.type === 'brace') { for (const s of [-1, 1]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.25, 3.4, 0.25), darkM); b.position.x = s * 1.6; g.add(b); } const c = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.25, 0.25), darkM); g.add(c); }
  return g;
}
function itemMesh(it: Item) {
  const g = new THREE.Group(); g.position.set(it.lx, it.ly, it.lz); g.rotation.y = it.rot;
  const box = (w: number, h: number, d: number, col: number, em = 0, y = h / 2) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: col, emissive: em, emissiveIntensity: 0.6 })); m.position.y = y; g.add(m); return m; };
  if (it.type === 'locker') { box(0.9, 2, 0.6, 0x8090a0); box(0.05, 1.6, 0.02, 0x40a0ff, 0x40a0ff, 1).position.z = 0.31; }
  if (it.type === 'fabricator') { box(1.2, 1.4, 0.6, 0x30404a); box(0.8, 0.5, 0.02, 0x10a0ff, 0x10a0ff, 1.1).position.z = 0.31; }
  if (it.type === 'lab') { box(1.6, 0.9, 0.8, 0x506070); box(0.5, 0.3, 0.5, 0xa0ffd0, 0x60ffa0, 1.05); }
  if (it.type === 'bed') { box(2, 0.5, 1, 0x506070); box(1.9, 0.15, 0.95, 0x6080c0, 0, 0.55); }
  return g;
}
function outsideMesh(o: Outside) {
  const g = new THREE.Group(); g.position.set(o.x, o.y, o.z); g.rotation.y = o.rot;
  if (o.type === 'solar') { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 1.6), darkM); p.position.y = 0.8; const pan = new THREE.Mesh(new THREE.BoxGeometry(3, 0.1, 2), new THREE.MeshStandardMaterial({ color: 0x1a3a8a, metalness: 0.6, roughness: 0.3, emissive: 0x081a40 })); pan.position.y = 1.7; pan.rotation.x = -0.4; g.add(p, pan); }
  if (o.type === 'thermal') { const t = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 1.2, 4, 8), darkM); t.position.y = 2; const r = new THREE.Mesh(new THREE.TorusGeometry(1, 0.15, 6, 12), new THREE.MeshBasicMaterial({ color: 0xff8030 })); r.rotation.x = Math.PI / 2; r.position.y = 3.2; g.add(t, r); }
  return g;
}
function solidFor(m: Module): Solid | null {
  const c = center(m); const s = (hx: number, hy: number, hz: number, dy = 0) => addSolid({ kind: 'box', x: c.x, y: c.y + dy, z: c.z, r: 0, hx, hy, hz, tag: m });
  if (m.type === 'foundation') return s(3, 0.4, 3, FLOOR - 0.5);
  if (m.type === 'corridor' || m.type === 'ladder') return m.rot ? s(1.5, 1.5, 3, FLOOR + 1.35) : s(3, 1.5, 1.5, FLOOR + 1.35);
  if (m.type === 'moonpool') return null; // open from below so vehicles can surface into it
  return s(3, 1.9, 3, FLOOR + 1.8);
}

// ---------- add/remove & recompute ----------
function addModule(type: PieceId, i: number, j: number, k: number, rot: number, extra: Partial<Module> = {}) {
  const m: Module = { id: nextId++, type, i, j, k, rot, hp: 100, attach: [], items: [], mesh: new THREE.Group(), solid: null, ...extra };
  if (extra.id) nextId = Math.max(nextId, extra.id + 1);
  mods.set(ck(i, j, k), m); G.scene.add(m.mesh); m.solid = solidFor(m); return m;
}
function removeModule(m: Module) { mods.delete(ck(m.i, m.j, m.k)); G.scene.remove(m.mesh); if (m.solid) removeSolid(m.solid); }
function rebuildAll() { for (const m of mods.values()) buildModuleMesh(m); recompute(); }
function recompute() {
  const seen = new Set<Module>(); const out: BaseInfo[] = [];
  for (const m of mods.values()) {
    if (seen.has(m)) continue; const comp: Module[] = []; const st = [m]; seen.add(m);
    while (st.length) { const c = st.pop()!; comp.push(c);
      const nb: Module[] = [];
      for (const f of FACES) if (hasNeighbor(c, f)) { const [di, dj] = FDIR[f]; nb.push(mods.get(ck(c.i + di, c.j + dj, c.k))!); }
      const up = mods.get(ck(c.i, c.j, c.k + 1)), dn = mods.get(ck(c.i, c.j, c.k - 1));
      if (up && (c.type === 'ladder' || c.type === 'foundation' || up.type === 'foundation')) nb.push(up); if (dn && (dn.type === 'ladder' || dn.type === 'foundation' || c.type === 'foundation')) nb.push(dn);
      for (const n of nb) if (!seen.has(n)) { seen.add(n); st.push(n); } }
    const id = 'base_' + Math.min(...comp.map(c => c.id));
    const live = comp.filter(c => c.type !== 'foundation');
    const it: Interior = { id, name: 'Habitat', anchor, boxes: [], ladders: [], pools: [], air: () => !!bases.find(b => b.id === id)?.air, exitTo: (l) => exitPoint(id, l) };
    for (const c of live) {
      const p = center(c); const b = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => new THREE.Box3(new THREE.Vector3(p.x + x0, p.y + y0, p.z + z0), new THREE.Vector3(p.x + x1, p.y + y1, p.z + z1));
      if (c.type === 'corridor' || c.type === 'ladder') it.boxes.push(c.rot ? b(-0.95, FLOOR, -3, 0.95, FLOOR + 2.7, 3) : b(-3, FLOOR, -0.95, 3, FLOOR + 2.7, 0.95));
      else it.boxes.push(b(-2.85 - (hasNeighbor(c, 'nx') ? 0.15 : 0), FLOOR, -2.85 - (hasNeighbor(c, 'nz') ? 0.15 : 0), 2.85 + (hasNeighbor(c, 'px') ? 0.15 : 0), FLOOR + 3.5, 2.85 + (hasNeighbor(c, 'pz') ? 0.15 : 0)));
      if (c.type === 'ladder') { const sh = b(-0.9, FLOOR, -0.9, 0.9, FLOOR + CH + 0.4, 0.9); it.boxes.push(sh); it.ladders!.push(sh); }
      if (c.type === 'moonpool') it.pools!.push(b(-1.6, FLOOR - 0.5, -1.6, 1.6, FLOOR + 0.3, 1.6));
    }
    // block floor items' footprint is ignored for simplicity; walls are the boxes
    const depth = -Math.max(...comp.map(c => center(c).y));
    let integ = 10; for (const c of comp) { integ += PIECE(c.type).integrity; for (const a of c.attach) integ += PIECE(a.type).integrity; }
    integ -= live.length * depth / 140;
    let gen = 0, use = live.length * 0.15; const sunK = clamp(G.flags.sunK ?? 1, 0, 1);
    for (const c of comp) for (const itx of c.items) use += -(PIECE(itx.type).power || 0) * 0 + (itx.type === 'fabricator' || itx.type === 'lab' ? 0.1 : 0);
    for (const o of outs) if (comp.some(c => center(c).distanceTo(new THREE.Vector3(o.x, o.y, o.z)) < 35)) {
      if (o.type === 'solar') gen += 3 * sunK * clamp(1 + o.y / 120, 0, 1);
      if (o.type === 'thermal') gen += vents.some(v => Math.hypot(v.x - o.x, v.z - o.z) < 30) ? 6 : 0;
    }
    const cap = 100 + live.filter(c => c.type === 'room' || c.type === 'moonpool').length * 50;
    out.push({ id, mods: comp, power: gen - use, gen, use, energy: energyStore[id] ?? 30, cap, integrity: Math.round(integ * 10) / 10, air: false, interior: it, depth });
  }
  bases = out;
  // keep the player's interior reference pointing at the current walkable volume after rebuilds
  const P = G.player; if (P?.interior && P.interior.id.startsWith('base_')) { const pw = P.pos as THREE.Vector3; const nb = out.find(b => b.interior.boxes.some(bx => bx.distanceToPoint(pw) < 2.5)); if (nb) P.interior = nb.interior; }
}
function exitPoint(baseId: string, local: THREE.Vector3) {
  const b = bases.find(x => x.id === baseId); if (!b) return local.clone();
  let best: THREE.Vector3 | null = null, bd = 1e9;
  for (const m of b.mods) for (const a of m.attach) if (a.type === 'hatch') { const c = center(m); const [di, dj] = FDIR[a.face]; const p = new THREE.Vector3(c.x + di * (CELL / 2 + 1.4), c.y + FLOOR + 1.4, c.z + dj * (CELL / 2 + 1.4)); const d = p.distanceTo(local); if (d < bd) { bd = d; best = p; } }
  return best || local.clone().add(new THREE.Vector3(0, -4, 0));
}

// ---------- placement ----------
export const build = { sel: 'corridor' as PieceId, rot: 0, ghost: null as THREE.Group | null, valid: false, why: '', target: null as any, holdQ: 0 };
function ghostFor(type: PieceId, rot: number) {
  const g = new THREE.Group(); const def = PIECE(type); let geo: THREE.BufferGeometry;
  if (def.kind === 'cell') geo = type === 'corridor' || type === 'ladder' ? new THREE.BoxGeometry(rot ? 3 : 6, 3, rot ? 6 : 3) : type === 'foundation' ? new THREE.BoxGeometry(6, 0.6, 6) : new THREE.BoxGeometry(6, 3.8, 6);
  else if (def.kind === 'attach') geo = new THREE.CylinderGeometry(1, 1, 0.3, 14).rotateX(Math.PI / 2);
  else geo = type === 'solar' ? new THREE.BoxGeometry(3, 1.8, 2) : type === 'thermal' ? new THREE.CylinderGeometry(1, 1.2, 4, 8) : new THREE.BoxGeometry(1.2, 1.6, 0.8);
  const m = new THREE.Mesh(geo, M.ghostOk); g.add(m); g.userData.mesh = m; return g;
}
function pickModule(o: THREE.Vector3, d: THREE.Vector3, reach: number) {
  const ray = new THREE.Ray(o, d); let best: Module | null = null, bt = reach; const hp = new THREE.Vector3();
  for (const m of mods.values()) { const c = center(m); if (c.distanceTo(o) > reach + 6) continue; const box = new THREE.Box3(c.clone().add(new THREE.Vector3(-3, FLOOR - 0.8, -3)), c.clone().add(new THREE.Vector3(3, FLOOR + 3.8, 3))); const h = ray.intersectBox(box, hp); if (h) { const t = h.distanceTo(o); if (t < bt) { bt = t; best = m; } } }
  return best ? { m: best, t: bt, p: o.clone().addScaledVector(d, bt) } : null;
}
function faceOf(m: Module, p: THREE.Vector3): Face { const c = center(m); const dx = p.x - c.x, dz = p.z - c.z; return Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 'px' : 'nx') : dz > 0 ? 'pz' : 'nz'; }
const camO = new THREE.Vector3(), camD = new THREE.Vector3();
export function updateBuild(dt: number, active: boolean) {
  if (!active) { if (build.ghost) { G.scene.remove(build.ghost); build.ghost = null; } build.target = null; return; }
  const cam = G.camera as THREE.PerspectiveCamera; camO.copy(cam.position); cam.getWorldDirection(camD);
  const def = PIECE(build.sel); const P = G.player; const inside = !!P.interior;
  if (!build.ghost || build.ghost.userData.type !== build.sel || build.ghost.userData.rot !== build.rot) { if (build.ghost) G.scene.remove(build.ghost); build.ghost = ghostFor(build.sel, build.rot); build.ghost.userData.type = build.sel; build.ghost.userData.rot = build.rot; G.scene.add(build.ghost); }
  let ok = false, why = '', tgt: any = null; const g = build.ghost;
  const unlocked = !def.locked || G.inv.unlocked.has('p_' + def.id);
  if (def.kind === 'cell') {
    if (inside) why = 'Build modules from outside';
    else {
      const hit = pickModule(camO, camD, 18); let i: number, j: number, k: number;
      if (hit) { const f = faceOf(hit.m, hit.p); const c = center(hit.m); const up = hit.p.y > c.y + FLOOR + 3.2, dn = hit.p.y < c.y + FLOOR - 0.3; i = hit.m.i + (up || dn ? 0 : FDIR[f][0]); j = hit.m.j + (up || dn ? 0 : FDIR[f][1]); k = hit.m.k + (up ? 1 : dn ? -1 : 0); }
      else { const t = raycast(camO, camD, 18, 0.4); const p = camO.clone().addScaledVector(camD, t < 0 ? 10 : Math.max(4, t - 1)); i = Math.round(p.x / CELL); j = Math.round(p.z / CELL); k = Math.round((p.y + (build.sel === 'foundation' ? 2 : 0) - FLOOR - 1) / CH); }
      const c = center({ i, j, k }); g.position.copy(c).add(new THREE.Vector3(0, build.sel === 'foundation' ? FLOOR - 0.5 : FLOOR + 1.6, 0)); g.rotation.set(0, 0, 0);
      const fl = floorAt(c.x, c.z);
      if (mods.has(ck(i, j, k))) why = 'Space occupied';
      else if (c.y + FLOOR + 3.8 > -1) why = 'Must be underwater';
      else if (build.sel !== 'foundation' && fl > c.y + FLOOR + 0.6) why = 'Blocked by terrain';
      else if (build.sel === 'foundation' && (fl > c.y + FLOOR + 0.5 || fl < c.y + FLOOR - 4)) why = 'Foundations must sit on the seafloor';
      else if (inCave(c.x, c.y, c.z) > -10 && c.y < fl) why = 'Cannot build in caves';
      else if (c.distanceTo(camO) > 22) why = 'Too far';
      else if (build.sel === 'ladder' && !mods.get(ck(i, j, k + 1)) && false) why = '';
      else ok = true;
      tgt = { kind: 'cell', i, j, k };
    }
  } else if (def.kind === 'attach') {
    const hit = inside ? null : pickModule(camO, camD, 10);
    if (!hit) why = inside ? 'Place from outside' : 'Aim at a module wall';
    else { const f = faceOf(hit.m, hit.p); const c = center(hit.m); const [di, dj] = FDIR[f]; g.position.set(c.x + di * 3.1, c.y + FLOOR + 1.5, c.z + dj * 3.1); g.rotation.y = di ? Math.PI / 2 : 0;
      if (hit.m.type === 'foundation') why = 'Not on foundations'; else if (hit.m.type === 'observatory' && build.sel !== 'hatch') why = 'The dome is all window already'; else if (hasNeighbor(hit.m, f)) why = 'Wall is a connection'; else if (hit.m.attach.some(a => a.face === f)) why = 'Wall already fitted'; else if ((hit.m.type === 'corridor' || hit.m.type === 'ladder') && connects(hit.m, f)) why = 'Corridor end must stay open'; else ok = true;
      tgt = { kind: 'attach', m: hit.m, face: f }; }
  } else if (def.kind === 'interior') {
    if (!inside || !P.interior.id.startsWith('base_')) why = 'Place inside a habitat';
    else { const t = new THREE.Vector3(); const p = camO.clone(); let found: Module | null = null;
      for (let s = 0.5; s < 5; s += 0.1) { t.copy(p).addScaledVector(camD, s); const m = moduleAtWorld(t); if (m && t.y <= center(m).y + FLOOR + 0.05) { found = m; break; } }
      if (!found) why = 'Aim at the floor';
      else { const c = center(found); t.x = Math.round(t.x * 2) / 2; t.z = Math.round(t.z * 2) / 2; g.position.set(t.x, c.y + FLOOR + 0.8, t.z); g.rotation.y = build.rot * Math.PI / 2;
        if (found.type === 'corridor' || found.type === 'ladder') why = 'Needs a room'; else if (found.type === 'moonpool' && Math.abs(t.x - c.x) < 2 && Math.abs(t.z - c.z) < 2) why = 'Not over the pool'; else if (found.items.some(x => Math.hypot(x.lx - (t.x - c.x), x.lz - (t.z - c.z)) < 1.2)) why = 'Too close to another item'; else ok = true;
        tgt = { kind: 'item', m: found, lx: t.x - c.x, lz: t.z - c.z }; } }
  } else {
    const t = raycast(camO, camD, 20, 0.3);
    if (inside || t < 0) why = 'Aim at the seafloor';
    else { const p = camO.clone().addScaledVector(camD, t); p.y = floorAt(p.x, p.z); g.position.copy(p).add(new THREE.Vector3(0, build.sel === 'thermal' ? 2 : 1, 0)); g.rotation.y = build.rot * Math.PI / 2;
      const nearBase = [...mods.values()].some(m => center(m).distanceTo(p) < 30);
      if (!nearBase) why = 'Must be within 30 m of a habitat'; else if (build.sel === 'thermal' && !vents.some(v => Math.hypot(v.x - p.x, v.z - p.z) < 25)) why = 'Must be near a thermal vent'; else ok = true;
      tgt = { kind: 'outside', p }; }
  }
  if (ok && !unlocked) { ok = false; why = 'Blueprint locked'; }
  if (ok && !G.inv.has(def.cost)) { ok = false; why = 'Missing materials'; }
  build.valid = ok; build.why = why; build.target = tgt;
  (g.userData.mesh as THREE.Mesh).material = ok ? M.ghostOk : M.ghostBad; g.visible = !!tgt;
}
export function place() {
  if (!build.valid || !build.target) { if (build.why) G.toast(build.why, 'warn'); return false; }
  const def = PIECE(build.sel); if (!G.inv.pay(def.cost)) return false; const t = build.target;
  if (t.kind === 'cell') addModule(build.sel, t.i, t.j, t.k, build.sel === 'corridor' || build.sel === 'ladder' ? build.rot % 2 : 0);
  else if (t.kind === 'attach') t.m.attach.push({ face: t.face, type: build.sel });
  else if (t.kind === 'item') t.m.items.push({ id: nextId++, type: build.sel, lx: t.lx, ly: FLOOR, lz: t.lz, rot: build.rot * Math.PI / 2, ...(build.sel === 'locker' ? { store: new Container(16, 'Locker') } : {}) });
  else { const o: Outside = { id: nextId++, type: build.sel, x: t.p.x, y: t.p.y, z: t.p.z, rot: build.rot * Math.PI / 2, mesh: new THREE.Group() }; o.mesh = outsideMesh(o); G.scene.add(o.mesh); outs.push(o); }
  rebuildAll(); G.audio.build(); G.flags.built = (G.flags.built || 0) + 1; return true;
}
/** Deconstruct whatever the builder is aimed at; refunds the full cost. */
export function deconstructTarget() {
  const cam = G.camera as THREE.PerspectiveCamera; camO.copy(cam.position); cam.getWorldDirection(camD);
  const hit = pickAny(camO, camD, 12); if (!hit) return null; return hit;
}
function pickAny(o: THREE.Vector3, d: THREE.Vector3, reach: number): { label: string; remove: () => boolean } | null {
  // interior items first
  const ray = new THREE.Ray(o, d);
  let best: any = null, bd = reach;
  for (const m of mods.values()) { const c = center(m);
    for (const it of m.items) { const p = new THREE.Vector3(c.x + it.lx, c.y + FLOOR + 0.8, c.z + it.lz); if (ray.distanceSqToPoint(p) < 0.8 && p.distanceTo(o) < bd) { bd = p.distanceTo(o); best = { label: PIECE(it.type).name, remove: () => { if (it.store && it.store.slots.some(s => s)) { G.toast('Empty the locker first', 'warn'); return false; } refund(it.type); m.items.splice(m.items.indexOf(it), 1); return true; } }; } }
    for (const a of m.attach) { const [di, dj] = FDIR[a.face]; const p = new THREE.Vector3(c.x + di * 3, c.y + FLOOR + 1.5, c.z + dj * 3); if (ray.distanceSqToPoint(p) < 1.2 && p.distanceTo(o) < bd) { bd = p.distanceTo(o); best = { label: PIECE(a.type).name, remove: () => { refund(a.type); m.attach.splice(m.attach.indexOf(a), 1); return true; } }; } }
  }
  for (const ob of outs) { const p = new THREE.Vector3(ob.x, ob.y + 1.5, ob.z); if (ray.distanceSqToPoint(p) < 2.5 && p.distanceTo(o) < bd) { bd = p.distanceTo(o); best = { label: PIECE(ob.type).name, remove: () => { refund(ob.type); G.scene.remove(ob.mesh); outs.splice(outs.indexOf(ob), 1); return true; } }; } }
  if (best) return best;
  const hm = G.player.interior ? null : pickModule(o, d, reach);
  if (hm) { const m = hm.m; return { label: PIECE(m.type).name, remove: () => {
    if (m.items.length || m.attach.length) { G.toast('Remove its fittings first', 'warn'); return false; }
    if (mods.get(ck(m.i, m.j, m.k + 1)) && m.type === 'foundation') { G.toast('Something is built on it', 'warn'); return false; }
    refund(m.type); removeModule(m); return true; } }; }
  return null;
}
function refund(t: PieceId) { for (const [k, v] of Object.entries(PIECE(t).cost)) { const left = G.inv.add(k, v); if (left) G.toast(`No room for ${ITEMS[k].name}`, 'warn'); } }
export function doDeconstruct(dt: number, holding: boolean) {
  if (!holding) { build.holdQ = 0; return 0; }
  const t = deconstructTarget(); if (!t) { build.holdQ = 0; return 0; }
  build.holdQ += dt; if (build.holdQ >= 0.8) { build.holdQ = 0; if (t.remove()) { rebuildAll(); G.audio.unbuild(); } }
  return build.holdQ / 0.8;
}
function moduleAtWorld(p: THREE.Vector3) { const i = Math.round(p.x / CELL), j = Math.round(p.z / CELL); for (const k of [Math.floor((p.y - FLOOR) / CH), Math.round((p.y - FLOOR - 1) / CH)]) { const m = mods.get(ck(i, j, k)); if (m) return m; } return null; }

// ---------- interaction (hatches, lockers, stations) ----------
export function pickInteract(o: THREE.Vector3, d: THREE.Vector3, reach: number): { label: string; act: () => void; dist: number } | null {
  const ray = new THREE.Ray(o, d); let best: any = null, bd = reach; const P = G.player;
  for (const m of mods.values()) { const c = center(m); if (c.distanceTo(o) > reach + 8) continue; const b = baseOf(m);
    for (const a of m.attach) if (a.type === 'hatch') { const [di, dj] = FDIR[a.face]; const p = new THREE.Vector3(c.x + di * 3, c.y + FLOOR + 1.5, c.z + dj * 3); const dist = p.distanceTo(o);
      if (ray.distanceSqToPoint(p) < 1.4 && dist < bd) { bd = dist; best = P.interior ? { label: 'Exit habitat', act: () => P.exitInterior(), dist } : { label: 'Enter habitat', act: () => { if (b) P.enterInterior(b.interior, new THREE.Vector3(c.x + di * 1.8, c.y + FLOOR, c.z + dj * 1.8)); }, dist }; } }
    if (m.type === 'moonpool' && !P.interior) { const p = new THREE.Vector3(c.x, c.y + FLOOR - 1, c.z); const dist = p.distanceTo(o); if (dist < 4 && dist < bd) { bd = dist; best = { label: 'Climb up into moonpool', act: () => { if (b) P.enterInterior(b.interior, new THREE.Vector3(c.x + 2.4, c.y + FLOOR, c.z)); }, dist }; } }
    if (P.interior) for (const it of m.items) { const p = new THREE.Vector3(c.x + it.lx, c.y + FLOOR + 1, c.z + it.lz); const dist = p.distanceTo(o); if (ray.distanceSqToPoint(p) < 0.9 && dist < bd) { bd = dist;
      if (it.type === 'locker') best = { label: 'Open locker', act: () => G.ui.openContainer(it.store), dist };
      if (it.type === 'fabricator') best = { label: b?.air ? 'Use Fabricator' : 'Fabricator (no power)', act: () => (b && b.energy > 1 ? G.ui.openCraft('fab') : G.toast('No power — build solar arrays or a vent tap', 'warn')), dist };
      if (it.type === 'lab') best = { label: 'Analysis Bench: decode partial blueprints', act: () => analyse(b), dist };
      if (it.type === 'bed') best = { label: 'Sleep (sets respawn point)', act: () => { P.spawn = { kind: 'bed', id: String(it.id) }; G.story.sleep(); }, dist };
    } }
  }
  return best;
}
function analyse(b: BaseInfo | undefined) {
  if (!b || b.energy < 10) { G.toast('Bench needs power', 'warn'); return; }
  const done = G.story.completePartial(); if (!done) G.toast('No partial fragment data to decode. Scan at least one fragment of something first.', 'info'); else { b.energy -= 10; energyStore[b.id] = b.energy; }
}
function baseOf(m: Module) { return bases.find(b => b.mods.includes(m)); }
export function interiorById(id: string) { return bases.find(b => b.id === id)?.interior; }
export function respawnAt(id: string, P: any) { for (const m of mods.values()) for (const it of m.items) if (String(it.id) === id && it.type === 'bed') { const b = baseOf(m); if (!b) return false; const c = center(m); P.enterInterior(b.interior, new THREE.Vector3(c.x + it.lx + 1.2, c.y + FLOOR, c.z + it.lz)); return true; } return false; }
export function currentBase() { const it = G.player.interior; return it ? bases.find(b => b.id === it.id) : null; }
export function moduleCount() { return mods.size; }
export function repairAt(o: THREE.Vector3, d: THREE.Vector3, dt: number) { const h = pickModule(o, d, 6); if (!h || h.m.hp >= 100) return false; h.m.hp = Math.min(100, h.m.hp + dt * 12); return true; }

// ---------- simulation ----------
let simT = 0;
export function updateBases(dt: number) {
  simT -= dt; const inside = G.player.interior;
  for (const m of mods.values()) m.mesh.children.forEach(c => { if (c.userData.cabin) c.visible = !!inside && inside.id.startsWith('base_') && center(m).distanceTo(G.player.pos) < 14; });
  if (simT > 0) return; const step = 0.5 - simT; simT = 0.5;
  recomputePower();
  for (const b of bases) {
    b.energy = clamp(b.energy + b.power * step, 0, b.cap); energyStore[b.id] = b.energy;
    const breached = b.integrity < 0 || b.mods.some(m => m.hp <= 0);
    b.air = b.energy > 0.5 && !breached;
    if (b.integrity < 0) for (const m of b.mods) m.hp = Math.max(0, m.hp + b.integrity * step * 0.2);
  }
}
function recomputePower() { recompute(); }
export function saveBases() {
  return { next: nextId, energy: energyStore, mods: [...mods.values()].map(m => ({ id: m.id, type: m.type, i: m.i, j: m.j, k: m.k, rot: m.rot, hp: m.hp, attach: m.attach, items: m.items.map(it => ({ ...it, store: it.store ? it.store.toJSON() : undefined })) })), outs: outs.map(o => ({ id: o.id, type: o.type, x: o.x, y: o.y, z: o.z, rot: o.rot })) };
}
export function loadBases(d: any) {
  for (const m of [...mods.values()]) removeModule(m); for (const o of outs) G.scene.remove(o.mesh); outs.length = 0;
  if (!d) { recompute(); return; }
  nextId = d.next || 1; Object.assign(energyStore, d.energy || {});
  for (const s of d.mods || []) addModule(s.type, s.i, s.j, s.k, s.rot, { id: s.id, hp: s.hp, attach: s.attach || [], items: (s.items || []).map((it: any) => { const st = it.store ? new Container(16, 'Locker') : undefined; st?.load(it.store); return { ...it, store: st }; }) });
  for (const o of d.outs || []) { const ob: Outside = { ...o, mesh: new THREE.Group() }; ob.mesh = outsideMesh(ob); G.scene.add(ob.mesh); outs.push(ob); }
  rebuildAll();
}
export const PIECE_LIST = PIECES;
