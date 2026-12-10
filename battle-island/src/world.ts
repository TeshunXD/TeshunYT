// The island: baked heightfield, water, sky, roads, bridges, forests, rocks, named towns and props.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { fbm, rng, distToSeg, clamp } from './util';
import { setTerrain, addCollider, removeCollider, type Collider } from './collision';
import { placePiece, editPiece, G, type Mat } from './pieces';
import { fx } from './fx';

export const SIZE = 1300, HALF = SIZE / 2, RES = 2.5, N = Math.round(SIZE / RES) + 1;
const H = new Float32Array(N * N);
export interface POI { name: string; x: number; z: number; r: number; level: number; style: 'harbor' | 'village' | 'farm' | 'outpost' | 'lodge' | 'yard' | 'summit' }
export const POIS: POI[] = [
  { name: 'Lantern Harbor', x: -340, z: -230, r: 46, level: 0, style: 'harbor' },
  { name: 'Mossgate', x: -110, z: -40, r: 50, level: 0, style: 'village' },
  { name: 'Copperfield Farms', x: 130, z: 230, r: 46, level: 0, style: 'farm' },
  { name: 'Ridgeback Outpost', x: 200, z: -190, r: 36, level: 0, style: 'outpost' },
  { name: 'Glimmer Lodge', x: -300, z: 250, r: 36, level: 0, style: 'lodge' },
  { name: 'Cinder Yard', x: 340, z: 110, r: 46, level: 0, style: 'yard' },
  { name: 'Ridgeback Summit', x: 320, z: -330, r: 14, level: 0, style: 'summit' },
];
const LAKE = { x: -180, z: 190, r: 70 };
const RIVER = [[-180, 190], [-120, 300], [-40, 380], [60, 470], [120, 620]];
const ROADS: number[][][] = [
  [[-340, -230], [-230, -150], [-110, -40]], [[-110, -40], [40, 90], [130, 230]], [[-110, -40], [60, -120], [200, -190]],
  [[130, 230], [250, 170], [340, 110]], [[-110, -40], [-230, 120], [-300, 250]], [[200, -190], [300, -40], [340, 110]],
];
export interface Spot { x: number; y: number; z: number; kind: 'chest' | 'floor' | 'ammo' }
export const lootSpots: Spot[] = [];
export interface Prop { kind: 'tree' | 'rock' | 'crate' | 'car' | 'fence'; mat: Mat; hp: number; x: number; y: number; z: number; colliders: Collider[]; inst?: THREE.InstancedMesh[]; idx?: number; mesh?: THREE.Object3D; alive: boolean }
export const props: Prop[] = [];

function rawHeight(x: number, z: number) {
  const d = Math.hypot(x * 1.05, z) / 560 + fbm(x / 260, z / 260, 3) * 0.12;
  const land = 1 - clamp((d - 0.78) / 0.24, 0, 1);
  let h = -14 + land * (20 + fbm(x / 170 + 9, z / 170, 4) * 12);
  const mx = x - 320, mz = z + 330, md = Math.hypot(mx, mz);
  h += land * (78 * Math.exp(-((md / 150) ** 2)) + Math.abs(fbm(x / 60, z / 60, 3)) * 18 * Math.exp(-((md / 220) ** 2)));
  h += land * 10 * Math.exp(-((x + 40) ** 2 + (z - 120) ** 2) / 9000);
  const ld = Math.hypot(x - LAKE.x, z - LAKE.z);
  if (ld < LAKE.r + 40) h = h + (-5 - h) * clamp(1 - (ld - LAKE.r) / 40, 0, 1);
  let rd = 1e9; for (let i = 0; i < RIVER.length - 1; i++) rd = Math.min(rd, distToSeg(x, z, RIVER[i][0], RIVER[i][1], RIVER[i + 1][0], RIVER[i + 1][1]));
  if (rd < 26) h = h + (-3.5 - h) * clamp(1 - (rd - 8) / 18, 0, 1) ** 1.5;
  return h;
}
export function height(x: number, z: number) {
  const fx_ = (x + HALF) / RES, fz = (z + HALF) / RES;
  const i = clamp(Math.floor(fx_), 0, N - 2), j = clamp(Math.floor(fz), 0, N - 2), u = clamp(fx_ - i, 0, 1), v = clamp(fz - j, 0, 1);
  const a = H[j * N + i], b = H[j * N + i + 1], c = H[(j + 1) * N + i], d = H[(j + 1) * N + i + 1];
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}
function roadDist(x: number, z: number) {
  let d = 1e9; for (const r of ROADS) for (let i = 0; i < r.length - 1; i++) d = Math.min(d, distToSeg(x, z, r[i][0], r[i][1], r[i + 1][0], r[i + 1][1])); return d;
}

export function buildWorld(scene: THREE.Scene, quality: number) {
  // 1. bake heights, flatten towns to 4 m multiples so grid buildings sit flush
  for (const p of POIS) p.level = Math.max(4, Math.round(rawHeight(p.x, p.z) / G) * G);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = i * RES - HALF, z = j * RES - HALF; let h = rawHeight(x, z);
    for (const p of POIS) { const d = Math.hypot(x - p.x, z - p.z); if (d < p.r + 30) h = h + (p.level - h) * clamp(1 - (d - p.r) / 30, 0, 1); }
    const rd = roadDist(x, z); if (rd < 9 && h > 1.5) h = h + (Math.min(h, h * 0.9 + 1) - h) * (1 - rd / 9);
    H[j * N + i] = h;
  }
  setTerrain(height);

  // 2. terrain mesh with vertex colours
  const seg = quality > 1 ? 400 : quality > 0 ? 300 : 220;
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, seg, seg); geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute, col = new Float32Array(pos.count * 3), c = new THREE.Color();
  for (let v = 0; v < pos.count; v++) {
    const x = pos.getX(v), z = pos.getZ(v), y = height(x, z); pos.setY(v, y);
    const sl = Math.abs(height(x + 2, z) - y) + Math.abs(height(x, z + 2) - y), n = fbm(x / 40, z / 40, 2);
    if (y < 1.6) c.setHSL(0.12, 0.45, 0.62 + n * 0.05);
    else if (y > 74) c.setHSL(0.6, 0.1, 0.92);
    else if (sl > 2.6 || y > 50) c.setHSL(0.08, 0.08, 0.42 + n * 0.08);
    else c.setHSL(0.27 + n * 0.04, 0.5, 0.36 + n * 0.06);
    if (roadDist(x, z) < 4.5 && y > 1) c.setHSL(0.08, 0.12, 0.33);
    for (const p of POIS) if (p.style !== 'summit' && Math.hypot(x - p.x, z - p.z) < p.r) c.lerp(new THREE.Color(p.style === 'yard' ? 0x5c5850 : p.style === 'farm' ? 0x8a7045 : 0x6c6a5e), 0.5);
    col.set([c.r, c.g, c.b], v * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
  const terrainMesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  terrainMesh.receiveShadow = true; scene.add(terrainMesh);

  // 3. water
  const wc = document.createElement('canvas'); wc.width = wc.height = 128; const wg = wc.getContext('2d')!;
  wg.fillStyle = '#2f86b8'; wg.fillRect(0, 0, 128, 128); for (let n = 0; n < 220; n++) { wg.fillStyle = `rgba(200,240,255,${Math.random() * 0.25})`; wg.fillRect(Math.random() * 128, Math.random() * 128, 6 + Math.random() * 10, 1.5); }
  const wt = new THREE.CanvasTexture(wc); wt.wrapS = wt.wrapT = THREE.RepeatWrapping; wt.repeat.set(140, 140); wt.colorSpace = THREE.SRGBColorSpace;
  const water = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), new THREE.MeshStandardMaterial({ map: wt, transparent: true, opacity: 0.82, roughness: 0.15, metalness: 0.2 }));
  water.rotation.x = -Math.PI / 2; water.position.y = 0; scene.add(water);

  // 4. sky, sun, hemisphere light
  const sky = new Sky(); sky.scale.setScalar(5000); scene.add(sky);
  const su = sky.material.uniforms; su.turbidity.value = 6; su.rayleigh.value = 1.6; su.mieCoefficient.value = 0.004; su.mieDirectionalG.value = 0.85;
  const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(58), THREE.MathUtils.degToRad(140)); su.sunPosition.value.copy(sunDir);
  scene.add(new THREE.HemisphereLight(0xcfe8ff, 0x4a5a3a, 1.3));
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.6); sun.position.copy(sunDir).multiplyScalar(200);
  sun.castShadow = quality > 0; sun.shadow.mapSize.set(quality > 1 ? 4096 : 2048, quality > 1 ? 4096 : 2048);
  const sc = sun.shadow.camera; sc.left = sc.bottom = -70; sc.right = sc.top = 70; sc.near = 10; sc.far = 450; sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);
  scene.fog = new THREE.Fog(0xbcd6ea, 120, quality > 1 ? 700 : quality > 0 ? 520 : 360);

  // clouds
  const cloudGeo = new THREE.IcosahedronGeometry(1, 1), cloud = new THREE.InstancedMesh(cloudGeo, new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x8899aa }), 160);
  const r = rng(7), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s3 = new THREE.Vector3(), p3 = new THREE.Vector3();
  for (let i = 0; i < 160; i++) { const cx = (Math.floor(i / 8) / 20) * 1400 - 700 + r() * 40, cz = r() * 1400 - 700; p3.set(cx + r() * 30, 170 + r() * 20, cz); s3.set(14 + r() * 14, 6 + r() * 5, 10 + r() * 10); m4.compose(p3, q, s3); cloud.setMatrixAt(i, m4); }
  scene.add(cloud);

  // 5. roads (thin strips over terrain) and bridges over water
  const roadMat = new THREE.MeshLambertMaterial({ color: 0x4a4744 });
  for (const rd of ROADS) for (let s = 0; s < rd.length - 1; s++) {
    const [ax, az] = rd[s], [bx, bz] = rd[s + 1], len = Math.hypot(bx - ax, bz - az), steps = Math.ceil(len / 4);
    const pts: number[] = [], idx: number[] = [], dx = (bx - ax) / len, dz = (bz - az) / len;
    let bridge: number[][] = [];
    for (let k = 0; k <= steps; k++) {
      const t = k / steps, x = ax + (bx - ax) * t, z = az + (bz - az) * t, y = Math.max(height(x, z), 1.3) + 0.08;
      pts.push(x - dz * 4, y, z + dx * 4, x + dz * 4, y, z - dx * 4);
      if (k) idx.push((k - 1) * 2, (k - 1) * 2 + 1, k * 2, k * 2 + 1, k * 2, (k - 1) * 2 + 1);
      if (height(x, z) < 1.2) bridge.push([x, z]);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, roadMat); m.receiveShadow = true; scene.add(m);
    if (bridge.length) buildBridge(scene, bridge, dx, dz);
  }

  // 6. towns
  const rand = rng(1234);
  for (const p of POIS) buildTown(scene, p, rand);

  // 7. forests and rocks (instanced, destructible)
  scatterNature(scene, rand, quality);
  return { terrainMesh, water, waterTex: wt, sun };
}

function buildBridge(scene: THREE.Scene, pts: number[][], dx: number, dz: number) {
  const a = pts[0], b = pts[pts.length - 1], x0 = a[0] - dx * 8, z0 = a[1] - dz * 8, x1 = b[0] + dx * 8, z1 = b[1] + dz * 8;
  const len = Math.hypot(x1 - x0, z1 - z0), y = 2.2;
  const deck = new THREE.Mesh(new THREE.BoxGeometry(9, 0.6, len), new THREE.MeshStandardMaterial({ color: 0x7b5a3a, roughness: 0.9 }));
  deck.position.set((x0 + x1) / 2, y - 0.3, (z0 + z1) / 2); deck.rotation.y = Math.atan2(x1 - x0, z1 - z0); deck.castShadow = deck.receiveShadow = true; scene.add(deck);
  for (let s = 0; s <= len; s += 3) { const x = x0 + dx * s, z = z0 + dz * s; addCollider({ minX: x - 3.2, maxX: x + 3.2, minZ: z - 3.2, maxZ: z + 3.2, minY: y - 0.6, maxY: y }); }
  for (const side of [-1, 1]) { const rail = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1, len), deck.material); rail.position.set(deck.position.x - dz * 4.3 * side, y + 0.5, deck.position.z + dx * 4.3 * side); rail.rotation.y = deck.rotation.y; scene.add(rail); }
  for (let s = 6; s < len - 4; s += 10) { const pl = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.6, 8), deck.material); pl.position.set(x0 + dx * s, y - 4.5, z0 + dz * s); scene.add(pl); }
}

const PAINT = [0xd9c8a9, 0x9cc3c9, 0xd99a7a, 0xb7c98f, 0xe6d58f, 0xa7a3c9];
function house(i0: number, j0: number, k: number, w: number, d: number, floors: number, mat: Mat, tint: number | undefined, r: () => number, roof = true) {
  const owner = 'world';
  for (let f = 0; f < floors; f++) {
    const kk = k + f;
    for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) {
      if (f > 0 && i === 0 && j === 0) continue; // stair well
      placePiece('floor', i0 + i, j0 + j, kk, 'x', 0, mat, owner, tint);
    }
    const doorEdge = Math.floor(r() * w);
    for (let i = 0; i < w; i++) {
      const a = placePiece('wall', i0 + i, j0, kk, 'x', 0, mat, owner, tint), b = placePiece('wall', i0 + i, j0 + d, kk, 'x', 0, mat, owner, tint);
      if (f === 0 && i === doorEdge && a) editPiece(a); else if (a && r() < 0.5) { editPiece(a); editPiece(a); }
      if (b && r() < 0.5) { editPiece(b); editPiece(b); }
    }
    for (let j = 0; j < d; j++) {
      const a = placePiece('wall', i0, j0 + j, kk, 'z', 0, mat, owner, tint), b = placePiece('wall', i0 + w, j0 + j, kk, 'z', 0, mat, owner, tint);
      if (b && f === 0 && j === d - 1) editPiece(b); else if (b && r() < 0.4) { editPiece(b); editPiece(b); }
      if (a && r() < 0.3) { editPiece(a); editPiece(a); }
    }
    if (f > 0) placePiece('ramp', i0 + 0, j0 + 0, kk - 1, 'x', 0, mat, owner, tint);
    for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) {
      if (i === 0 && j === 0) continue;
      lootSpots.push({ x: (i0 + i + 0.5) * G, y: kk * G, z: (j0 + j + 0.5) * G, kind: r() < 0.35 ? 'chest' : r() < 0.6 ? 'floor' : 'ammo' });
    }
  }
  if (roof) for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) placePiece('roof', i0 + i, j0 + j, k + floors, 'x', 0, mat, owner, tint);
}

function buildTown(scene: THREE.Scene, p: POI, r: () => number) {
  const ci = Math.round(p.x / G), cj = Math.round(p.z / G), k = p.level / G;
  const spots: number[][] = p.style === 'summit' ? [] : [[-8, -8], [2, -9], [-9, 2], [3, 3], [-3, -2], [6, -3], [-6, 7], [7, 6]];
  const count = p.style === 'outpost' || p.style === 'lodge' ? 4 : p.style === 'farm' ? 4 : 7;
  for (let n = 0; n < count && n < spots.length; n++) {
    const [di, dj] = spots[n];
    if (p.style === 'farm' && n === 0) { house(ci + di, cj + dj, k, 3, 4, 2, 'wood', 0xb24a3a, r, true); continue; } // barn
    if (p.style === 'yard') { house(ci + di, cj + dj, k, 3, 2, 1 + (n % 2), 'metal', undefined, r, n % 3 !== 0); continue; }
    const mat: Mat = p.style === 'harbor' || p.style === 'lodge' || r() < 0.6 ? 'wood' : 'stone';
    house(ci + di, cj + dj, k, 2 + (r() < 0.5 ? 1 : 0), 2, r() < 0.45 ? 2 : 1, mat, mat === 'wood' ? PAINT[Math.floor(r() * PAINT.length)] : undefined, r);
  }
  if (p.style === 'summit') { // radio tower landmark built from metal pieces
    for (let f = 0; f < 6; f++) { for (const [i, j, a] of [[0, 0, 'x'], [0, 1, 'x'], [0, 0, 'z'], [1, 0, 'z']] as const) { const w = placePiece('wall', ci + i, cj + j, k + f, a, 0, 'metal', 'world'); if (w) { editPiece(w); editPiece(w); } } }
    placePiece('floor', ci, cj, k + 6, 'x', 0, 'metal', 'world'); placePiece('roof', ci, cj, k + 6, 'x', 0, 'metal', 'world');
    lootSpots.push({ x: ci * G + 2, y: k * G, z: cj * G + 2, kind: 'chest' }, { x: ci * G + 2, y: (k + 6) * G, z: cj * G + 2, kind: 'chest' });
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.8), new THREE.MeshBasicMaterial({ color: 0xff3a3a })); beacon.position.set(ci * G + 2, (k + 6) * G + 2.4, cj * G + 2); scene.add(beacon);
  }
  // props: crates, cars, fences
  const ty = p.level;
  for (let n = 0; n < (p.style === 'summit' ? 2 : 8); n++) {
    const a = r() * Math.PI * 2, d = p.r * (0.3 + r() * 0.6), x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
    if (p.style === 'yard' || (p.style !== 'farm' && r() < 0.3)) addCar(scene, x, ty, z, r); else addCrate(scene, x, ty, z);
  }
  if (p.style === 'farm') for (let s = -40; s < 40; s += 4) { addFence(scene, p.x + s, ty, p.z + 42, 'x'); addFence(scene, p.x + 42, ty, p.z + s, 'z'); }
  if (p.style === 'harbor') { // pier
    const pier = new THREE.Mesh(new THREE.BoxGeometry(8, 0.5, 40), new THREE.MeshStandardMaterial({ color: 0x8a6a4a })); pier.position.set(p.x - 60, 1.8, p.z - 30); pier.castShadow = pier.receiveShadow = true; scene.add(pier);
    addCollider({ minX: p.x - 64, maxX: p.x - 56, minZ: p.z - 50, maxZ: p.z - 10, minY: 1.55, maxY: 2.05 });
    lootSpots.push({ x: p.x - 60, y: 2.05, z: p.z - 46, kind: 'chest' });
  }
  for (let n = 0; n < 6; n++) { const a = r() * Math.PI * 2, d = p.r * 0.8 * r(); lootSpots.push({ x: p.x + Math.cos(a) * d, y: ty, z: p.z + Math.sin(a) * d, kind: r() < 0.5 ? 'floor' : 'ammo' }); }
}

const crateGeo = new THREE.BoxGeometry(1.4, 1.4, 1.4); let crateMat: THREE.Material;
function addCrate(scene: THREE.Scene, x: number, y: number, z: number) {
  crateMat ??= new THREE.MeshStandardMaterial({ color: 0xa07040, roughness: 0.9 });
  const m = new THREE.Mesh(crateGeo, crateMat); m.position.set(x, y + 0.7, z); m.castShadow = m.receiveShadow = true; scene.add(m);
  const pr: Prop = { kind: 'crate', mat: 'wood', hp: 60, x, y, z, colliders: [], mesh: m, alive: true };
  pr.colliders.push(addCollider({ minX: x - 0.7, maxX: x + 0.7, minZ: z - 0.7, maxZ: z + 0.7, minY: y, maxY: y + 1.4, owner: pr })); props.push(pr);
}
function addCar(scene: THREE.Scene, x: number, y: number, z: number, r: () => number) {
  const g = new THREE.Group(), col = [0xc0392b, 0x2e86c1, 0xf4d03f, 0x6c7a89][Math.floor(r() * 4)], rot = r() < 0.5;
  const body = new THREE.Mesh(new THREE.BoxGeometry(2, 1, 4.2), new THREE.MeshStandardMaterial({ color: col, metalness: 0.4, roughness: 0.4 })); body.position.y = 0.8;
  const cab = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.8, 2.2), new THREE.MeshStandardMaterial({ color: 0x223344, metalness: 0.6, roughness: 0.2 })); cab.position.set(0, 1.6, -0.2);
  g.add(body, cab); for (const [wx, wz] of [[-1, 1.3], [1, 1.3], [-1, -1.3], [1, -1.3]]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.3, 10), new THREE.MeshStandardMaterial({ color: 0x111111 })); w.rotation.z = Math.PI / 2; w.position.set(wx, 0.4, wz); g.add(w); }
  g.traverse(o => { o.castShadow = true; }); if (rot) g.rotation.y = Math.PI / 2; g.position.set(x, y, z); scene.add(g);
  const hx = rot ? 2.1 : 1, hz = rot ? 1 : 2.1, pr: Prop = { kind: 'car', mat: 'metal', hp: 300, x, y, z, colliders: [], mesh: g, alive: true };
  pr.colliders.push(addCollider({ minX: x - hx, maxX: x + hx, minZ: z - hz, maxZ: z + hz, minY: y, maxY: y + 2, owner: pr })); props.push(pr);
}
const fenceGeo = new THREE.BoxGeometry(4, 1.1, 0.15); let fenceMat: THREE.Material;
function addFence(scene: THREE.Scene, x: number, y: number, z: number, axis: 'x' | 'z') {
  fenceMat ??= new THREE.MeshStandardMaterial({ color: 0xe8e0d0 });
  const m = new THREE.Mesh(fenceGeo, fenceMat); m.position.set(x, y + 0.55, z); if (axis === 'z') m.rotation.y = Math.PI / 2; m.castShadow = true; scene.add(m);
  const hx = axis === 'x' ? 2 : 0.1, hz = axis === 'x' ? 0.1 : 2, pr: Prop = { kind: 'fence', mat: 'wood', hp: 40, x, y, z, colliders: [], mesh: m, alive: true };
  pr.colliders.push(addCollider({ minX: x - hx, maxX: x + hx, minZ: z - hz, maxZ: z + hz, minY: y, maxY: y + 1.1, owner: pr, noWalk: true })); props.push(pr);
}

function scatterNature(scene: THREE.Scene, r: () => number, quality: number) {
  const nTree = quality > 1 ? 2600 : quality > 0 ? 1900 : 1200;
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.25, 0.4, 4, 6), new THREE.MeshLambertMaterial({ color: 0x6b4a2e }), nTree);
  const leafA = new THREE.InstancedMesh(new THREE.ConeGeometry(2.4, 6, 7), new THREE.MeshLambertMaterial({ color: 0x2f6b3a }), nTree);
  const leafB = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(2.6, 0), new THREE.MeshLambertMaterial({ color: 0x4f8a35, flatShading: true }), nTree);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), zero = new THREE.Matrix4().makeScale(0, 0, 0);
  let n = 0, tries = 0;
  while (n < nTree && tries++ < nTree * 20) {
    const x = (r() - 0.5) * 1150, z = (r() - 0.5) * 1150, y = height(x, z);
    if (y < 2 || y > 60) continue;
    const forest = fbm(x / 120 + 40, z / 120, 3);
    if (forest < 0.05 && r() > 0.08) continue;
    if (POIS.some(o => Math.hypot(x - o.x, z - o.z) < o.r + 10) || roadDist(x, z) < 7) continue;
    const sc = 0.8 + r() * 0.6, pine = y > 25 || forest > 0.25;
    q.setFromEuler(new THREE.Euler(0, r() * 6, 0));
    p.set(x, y + 2 * sc, z); s.set(sc, sc, sc); m4.compose(p, q, s); trunk.setMatrixAt(n, m4);
    p.set(x, y + (pine ? 6.5 : 6) * sc, z); m4.compose(p, q, s);
    leafA.setMatrixAt(n, pine ? m4 : zero); leafB.setMatrixAt(n, pine ? zero : m4);
    const pr: Prop = { kind: 'tree', mat: 'wood', hp: 120, x, y, z, colliders: [], inst: [trunk, leafA, leafB], idx: n, alive: true };
    pr.colliders.push(addCollider({ minX: x - 0.45, maxX: x + 0.45, minZ: z - 0.45, maxZ: z + 0.45, minY: y, maxY: y + 9 * sc, owner: pr }));
    props.push(pr); n++;
  }
  trunk.count = leafA.count = leafB.count = n;
  for (const im of [trunk, leafA, leafB]) { im.castShadow = true; im.receiveShadow = true; scene.add(im); }
  const nRock = 320, rock = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1.6, 0), new THREE.MeshLambertMaterial({ color: 0x8b8a86, flatShading: true }), nRock);
  let k = 0;
  while (k < nRock) {
    const x = (r() - 0.5) * 1150, z = (r() - 0.5) * 1150, y = height(x, z); if (y < 1.5 || POIS.some(o => Math.hypot(x - o.x, z - o.z) < o.r + 6)) continue;
    const sc = 0.7 + r() * 1.2; p.set(x, y + 0.6 * sc, z); s.set(sc * 1.3, sc, sc); q.setFromEuler(new THREE.Euler(r(), r() * 6, r())); m4.compose(p, q, s); rock.setMatrixAt(k, m4);
    const pr: Prop = { kind: 'rock', mat: 'stone', hp: 200, x, y, z, colliders: [], inst: [rock], idx: k, alive: true };
    pr.colliders.push(addCollider({ minX: x - 1.6 * sc, maxX: x + 1.6 * sc, minZ: z - 1.4 * sc, maxZ: z + 1.4 * sc, minY: y - 1, maxY: y + 1.8 * sc, owner: pr }));
    props.push(pr); k++;
  }
  rock.castShadow = rock.receiveShadow = true; scene.add(rock);
}

/** Damage a prop; returns materials harvested. */
export function damageProp(pr: Prop, dmg: number, scene: THREE.Scene) {
  if (!pr.alive) return 0;
  pr.hp -= dmg;
  if (pr.mesh) { pr.mesh.scale.setScalar(0.96); setTimeout(() => pr.mesh && pr.mesh.scale.setScalar(1), 80); }
  if (pr.hp <= 0) {
    pr.alive = false; for (const c of pr.colliders) removeCollider(c);
    if (pr.inst && pr.idx !== undefined) { const z = new THREE.Matrix4().makeScale(0, 0, 0); for (const im of pr.inst) { im.setMatrixAt(pr.idx, z); im.instanceMatrix.needsUpdate = true; } }
    if (pr.mesh) scene.remove(pr.mesh);
    fx.debris(pr.x, pr.y + 1.5, pr.z, pr.kind === 'tree' ? 0x4f8a35 : pr.mat === 'stone' ? 0x8b8a86 : pr.mat === 'metal' ? 0x9fb0c0 : 0xa07040);
  }
  return pr.kind === 'tree' ? 6 : pr.kind === 'rock' ? 5 : pr.kind === 'car' ? 8 : 4;
}
export function poiAt(x: number, z: number) { for (const p of POIS) if (Math.hypot(x - p.x, z - p.z) < p.r + 25) return p.name; return ''; }
