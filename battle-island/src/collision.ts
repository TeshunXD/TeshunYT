// Custom collision world: terrain heightfield + axis-aligned boxes (some with sloped tops)
// stored in a spatial hash. Shared by player, bots, bullets, camera and the build system.
export type Slope = { kind: 'ramp'; axis: 'x' | 'z'; dir: 1 | -1 } | { kind: 'roof' };
export interface Collider {
  minX: number; minY: number; minZ: number; maxX: number; maxY: number; maxZ: number;
  slope?: Slope;
  owner?: any;          // Piece, Prop or similar; receives damage
  noWalk?: boolean;     // block movement only (fences etc.)
  _stamp?: number; _cells?: string[];
}
export interface Hit { t: number; x: number; y: number; z: number; nx: number; ny: number; nz: number; collider: Collider | null; terrain: boolean }

const CELL = 8;
const cells = new Map<string, Collider[]>();
let stamp = 1;
let terrain: (x: number, z: number) => number = () => 0;
export const setTerrain = (f: (x: number, z: number) => number) => { terrain = f; };
export const terrainH = (x: number, z: number) => terrain(x, z);

export function addCollider(c: Collider) {
  c._cells = [];
  for (let i = Math.floor(c.minX / CELL); i <= Math.floor(c.maxX / CELL); i++)
    for (let j = Math.floor(c.minZ / CELL); j <= Math.floor(c.maxZ / CELL); j++) {
      const k = i + ',' + j; let a = cells.get(k); if (!a) cells.set(k, (a = [])); a.push(c); c._cells.push(k);
    }
  return c;
}
export function removeCollider(c: Collider) {
  for (const k of c._cells || []) { const a = cells.get(k); if (a) { const i = a.indexOf(c); if (i >= 0) a.splice(i, 1); } }
  c._cells = [];
}
export function clearColliders() { cells.clear(); }

const out: Collider[] = [];
export function query(minX: number, minZ: number, maxX: number, maxZ: number) {
  out.length = 0; stamp++;
  for (let i = Math.floor(minX / CELL); i <= Math.floor(maxX / CELL); i++)
    for (let j = Math.floor(minZ / CELL); j <= Math.floor(maxZ / CELL); j++) {
      const a = cells.get(i + ',' + j); if (!a) continue;
      for (const c of a) if (c._stamp !== stamp) { c._stamp = stamp; if (c.maxX >= minX && c.minX <= maxX && c.maxZ >= minZ && c.minZ <= maxZ) out.push(c); }
    }
  return out;
}

export function surfaceY(c: Collider, x: number, z: number) {
  const s = c.slope; if (!s) return c.maxY;
  if (s.kind === 'ramp') {
    const t = s.axis === 'x' ? (x - c.minX) / (c.maxX - c.minX) : (z - c.minZ) / (c.maxZ - c.minZ);
    const u = Math.min(1, Math.max(0, s.dir === 1 ? t : 1 - t));
    return c.minY + u * (c.maxY - c.minY);
  }
  const cx = (c.minX + c.maxX) / 2, cz = (c.minZ + c.maxZ) / 2, hx = (c.maxX - c.minX) / 2;
  const d = Math.max(Math.abs(x - cx), Math.abs(z - cz)) / hx;
  return c.maxY - Math.min(1, d) * (c.maxY - c.minY);
}

/** Highest walkable surface under (x,z) that is not above feet + step. */
export function groundAt(x: number, z: number, feet: number, r = 0.35, step = 0.65) {
  let g = terrain(x, z), src: Collider | null = null;
  for (const c of query(x - r, z - r, x + r, z + r)) {
    if (c.noWalk) continue;
    if (x + r * 0.5 < c.minX || x - r * 0.5 > c.maxX || z + r * 0.5 < c.minZ || z - r * 0.5 > c.maxZ) continue;
    const y = surfaceY(c, Math.min(c.maxX, Math.max(c.minX, x)), Math.min(c.maxZ, Math.max(c.minZ, z)));
    if (y <= feet + step && y > g) { g = y; src = c; }
  }
  return { y: g, collider: src };
}

/** Push a vertical cylinder out of solid boxes. Returns true if anything was hit. */
export function resolveCylinder(p: { x: number; y: number; z: number }, r: number, h: number, step = 0.65) {
  let hit = false;
  for (let iter = 0; iter < 3; iter++) {
    let moved = false;
    for (const c of query(p.x - r, p.z - r, p.x + r, p.z + r)) {
      if (c.slope && !c.noWalk) continue; // slopes are walked, not pushed (their low end is open)
      const top = c.slope ? c.maxY : c.maxY;
      if (top <= p.y + step || c.minY >= p.y + h) continue;
      const cx = Math.max(c.minX, Math.min(p.x, c.maxX)), cz = Math.max(c.minZ, Math.min(p.z, c.maxZ));
      let dx = p.x - cx, dz = p.z - cz; const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-8) { const d = Math.sqrt(d2), k = (r - d) / d; p.x += dx * k; p.z += dz * k; }
      else { // center inside box: push along smallest axis
        const o = [p.x - c.minX + r, c.maxX - p.x + r, p.z - c.minZ + r, c.maxZ - p.z + r], m = Math.min(...o);
        if (m === o[0]) p.x -= o[0]; else if (m === o[1]) p.x += o[1]; else if (m === o[2]) p.z -= o[2]; else p.z += o[3];
      }
      moved = hit = true;
    }
    if (!moved) break;
  }
  return hit;
}

/** Lowest ceiling above y within the cylinder footprint (for head bumps). */
export function ceilingAt(x: number, z: number, y: number, r = 0.3) {
  let c0 = Infinity;
  for (const c of query(x - r, z - r, x + r, z + r)) if (!c.slope && c.minY >= y && c.minY < c0 && x > c.minX - r && x < c.maxX + r && z > c.minZ - r && z < c.maxZ + r) c0 = c.minY;
  return c0;
}

function rayBox(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, c: Collider, max: number): [number, number, number, number] | null {
  let t0 = 0, t1 = max, nx = 0, ny = 0, nz = 0;
  const ax = [[ox, dx, c.minX, c.maxX, 0], [oy, dy, c.minY, c.maxY, 1], [oz, dz, c.minZ, c.maxZ, 2]] as const;
  for (const [o, d, mn, mx, i] of ax) {
    if (Math.abs(d) < 1e-9) { if (o < mn || o > mx) return null; continue; }
    let a = (mn - o) / d, b = (mx - o) / d, s = -1;
    if (a > b) { const t = a; a = b; b = t; s = 1; }
    if (a > t0) { t0 = a; nx = i === 0 ? s : 0; ny = i === 1 ? s : 0; nz = i === 2 ? s : 0; }
    if (b < t1) t1 = b;
    if (t0 > t1) return null;
  }
  if (c.slope) { // march inside the box to the sloped surface
    for (let k = 0; k <= 12; k++) {
      const t = t0 + (t1 - t0) * (k / 12);
      const x = ox + dx * t, y = oy + dy * t, z = oz + dz * t;
      if (y <= surfaceY(c, x, z)) return [t, 0, 1, 0];
    }
    return null;
  }
  return [t0, nx, ny, nz];
}

/** Ray against colliders (DDA over the hash grid) and terrain. dir must be normalized. */
export function raycast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, ignore?: (c: Collider) => boolean): Hit | null {
  let best: Hit | null = null; stamp++;
  let ix = Math.floor(ox / CELL), iz = Math.floor(oz / CELL);
  const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
  const tdx = Math.abs(dx) > 1e-9 ? CELL / Math.abs(dx) : Infinity, tdz = Math.abs(dz) > 1e-9 ? CELL / Math.abs(dz) : Infinity;
  let tmx = Math.abs(dx) > 1e-9 ? ((dx > 0 ? (ix + 1) * CELL - ox : ox - ix * CELL) / Math.abs(dx)) : Infinity;
  let tmz = Math.abs(dz) > 1e-9 ? ((dz > 0 ? (iz + 1) * CELL - oz : oz - iz * CELL) / Math.abs(dz)) : Infinity;
  let tCell = 0;
  while (tCell <= max) {
    const a = cells.get(ix + ',' + iz);
    if (a) for (const c of a) {
      if (c._stamp === stamp) continue; c._stamp = stamp;
      if (ignore && ignore(c)) continue;
      const r = rayBox(ox, oy, oz, dx, dy, dz, c, best ? best.t : max);
      if (r && (!best || r[0] < best.t)) best = { t: r[0], x: ox + dx * r[0], y: oy + dy * r[0], z: oz + dz * r[0], nx: r[1], ny: r[2], nz: r[3], collider: c, terrain: false };
    }
    if (best && best.t < Math.min(tmx, tmz)) break;
    if (tmx < tmz) { tCell = tmx; tmx += tdx; ix += sx; } else { tCell = tmz; tmz += tdz; iz += sz; }
  }
  // terrain march
  const lim = best ? best.t : max; let prev = 0;
  for (let t = 0.5; t <= lim; t += t < 40 ? 1 : 3) {
    const x = ox + dx * t, y = oy + dy * t, z = oz + dz * t;
    if (y < terrain(x, z)) {
      let lo = prev, hi = t;
      for (let k = 0; k < 8; k++) { const m = (lo + hi) / 2; if (oy + dy * m < terrain(ox + dx * m, oz + dz * m)) hi = m; else lo = m; }
      return { t: hi, x: ox + dx * hi, y: oy + dy * hi, z: oz + dz * hi, nx: 0, ny: 1, nz: 0, collider: null, terrain: true };
    }
    prev = t;
  }
  return best;
}
