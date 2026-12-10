// Grid building pieces (walls, floors, ramps, roofs). Used by both the player's build system
// and the island's towns, so every house is destructible and made of real colliders.
import * as THREE from 'three';
import { addCollider, removeCollider, type Collider } from './collision';
import { fx } from './fx';

export const G = 4; // grid size in metres
export type PType = 'wall' | 'floor' | 'ramp' | 'roof';
export type Mat = 'wood' | 'stone' | 'metal';
export const MAT_HP: Record<Mat, number> = { wood: 150, stone: 300, metal: 500 };
export interface Piece {
  type: PType; i: number; j: number; k: number; axis: 'x' | 'z'; dir: number;
  mat: Mat; hp: number; maxHp: number; edit: string; owner: any;
  group: THREE.Group; colliders: Collider[]; key: string; tint?: number;
}
let scene: THREE.Scene;
export const pieces = new Map<string, Piece>();
export const pieceKey = (t: PType, i: number, j: number, k: number, axis: string) => `${t}:${i}:${j}:${k}:${t === 'wall' ? axis : ''}`;

function canvasTex(draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas'); c.width = c.height = 128; draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}
const TEX = {} as Record<Mat, THREE.Texture>;
export const MATS = {} as Record<Mat, THREE.MeshStandardMaterial>;
export function initPieces(s: THREE.Scene) {
  scene = s;
  TEX.wood = canvasTex(g => { g.fillStyle = '#9a6a3c'; g.fillRect(0, 0, 128, 128); for (let y = 0; y < 128; y += 16) { g.fillStyle = y % 32 ? '#8a5c32' : '#a87444'; g.fillRect(0, y, 128, 14); g.fillStyle = '#5a3a1e'; g.fillRect(0, y + 14, 128, 2); g.fillRect((y * 37) % 128, y, 2, 14); } });
  TEX.stone = canvasTex(g => { g.fillStyle = '#8d8f93'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#5f6266'; for (let y = 0; y < 128; y += 32) { g.fillRect(0, y, 128, 3); for (let x = (y / 32) % 2 * 32; x < 128; x += 64) g.fillRect(x, y, 3, 32); } for (let n = 0; n < 300; n++) { g.fillStyle = `rgba(255,255,255,${Math.random() * .08})`; g.fillRect(Math.random() * 128, Math.random() * 128, 3, 3); } });
  TEX.metal = canvasTex(g => { const gr = g.createLinearGradient(0, 0, 128, 128); gr.addColorStop(0, '#9fb0c0'); gr.addColorStop(1, '#6d7f90'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); g.fillStyle = '#4c5a68'; g.fillRect(0, 62, 128, 4); g.fillRect(62, 0, 4, 128); g.fillStyle = '#c9d6e2'; for (const [x, y] of [[8, 8], [120, 8], [8, 120], [120, 120], [56, 56], [72, 72]]) g.fillRect(x - 2, y - 2, 4, 4); });
  for (const m of ['wood', 'stone', 'metal'] as Mat[]) MATS[m] = new THREE.MeshStandardMaterial({ map: TEX[m], roughness: m === 'metal' ? 0.45 : 0.85, metalness: m === 'metal' ? 0.5 : 0 });
}

// Box list [minX,minY,minZ,maxX,maxY,maxZ] in local cell space (0..4)
function wallBoxes(edit: string): number[][] {
  const T = 0.15;
  if (edit === 'door') return [[0, 0, -T, 1.3, 4, T], [2.7, 0, -T, 4, 4, T], [1.3, 3, -T, 2.7, 4, T]];
  if (edit === 'window') return [[0, 0, -T, 1.2, 4, T], [2.8, 0, -T, 4, 4, T], [1.2, 0, -T, 2.8, 1.4, T], [1.2, 2.6, -T, 2.8, 4, T]];
  return [[0, 0, -T, 4, 4, T]];
}
function floorBoxes(edit: string): number[][] {
  const T = 0.25;
  if (edit === 'hole') return [[0, -T, 0, 4, 0, 1], [0, -T, 3, 4, 0, 4], [0, -T, 1, 1, 0, 3], [3, -T, 1, 4, 0, 3]];
  return [[0, -T, 0, 4, 0, 4]];
}

const boxGeo = new THREE.BoxGeometry(1, 1, 1);
function build(p: Piece) {
  for (const c of p.colliders) removeCollider(c);
  p.colliders = [];
  if (p.group) scene.remove(p.group);
  const g = new THREE.Group(); p.group = g;
  const ox = p.i * G, oz = p.j * G, oy = p.k * G;
  const mat = p.tint !== undefined ? tinted(p.mat, p.tint) : MATS[p.mat];
  const addBox = (b: number[], swap: boolean) => {
    // swap: wall running along z (axis 'z') -> swap local x/z
    const [x0, y0, z0, x1, y1, z1] = swap ? [b[2], b[1], b[0], b[5], b[4], b[3]] : b;
    const c: Collider = { minX: ox + x0, minY: oy + y0, minZ: oz + z0, maxX: ox + x1, maxY: oy + y1, maxZ: oz + z1, owner: p };
    p.colliders.push(addCollider(c));
    const m = new THREE.Mesh(boxGeo, mat); m.scale.set(x1 - x0, y1 - y0, z1 - z0); m.position.set(ox + (x0 + x1) / 2, oy + (y0 + y1) / 2, oz + (z0 + z1) / 2);
    m.castShadow = m.receiveShadow = true; g.add(m);
  };
  if (p.type === 'wall') for (const b of wallBoxes(p.edit)) addBox(b, p.axis === 'z');
  else if (p.type === 'floor') for (const b of floorBoxes(p.edit)) addBox(b, false);
  else if (p.type === 'ramp') {
    const axis = p.dir % 2 === 0 ? 'z' : 'x', dir = (p.dir < 2 ? 1 : -1) as 1 | -1;
    const c: Collider = { minX: ox, minY: oy, minZ: oz, maxX: ox + G, maxY: oy + G, maxZ: oz + G, owner: p, slope: { kind: 'ramp', axis, dir } };
    p.colliders.push(addCollider(c));
    const len = Math.hypot(G, G), m = new THREE.Mesh(boxGeo, mat);
    m.scale.set(G, 0.25, len); m.position.set(ox + G / 2, oy + G / 2, oz + G / 2);
    m.rotation.order = 'YXZ'; m.rotation.y = [0, Math.PI / 2, Math.PI, -Math.PI / 2][p.dir]; m.rotation.x = -Math.PI / 4;
    m.castShadow = m.receiveShadow = true; g.add(m);
  } else {
    const c: Collider = { minX: ox, minY: oy, minZ: oz, maxX: ox + G, maxY: oy + 1.6, maxZ: oz + G, owner: p, slope: { kind: 'roof' } };
    p.colliders.push(addCollider(c));
    const m = new THREE.Mesh(new THREE.ConeGeometry(G / Math.SQRT2, 1.6, 4, 1), mat);
    m.rotation.y = Math.PI / 4; m.position.set(ox + G / 2, oy + 0.8, oz + G / 2); m.castShadow = m.receiveShadow = true; g.add(m);
  }
  scene.add(g);
}
const tintCache = new Map<string, THREE.Material>();
function tinted(mat: Mat, c: number) {
  const k = mat + c; let m = tintCache.get(k);
  if (!m) { const s = MATS[mat].clone(); s.color = new THREE.Color(c); tintCache.set(k, (m = s)); }
  return m as THREE.MeshStandardMaterial;
}

export function canPlace(type: PType, i: number, j: number, k: number, axis: 'x' | 'z') { return !pieces.has(pieceKey(type, i, j, k, axis)); }
export function placePiece(type: PType, i: number, j: number, k: number, axis: 'x' | 'z', dir: number, mat: Mat, owner: any, tint?: number) {
  const key = pieceKey(type, i, j, k, axis);
  if (pieces.has(key)) return null;
  const p: Piece = { type, i, j, k, axis, dir, mat, hp: MAT_HP[mat], maxHp: MAT_HP[mat], edit: 'full', owner, group: null as any, colliders: [], key, tint };
  build(p); pieces.set(key, p); return p;
}
export function damagePiece(p: Piece, dmg: number) {
  if (!pieces.has(p.key)) return false;
  p.hp -= dmg;
  if (p.hp <= 0) { destroyPiece(p); return true; }
  return false;
}
export function destroyPiece(p: Piece) {
  for (const c of p.colliders) removeCollider(c);
  scene.remove(p.group); pieces.delete(p.key);
  const c = p.colliders[0];
  if (c) fx.debris((c.minX + c.maxX) / 2, (c.minY + c.maxY) / 2, (c.minZ + c.maxZ) / 2, p.mat === 'wood' ? 0x9a6a3c : p.mat === 'stone' ? 0x8d8f93 : 0x9fb0c0);
}
export const EDITS: Record<PType, string[]> = { wall: ['full', 'door', 'window'], floor: ['full', 'hole'], ramp: ['full'], roof: ['full'] };
/** Cycle to the next edit. Ramps flip direction instead. */
export function editPiece(p: Piece) {
  if (p.type === 'ramp') p.dir = (p.dir + 2) % 4;
  else { const e = EDITS[p.type]; p.edit = e[(e.indexOf(p.edit) + 1) % e.length]; }
  build(p);
}
export function resetEdit(p: Piece) { p.edit = 'full'; build(p); }
