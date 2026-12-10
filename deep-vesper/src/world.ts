// The ocean of Calyx: biomes, baked seafloor heightfield, cave tunnels, and the collision queries
// every system shares (player, creatures, vehicles, scanner rays).
import * as THREE from 'three';
import { fbm, clamp, lerp } from './util';

export type BiomeId = 'sunlit' | 'kelp' | 'crimson' | 'reefs' | 'thermal' | 'trench' | 'caverns' | 'rim';
export interface Biome { id: BiomeId; name: string; x: number; z: number; depth: number; fog: number; fogDeep: number; density: number; floor: number; floor2: number; blurb: string }
export const BIOMES: Biome[] = [
  { id: 'sunlit', name: 'Sunlit Expanse', x: 0, z: 0, depth: -20, fog: 0x2bb3c4, fogDeep: 0x13697d, density: 0.011, floor: 0xd8c79a, floor2: 0x8fbf9a, blurb: 'Warm shallows of pale sand and coral. Light reaches the floor here and life crowds toward it.' },
  { id: 'kelp', name: 'Kelp Maze', x: -380, z: 130, depth: -48, fog: 0x2f8a6a, fogDeep: 0x13463a, density: 0.02, floor: 0x5a6b3a, floor2: 0x3d4f2b, blurb: 'Towering amber kelp forms corridors and dead ends. Something uses the shadows between the stalks.' },
  { id: 'reefs', name: 'Forgotten Reefs', x: 430, z: 60, depth: -64, fog: 0x3b7fa8, fogDeep: 0x1b3b5e, density: 0.014, floor: 0x9a8f86, floor2: 0x6f7a8c, blurb: 'Bleached reef shelves wrapped around carved stone. Someone built here, long before any human ship arrived.' },
  { id: 'crimson', name: 'Crimson Shelf', x: 40, z: -430, depth: -112, fog: 0x5a2a3a, fogDeep: 0x2a0f1c, density: 0.018, floor: 0x5c3a3a, floor2: 0x8a3a3a, blurb: 'A stepped plateau carpeted in red frond-weed. Iron-rich water stains everything rust.' },
  { id: 'thermal', name: 'Thermal Basin', x: 380, z: 440, depth: -225, fog: 0x4a2f1a, fogDeep: 0x1f120a, density: 0.022, floor: 0x2b2622, floor2: 0x6b3a1a, blurb: 'Black rock split by glowing vents. The water shimmers with heat; minerals crust every chimney.' },
  { id: 'trench', name: 'Abyssal Trench', x: -230, z: 560, depth: -430, fog: 0x0a1530, fogDeep: 0x02040b, density: 0.03, floor: 0x1a1d26, floor2: 0x283048, blurb: 'A cut in the world. Sunlight has never reached the floor. Listen before you descend.' },
];
export const CAVERNS: Biome = { id: 'caverns', name: 'Glassstone Caverns', x: 0, z: 0, depth: -170, fog: 0x203a5a, fogDeep: 0x0b1628, density: 0.035, floor: 0x3a4660, floor2: 0x7ab8ff, blurb: 'Tunnels beneath the Crimson Shelf lined with growing crystal that hums when touched by light.' };
export const RIM: Biome = { id: 'rim', name: 'The Rimward Drop', x: 0, z: 0, depth: -700, fog: 0x06101e, fogDeep: 0x010203, density: 0.04, floor: 0x10141c, floor2: 0x10141c, blurb: 'The edge of the shelf. The floor falls away into black. Nothing small lives out here.' };
export const WORLD_R = 980, SIZE = 2200, HALF = SIZE / 2, RES = 5, N = Math.round(SIZE / RES) + 1;
const H = new Float32Array(N * N), B = new Uint8Array(N * N), HOLE = new Uint8Array(N * N);
export const COL = new Float32Array(N * N * 3);
export const isHoleCell = (i: number, j: number) => HOLE[j * N + i] === 1;
const SIG = 230;

function weights(x: number, z: number) {
  const wx = x + fbm(x / 300, z / 300, 2) * 90, wz = z + fbm(x / 300 + 7, z / 300, 2) * 90;
  const w = BIOMES.map(b => Math.exp(-((wx - b.x) ** 2 + (wz - b.z) ** 2) / (SIG * SIG)));
  const s = w.reduce((a, b) => a + b, 1e-6); return w.map(v => v / s);
}
function rawHeight(x: number, z: number) {
  const w = weights(x, z); let h = 0;
  BIOMES.forEach((b, i) => {
    if (w[i] < 0.002) return;
    let d = b.depth;
    if (b.id === 'sunlit') d += fbm(x / 60, z / 60, 3) * 5 + Math.max(0, fbm(x / 25, z / 25, 2)) * 9;
    else if (b.id === 'kelp') d += Math.abs(fbm(x / 70, z / 70, 3)) * 18 - 6;
    else if (b.id === 'reefs') d += Math.round(fbm(x / 90, z / 90, 3) * 4) * 6 + fbm(x / 20, z / 20, 2) * 3;
    else if (b.id === 'crimson') d += Math.round(fbm(x / 110, z / 110, 3) * 5) * 9 + fbm(x / 18, z / 18, 2) * 2;
    else if (b.id === 'thermal') { const c = fbm(x / 50, z / 50, 3); d += -Math.abs(c) * 40 + 15; }
    else if (b.id === 'trench') d += fbm(x / 80, z / 80, 3) * 35;
    h += d * w[i];
  });
  const r = Math.hypot(x, z * 0.95);
  const rim = clamp((r - 820) / 140, 0, 1); h = lerp(h, -700 + fbm(x / 100, z / 100, 2) * 40, rim * rim);
  const tz = Math.abs((z - 560) - (x + 230) * 0.35), trench = clamp(1 - tz / 90, 0, 1) * clamp(1 - Math.hypot(x + 230, z - 560) / 380, 0, 1);
  h -= trench * trench * 160;
  return Math.min(h, -6);
}
// Sinkhole entrances into the Glassstone Caverns (x, z). The tunnel starts under each one.
export const ENTRANCES = [[-60, -395], [175, -370], [245, -575]];
export const ENT_R = 16;
export function bake() {
  const tmp = new THREE.Color(), c2 = new THREE.Color();
  const ent = ENTRANCES.map(([x, z]) => ({ x, z, h: rawHeight(x, z) }));
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = i * RES - HALF, z = j * RES - HALF; let h = rawHeight(x, z);
    for (const e of ent) { const d = Math.hypot(x - e.x, z - e.z); if (d < ENT_R * 1.8) { const t = clamp(1 - (d - ENT_R * 0.5) / (ENT_R * 1.3), 0, 1); h = lerp(h, e.h - 14, t * t * (3 - 2 * t)); if (d < CAVE_R * 0.8) HOLE[j * N + i] = 1; } }
    H[j * N + i] = h;
    const w = weights(x, z); let bi = 0; for (let k = 1; k < w.length; k++) if (w[k] > w[bi]) bi = k; B[j * N + i] = bi;
    let r = 0, g = 0, b = 0; const v = fbm(x / 9, z / 9, 2) * 0.5 + 0.5;
    BIOMES.forEach((bm, k) => { if (w[k] < 0.01) return; tmp.setHex(bm.floor).lerp(c2.setHex(bm.floor2), v); r += tmp.r * w[k]; g += tmp.g * w[k]; b += tmp.b * w[k]; });
    const rim = clamp((Math.hypot(x, z) - 820) / 140, 0, 1); tmp.setRGB(r, g, b).lerp(c2.setHex(0x10141c), rim);
    COL[(j * N + i) * 3] = tmp.r; COL[(j * N + i) * 3 + 1] = tmp.g; COL[(j * N + i) * 3 + 2] = tmp.b;
  }
  entranceTops = ent.map(e => ({ x: e.x, z: e.z, y: e.h - 14 }));
}
export let entranceTops: { x: number; z: number; y: number }[] = [];
export function holeAt(x: number, z: number) { const i = clamp(Math.round((x + HALF) / RES), 0, N - 1), j = clamp(Math.round((z + HALF) / RES), 0, N - 1); return HOLE[j * N + i] === 1; }
export const heightGrid = () => H;
export function floorAt(x: number, z: number) {
  const fx = (x + HALF) / RES, fz = (z + HALF) / RES;
  const i = clamp(Math.floor(fx), 0, N - 2), j = clamp(Math.floor(fz), 0, N - 2), u = clamp(fx - i, 0, 1), v = clamp(fz - j, 0, 1);
  return (H[j * N + i] * (1 - u) + H[j * N + i + 1] * u) * (1 - v) + (H[(j + 1) * N + i] * (1 - u) + H[(j + 1) * N + i + 1] * u) * v;
}
export function biomeAt(x: number, y: number, z: number): Biome {
  if (y < floorAt(x, z) - 1 && inCave(x, y, z) > -2) return CAVERNS;
  if (Math.hypot(x, z) > 860) return RIM;
  const fx = clamp(Math.round((x + HALF) / RES), 0, N - 1), fz = clamp(Math.round((z + HALF) / RES), 0, N - 1);
  return BIOMES[B[fz * N + fx]];
}
export function biomeWeights(x: number, z: number) { return weights(x, z); }

// ---------- cave tunnels (Glassstone Caverns) ----------
export const CAVE_R = 9;
const caveCurves: THREE.CatmullRomCurve3[] = [];
const caveSamples: { p: THREE.Vector3; r: number }[] = [];
const caveGrid = new Map<string, number[]>();
export function buildCaves() {
  const mk = (pts: number[][]) => new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p[0], p[1], p[2])));
  const [a, b, c] = entranceTops;
  caveCurves.push(
    mk([[a.x, a.y + 2, a.z], [a.x, a.y - 14, a.z - 4], [-70, -150, -450], [-40, -165, -500], [40, -175, -520], [110, -168, -470], [b.x - 5, b.y - 16, b.z - 8], [b.x, b.y + 2, b.z]]),
    mk([[40, -175, -520], [30, -190, -580], [-20, -200, -620], [-90, -196, -600], [-120, -190, -560]]),
    mk([[110, -168, -470], [180, -182, -520], [c.x - 6, c.y - 16, c.z + 4], [c.x, c.y + 2, c.z]]),
  );
  for (const cv of caveCurves) { const L = cv.getLength(), n = Math.ceil(L / 1.5); for (let i = 0; i <= n; i++) caveSamples.push({ p: cv.getPointAt(i / n), r: CAVE_R }); }
  caveSamples.forEach((s, i) => { const k = Math.floor(s.p.x / 16) + ',' + Math.floor(s.p.z / 16); let arr = caveGrid.get(k); if (!arr) caveGrid.set(k, (arr = [])); arr.push(i); });
  return caveCurves;
}
/** Returns how far inside the nearest tunnel the point is (>0 inside), and the tunnel axis point. */
export function caveQuery(x: number, y: number, z: number) {
  let best = -1e9, bp: THREE.Vector3 | null = null, br = 0;
  const ci = Math.floor(x / 16), cj = Math.floor(z / 16);
  for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) {
    const a = caveGrid.get(i + ',' + j); if (!a) continue;
    for (const k of a) { const s = caveSamples[k], d = Math.hypot(x - s.p.x, y - s.p.y, z - s.p.z), m = s.r - d; if (m > best) { best = m; bp = s.p; br = s.r; } }
  }
  return { margin: best, axis: bp, r: br };
}
export const inCave = (x: number, y: number, z: number) => caveQuery(x, y, z).margin;

// ---------- solid obstacles (rocks, ruins, wrecks, base hulls) ----------
export interface Solid { kind: 'sphere' | 'box'; x: number; y: number; z: number; r: number; hx: number; hy: number; hz: number; tag?: any }
const solids = new Map<string, Solid[]>();
const key = (x: number, z: number) => Math.floor(x / 24) + ',' + Math.floor(z / 24);
export function addSolid(s: Solid) {
  const ex = s.kind === 'sphere' ? s.r : s.hx, ez = s.kind === 'sphere' ? s.r : s.hz;
  for (let i = Math.floor((s.x - ex) / 24); i <= Math.floor((s.x + ex) / 24); i++) for (let j = Math.floor((s.z - ez) / 24); j <= Math.floor((s.z + ez) / 24); j++) { const k = i + ',' + j; let a = solids.get(k); if (!a) solids.set(k, (a = [])); a.push(s); }
  return s;
}
export function removeSolid(s: Solid) { for (const a of solids.values()) { const i = a.indexOf(s); if (i >= 0) a.splice(i, 1); } }
export function solidsNear(x: number, z: number) { const out: Solid[] = []; const seen = new Set<Solid>(); const ci = Math.floor(x / 24), cj = Math.floor(z / 24); for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) for (const s of solids.get(i + ',' + j) || []) if (!seen.has(s)) { seen.add(s); out.push(s); } return out; }

/** Push a sphere (player, creature, vehicle) out of the seafloor, cave walls and solids. Returns true if it hit something. */
export function collide(p: THREE.Vector3, r: number, v?: THREE.Vector3) {
  let hit = false;
  const g = floorAt(p.x, p.z);
  if (p.y < g + r) {
    const cq = caveQuery(p.x, p.y, p.z), hole = holeAt(p.x, p.z);
    if (cq.axis && cq.margin > -8 && (hole || p.y < g - 0.5)) {
      if (p.y < g - 0.5 && cq.margin < r) {
        const d = new THREE.Vector3().subVectors(p, cq.axis); const L = d.length() || 1; d.multiplyScalar((cq.r - r) / L); p.copy(cq.axis).add(d); hit = true;
        if (v) { const n = d.clone().normalize(); const vn = v.dot(n); if (vn > 0) v.addScaledVector(n, -vn); }
      }
    } else { p.y = g + r; hit = true; if (v && v.y < 0) v.y = 0; }
  }
  for (const s of solidsNear(p.x, p.z)) {
    if (s.kind === 'sphere') { const dx = p.x - s.x, dy = p.y - s.y, dz = p.z - s.z, d = Math.hypot(dx, dy, dz), m = s.r + r; if (d < m && d > 1e-4) { const k = (m - d) / d; p.x += dx * k; p.y += dy * k; p.z += dz * k; hit = true; if (v) { const n = new THREE.Vector3(dx, dy, dz).normalize(); const vn = v.dot(n); if (vn < 0) v.addScaledVector(n, -vn); } } }
    else {
      const cx = clamp(p.x, s.x - s.hx, s.x + s.hx), cy = clamp(p.y, s.y - s.hy, s.y + s.hy), cz = clamp(p.z, s.z - s.hz, s.z + s.hz);
      const dx = p.x - cx, dy = p.y - cy, dz = p.z - cz, d = Math.hypot(dx, dy, dz);
      if (d < r) {
        if (d > 1e-4) { const k = (r - d) / d; p.x += dx * k; p.y += dy * k; p.z += dz * k; if (v) { const n = new THREE.Vector3(dx, dy, dz).normalize(); const vn = v.dot(n); if (vn < 0) v.addScaledVector(n, -vn); } }
        else { const o = [p.x - (s.x - s.hx), s.x + s.hx - p.x, p.y - (s.y - s.hy), s.y + s.hy - p.y, p.z - (s.z - s.hz), s.z + s.hz - p.z], m = Math.min(...o), i = o.indexOf(m); if (i === 0) p.x -= m + r; else if (i === 1) p.x += m + r; else if (i === 2) p.y -= m + r; else if (i === 3) p.y += m + r; else if (i === 4) p.z -= m + r; else p.z += m + r; }
        hit = true;
      }
    }
  }
  return hit;
}
/** Ray march against floor, caves and solids. */
export function raycast(o: THREE.Vector3, d: THREE.Vector3, max: number, step = 0.5) {
  const p = new THREE.Vector3();
  for (let t = 0; t < max; t += step) {
    p.copy(o).addScaledVector(d, t);
    const g = floorAt(p.x, p.z);
    if (p.y < g && !(holeAt(p.x, p.z) && p.y > g - 0.5)) { if (inCave(p.x, p.y, p.z) < 0.3) return t; }
    for (const s of solidsNear(p.x, p.z)) {
      if (s.kind === 'sphere' ? p.distanceTo(new THREE.Vector3(s.x, s.y, s.z)) < s.r : Math.abs(p.x - s.x) < s.hx && Math.abs(p.y - s.y) < s.hy && Math.abs(p.z - s.z) < s.hz) return t;
    }
  }
  return -1;
}
export function depthLight(y: number) { return clamp(1 + y / 260, 0.02, 1); }
