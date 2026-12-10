// Rendering of the ocean: terrain with caustics, water surface, sky, fog, light, caves, vegetation, particles.
import * as THREE from 'three';
import { G, U } from './ctx';
import { BIOMES, CAVERNS, N, RES, HALF, COL, heightGrid, isHoleCell, buildCaves, CAVE_R, floorAt, biomeAt, biomeWeights, addSolid, WORLD_R } from './world';
import { rng, clamp, lerp } from './util';

const CAUSTIC_GLSL = `
varying vec3 vWPos; uniform float uTime; uniform float uCaus;
float causF(vec2 p){ float t=uTime*0.5; vec2 i=p; float c=0.0;
  for(int n=0;n<3;n++){ float tt=t*(1.0-3.5/float(n+1)); i=p+vec2(cos(tt-i.x)+sin(tt+i.y), sin(tt-i.y)+cos(tt+i.x));
    c+=1.0/length(vec2(p.x/(sin(i.x+tt)/0.006), p.y/(cos(i.y+tt)/0.006))); }
  c/=3.0; c=1.17-pow(c,1.4); return pow(clamp(c,0.0,1.0),7.0); }
`;
/** Patch a standard material: world-space caustics on upward faces, and optional vertex sway for plants. */
export function oceanMat(params: THREE.MeshStandardMaterialParameters, opts: { sway?: number; swayH?: number; caustics?: boolean } = {}) {
  const m = new THREE.MeshStandardMaterial(params);
  const caus = opts.caustics !== false;
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = U.time; sh.uniforms.uCaus = U.caus;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; uniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      ${opts.sway ? `{ vec3 ip = vec3(0.0);
        #ifdef USE_INSTANCING
        ip = instanceMatrix[3].xyz;
        #endif
        float hk = pow(clamp(position.y/${(opts.swayH || 30).toFixed(1)},0.0,1.0),1.6);
        transformed.x += sin(uTime*0.7+ip.x*0.07+ip.z*0.05)*${opts.sway.toFixed(2)}*hk;
        transformed.z += cos(uTime*0.55+ip.z*0.09)*${(opts.sway * 0.7).toFixed(2)}*hk; }` : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 wp = vec4(transformed,1.0);
        #ifdef USE_INSTANCING
        wp = instanceMatrix*wp;
        #endif
        vWPos = (modelMatrix*wp).xyz; }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + CAUSTIC_GLSL)
      .replace('#include <dithering_fragment>', `${caus ? `{ float cd = clamp(1.0 + vWPos.y/140.0, 0.0, 1.0) * clamp(-vWPos.y*0.5,0.0,1.0);
        float up = clamp(normal.y, 0.0, 1.0);
        gl_FragColor.rgb += vec3(0.55,0.85,1.0) * causF(vWPos.xz*0.09) * cd * uCaus * 0.35 * (0.4+0.6*up); }` : ''}
      #include <dithering_fragment>`);
  };
  return m;
}

export interface Vent { x: number; y: number; z: number; heat: number }
export const vents: Vent[] = [];
export const env = { sky: new THREE.Color(), fogCol: new THREE.Color(), sunI: 1, ambI: 1, underwater: true };

let sun: THREE.DirectionalLight, hemi: THREE.HemisphereLight, flash: THREE.SpotLight, fog: THREE.FogExp2, waterTop: THREE.Mesh, waterBot: THREE.Mesh, snow: THREE.Points, skyDome: THREE.Mesh;
const bubbleMax = 400; let bubbles: THREE.Points, bPos: Float32Array, bVel: Float32Array, bLife: Float32Array, bHead = 0;
export const chunkGroups: { g: THREE.Object3D; x: number; z: number }[] = [];

export function initScene(canvas: HTMLCanvasElement) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.1;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.1, 1400);
  G.renderer = renderer; G.scene = scene; G.camera = camera;
  fog = new THREE.FogExp2(0x2bb3c4, 0.012); scene.fog = fog;
  sun = new THREE.DirectionalLight(0xfff4e0, 2.2); sun.position.set(100, 300, 60); scene.add(sun, sun.target);
  hemi = new THREE.HemisphereLight(0x9fe8ff, 0x203040, 0.9); scene.add(hemi);
  flash = new THREE.SpotLight(0xfff2d0, 0, 70, 0.45, 0.5, 1.2); flash.position.set(0.3, -0.2, 0); flash.target.position.set(0, 0, -10);
  camera.add(flash, flash.target); scene.add(camera);

  buildTerrain(scene);
  buildWater(scene);
  buildCaveMesh(scene);
  buildDecor(scene);
  buildParticles(scene);
  addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight, false); });
  renderer.setSize(innerWidth, innerHeight, false);
  return { renderer, scene, camera };
}

function buildTerrain(scene: THREE.Scene) {
  // Split into tiles so the GPU can frustum-cull and we can distance-cull.
  const T = 8, per = (N - 1) / T; const H = heightGrid();
  const mat = oceanMat({ vertexColors: true, roughness: 0.95, metalness: 0 });
  for (let tj = 0; tj < T; tj++) for (let ti = 0; ti < T; ti++) {
    const i0 = Math.floor(ti * per), i1 = Math.floor((ti + 1) * per), j0 = Math.floor(tj * per), j1 = Math.floor((tj + 1) * per);
    const w = i1 - i0 + 1, h = j1 - j0 + 1;
    const pos = new Float32Array(w * h * 3), col = new Float32Array(w * h * 3); const idx: number[] = [];
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const gi = i0 + i, gj = j0 + j, k = (j * w + i) * 3, g = gj * N + gi;
      pos[k] = gi * RES - HALF; pos[k + 1] = H[g]; pos[k + 2] = gj * RES - HALF;
      col[k] = COL[g * 3]; col[k + 1] = COL[g * 3 + 1]; col[k + 2] = COL[g * 3 + 2];
    }
    for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) {
      const gi = i0 + i, gj = j0 + j;
      if (isHoleCell(gi, gj) || isHoleCell(gi + 1, gj) || isHoleCell(gi, gj + 1) || isHoleCell(gi + 1, gj + 1)) continue;
      const a = j * w + i, b = a + 1, c = a + w, d = c + 1; idx.push(a, c, b, b, c, d);
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setIndex(idx); geo.computeVertexNormals(); geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, mat); m.matrixAutoUpdate = false; scene.add(m);
  }
}

function buildWater(scene: THREE.Scene) {
  const g = new THREE.PlaneGeometry(2600, 2600, 1, 1); g.rotateX(-Math.PI / 2);
  waterBot = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x8fe6ff, side: THREE.BackSide, transparent: true, opacity: 0.85, fog: true }));
  waterTop = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x0f5e78, roughness: 0.15, metalness: 0.3, transparent: true, opacity: 0.92 }));
  waterBot.position.y = waterTop.position.y = 0; scene.add(waterBot, waterTop);
  skyDome = new THREE.Mesh(new THREE.SphereGeometry(1200, 24, 12), new THREE.MeshBasicMaterial({ color: 0x8fd0ff, side: THREE.BackSide, fog: false }));
  scene.add(skyDome);
}

let caveMat: THREE.MeshStandardMaterial;
function buildCaveMesh(scene: THREE.Scene) {
  const curves = buildCaves();
  caveMat = oceanMat({ color: 0x3a4660, roughness: 0.8, side: THREE.BackSide, emissive: 0x0a1a30, emissiveIntensity: 0.6 }, { caustics: false });
  const R = rng(77); const crystal = new THREE.OctahedronGeometry(1, 0); crystal.scale(0.5, 1.8, 0.5);
  const cmat = new THREE.MeshStandardMaterial({ color: 0x7ab8ff, emissive: 0x3a7aff, emissiveIntensity: 1.6, roughness: 0.2, transparent: true, opacity: 0.9 });
  const inst = new THREE.InstancedMesh(crystal, cmat, 900); let n = 0; const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  for (const c of curves) {
    const tube = new THREE.Mesh(new THREE.TubeGeometry(c, Math.ceil(c.getLength() / 3), CAVE_R, 12, false), caveMat); scene.add(tube);
    const L = c.getLength();
    for (let t = 0; t < L; t += 1.4) {
      const u = t / L, p = c.getPointAt(u), tan = c.getTangentAt(u);
      const a = R() * Math.PI * 2; const n1 = new THREE.Vector3(0, 1, 0).cross(tan).normalize(); const n2 = tan.clone().cross(n1).normalize();
      const dir = n1.multiplyScalar(Math.cos(a)).add(n2.multiplyScalar(Math.sin(a))).normalize();
      if (n >= 900) break;
      q.setFromUnitVectors(up, dir.clone().negate()); s.setScalar(0.5 + R() * 1.4);
      m4.compose(p.clone().addScaledVector(dir, CAVE_R - 0.3), q, s); inst.setMatrixAt(n++, m4);
    }
  }
  inst.count = n; scene.add(inst);
  // a few cave lights so it reads as glowing crystal, not black
  for (const c of curves) for (let u = 0.15; u < 1; u += 0.35) { const l = new THREE.PointLight(0x5a9aff, 40, 40, 1.6); l.position.copy(c.getPointAt(u)); scene.add(l); }
}

// ---------- decoration (instanced, chunked) ----------
function scatter(n: number, seed: number, pick: (x: number, z: number, y: number, r: () => number) => boolean) {
  const R = rng(seed); const out: { x: number; y: number; z: number; r: number }[] = [];
  let tries = 0;
  while (out.length < n && tries++ < n * 30) {
    const x = (R() * 2 - 1) * WORLD_R, z = (R() * 2 - 1) * WORLD_R, y = floorAt(x, z);
    if (pick(x, z, y, R)) out.push({ x, y, z, r: R() });
  }
  return out;
}
const bw = (id: string, x: number, z: number) => biomeWeights(x, z)[BIOMES.findIndex(b => b.id === id)];
function addInstanced(scene: THREE.Scene, geo: THREE.BufferGeometry, mat: THREE.Material, pts: { x: number; y: number; z: number; r: number }[], f: (p: any, m: THREE.Matrix4) => void) {
  // chunk by 200 m so off-screen chunks are culled and distant ones hidden
  const chunks = new Map<string, typeof pts>();
  for (const p of pts) { const k = Math.floor(p.x / 200) + ',' + Math.floor(p.z / 200); let a = chunks.get(k); if (!a) chunks.set(k, (a = [])); a.push(p); }
  const m4 = new THREE.Matrix4();
  for (const [k, a] of chunks) {
    const im = new THREE.InstancedMesh(geo, mat, a.length);
    a.forEach((p, i) => { f(p, m4); im.setMatrixAt(i, m4); });
    im.computeBoundingSphere(); scene.add(im);
    const [cx, cz] = k.split(',').map(Number); chunkGroups.push({ g: im, x: cx * 200 + 100, z: cz * 200 + 100 });
  }
}
export const kelpSpots: { x: number; y: number; z: number }[] = [];
function buildDecor(scene: THREE.Scene) {
  const q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), v = new THREE.Vector3();
  // amber kelp: crossed ribbon strips, swaying
  const kg = new THREE.PlaneGeometry(1.6, 34, 1, 10); kg.translate(0, 17, 0); const kg2 = kg.clone().rotateY(Math.PI / 2);
  const kelpGeo = mergeGeos([kg, kg2]);
  const kelp = scatter(2600, 11, (x, z, y, r) => bw('kelp', x, z) > 0.45 && y < -18 && r() < bw('kelp', x, z));
  kelp.forEach(p => kelpSpots.push(p));
  addInstanced(scene, kelpGeo, oceanMat({ color: 0xc89030, roughness: 0.7, side: THREE.DoubleSide, emissive: 0x2a1a00, emissiveIntensity: 0.4 }, { sway: 2.4, swayH: 34 }), kelp,
    (p, m) => { const h = 0.5 + p.r * 0.9; m.compose(v.set(p.x, p.y - 0.5, p.z), q.setFromEuler(e.set(0, p.r * 6, 0)), s.set(1, Math.min(h, (-p.y - 2) / 34), 1)); });
  // sea grass in sunlit / reefs
  const gg = new THREE.ConeGeometry(0.25, 2.2, 3, 1, true); gg.translate(0, 1.1, 0);
  addInstanced(scene, gg, oceanMat({ color: 0x5ab070, roughness: 0.8, side: THREE.DoubleSide }, { sway: 0.5, swayH: 2.2 }), scatter(5000, 12, (x, z, y) => (bw('sunlit', x, z) > 0.4 || bw('reefs', x, z) > 0.5) && y > -80),
    (p, m) => m.compose(v.set(p.x, p.y, p.z), q.setFromEuler(e.set((p.r - 0.5) * 0.4, p.r * 9, 0)), s.setScalar(0.6 + p.r)));
  // coral heads
  const cg = new THREE.IcosahedronGeometry(1, 1); cg.scale(1.4, 0.8, 1.4);
  const coral = scatter(1800, 13, (x, z, y) => (bw('sunlit', x, z) > 0.35 || bw('reefs', x, z) > 0.35) && y > -90);
  const coralMat = oceanMat({ color: 0xffffff, roughness: 0.9, vertexColors: false });
  const im = coral.map(p => p); addInstanced(scene, cg, coralMat, im, (p, m) => m.compose(v.set(p.x, p.y + 0.3, p.z), q.setFromEuler(e.set(0, p.r * 7, 0)), s.setScalar(0.6 + p.r * 2.2)));
  tintChunks(coralMat, [0xf08a9a, 0xffb060, 0xc080ff, 0x60d0c0, 0xf0f0e0]);
  // tube coral / reef pillars in reefs
  const pg = new THREE.CylinderGeometry(0.4, 0.7, 5, 6); pg.translate(0, 2.5, 0);
  addInstanced(scene, pg, oceanMat({ color: 0xd8c0b0, roughness: 0.9 }), scatter(900, 14, (x, z) => bw('reefs', x, z) > 0.4),
    (p, m) => m.compose(v.set(p.x, p.y, p.z), q.setFromEuler(e.set((p.r - .5) * .3, 0, (p.r - .5) * .3)), s.set(1, 0.5 + p.r * 2, 1)));
  // crimson frond weed (red, short, dense)
  const fg = new THREE.PlaneGeometry(1.2, 3, 1, 3); fg.translate(0, 1.5, 0); const fgeo = mergeGeos([fg, fg.clone().rotateY(Math.PI / 2)]);
  addInstanced(scene, fgeo, oceanMat({ color: 0xc03040, roughness: 0.6, side: THREE.DoubleSide, emissive: 0x300008 }, { sway: 0.6, swayH: 3 }), scatter(4500, 15, (x, z) => bw('crimson', x, z) > 0.45),
    (p, m) => m.compose(v.set(p.x, p.y, p.z), q.setFromEuler(e.set(0, p.r * 7, 0)), s.setScalar(0.7 + p.r * 1.2)));
  // boulders (with collision)
  const rg = new THREE.DodecahedronGeometry(1, 1);
  const rocks = scatter(1400, 16, (x, z) => Math.hypot(x, z) > 40);
  addInstanced(scene, rg, oceanMat({ color: 0x6a6a70, roughness: 1, flatShading: true }), rocks, (p, m) => {
    const sc = 1.5 + p.r * p.r * 7; m.compose(v.set(p.x, p.y + sc * 0.3, p.z), q.setFromEuler(e.set(p.r * 3, p.r * 5, 0)), s.set(sc, sc * 0.7, sc));
    addSolid({ kind: 'sphere', x: p.x, y: p.y + sc * 0.3, z: p.z, r: sc * 0.78, hx: 0, hy: 0, hz: 0 });
  });
  // thermal vents: chimneys with glowing tops
  const vg = new THREE.CylinderGeometry(1.2, 3.4, 12, 7, 3); vg.translate(0, 6, 0);
  const vpts = scatter(70, 17, (x, z) => bw('thermal', x, z) > 0.6);
  vpts.forEach(p => vents.push({ x: p.x, y: p.y + 12 * (0.6 + p.r), z: p.z, heat: 70 + p.r * 30 }));
  addInstanced(scene, vg, oceanMat({ color: 0x2a2420, roughness: 1, emissive: 0x401000, emissiveIntensity: 0.6, flatShading: true }), vpts, (p, m) => {
    const k = 0.6 + p.r; m.compose(v.set(p.x, p.y - 0.5, p.z), q.identity(), s.set(k, k, k));
    addSolid({ kind: 'sphere', x: p.x, y: p.y + 4 * k, z: p.z, r: 3 * k, hx: 0, hy: 0, hz: 0 });
  });
  const glow = new THREE.SphereGeometry(1.1, 8, 6);
  addInstanced(scene, glow, new THREE.MeshBasicMaterial({ color: 0xff7a20 }), vpts, (p, m) => { const k = 0.6 + p.r; m.compose(v.set(p.x, p.y + 12 * k - 0.6, p.z), q.identity(), s.setScalar(k)); });
  // trench: pale bioluminescent stalks
  const tg = new THREE.CylinderGeometry(0.08, 0.15, 6, 4); tg.translate(0, 3, 0);
  addInstanced(scene, tg, new THREE.MeshStandardMaterial({ color: 0x203050, emissive: 0x40a0ff, emissiveIntensity: 1.2 }), scatter(1600, 18, (x, z, y) => y < -280 && Math.hypot(x, z) < 900),
    (p, m) => m.compose(v.set(p.x, p.y, p.z), q.setFromEuler(e.set((p.r - .5) * .5, 0, (p.r - .5) * .5)), s.set(1, 0.5 + p.r * 2, 1)));
  // crimson glow anemones
  const ag = new THREE.SphereGeometry(0.6, 6, 4);
  addInstanced(scene, ag, new THREE.MeshStandardMaterial({ color: 0x601020, emissive: 0xff3050, emissiveIntensity: 0.9 }), scatter(700, 19, (x, z) => bw('crimson', x, z) > 0.5),
    (p, m) => m.compose(v.set(p.x, p.y + 0.3, p.z), q.identity(), s.setScalar(0.5 + p.r)));
}
function tintChunks(mat: THREE.MeshStandardMaterial, cols: number[]) {
  const c = new THREE.Color();
  for (const ch of chunkGroups) { const im = ch.g as THREE.InstancedMesh; if (im.material !== mat) continue; for (let i = 0; i < im.count; i++) im.setColorAt(i, c.setHex(cols[(i * 7 + Math.floor(ch.x)) % cols.length >>> 0] || cols[0])); if (im.instanceColor) im.instanceColor.needsUpdate = true; }
}
export function mergeGeos(gs: THREE.BufferGeometry[]) {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = []; let off = 0;
  for (const g0 of gs) { const g = g0.index ? g0 : g0; const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); if (u) uv.push(u.getX(i), u.getY(i)); else uv.push(0, 0); }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + off); else for (let i = 0; i < p.count; i++) idx.push(i + off);
    off += p.count; }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); out.setIndex(idx); return out;
}

// ---------- particles ----------
const SNOW_BOX = 70;
function buildParticles(scene: THREE.Scene) {
  const n = 3000, p = new Float32Array(n * 3), R = rng(5);
  for (let i = 0; i < n * 3; i++) p[i] = (R() - 0.5) * SNOW_BOX;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uCam: { value: new THREE.Vector3() }, uTime: U.time, uCol: { value: new THREE.Color(0xd0f0ff) }, uA: { value: 0.6 } },
    vertexShader: `uniform vec3 uCam; uniform float uTime; varying float vA;
      void main(){ vec3 p = position + vec3(sin(uTime*0.2+position.y)*0.6, -uTime*0.25, cos(uTime*0.17+position.x)*0.6);
        p = mod(p - uCam + ${SNOW_BOX / 2}.0, ${SNOW_BOX}.0) - ${SNOW_BOX / 2}.0 + uCam;
        vec4 mv = modelViewMatrix*vec4(p,1.0); gl_Position = projectionMatrix*mv; float d = -mv.z;
        gl_PointSize = clamp(90.0/d, 1.0, 5.0); vA = smoothstep(${SNOW_BOX / 2}.0, 8.0, d) * step(p.y, 0.0); }`,
    fragmentShader: `uniform vec3 uCol; uniform float uA; varying float vA; void main(){ vec2 c = gl_PointCoord-0.5; if(dot(c,c)>0.25) discard; gl_FragColor = vec4(uCol, uA*vA); }`,
  });
  snow = new THREE.Points(g, mat); snow.frustumCulled = false; scene.add(snow);
  bPos = new Float32Array(bubbleMax * 3); bVel = new Float32Array(bubbleMax); bLife = new Float32Array(bubbleMax);
  for (let i = 0; i < bubbleMax; i++) bPos[i * 3 + 1] = 9999;
  const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(bPos, 3));
  bubbles = new THREE.Points(bg, new THREE.PointsMaterial({ color: 0xe0f8ff, size: 0.12, transparent: true, opacity: 0.75, depthWrite: false }));
  bubbles.frustumCulled = false; scene.add(bubbles);
}
/** Pooled bubble emitter: reuses a ring buffer of particles. */
export function emitBubbles(x: number, y: number, z: number, n: number, spread = 0.3) {
  for (let k = 0; k < n; k++) { const i = bHead; bHead = (bHead + 1) % bubbleMax; bPos[i * 3] = x + (Math.random() - .5) * spread; bPos[i * 3 + 1] = y + (Math.random() - .5) * spread; bPos[i * 3 + 2] = z + (Math.random() - .5) * spread; bVel[i] = 1 + Math.random() * 1.5; bLife[i] = 3 + Math.random() * 3; }
}
let ventT = 0;
export function updateScene(dt: number) {
  const cam = G.camera as THREE.PerspectiveCamera; U.time.value = G.time;
  // bubbles
  for (let i = 0; i < bubbleMax; i++) { if (bLife[i] <= 0) continue; bLife[i] -= dt; bPos[i * 3 + 1] += bVel[i] * dt; bPos[i * 3] += Math.sin(G.time * 3 + i) * dt * 0.3; if (bLife[i] <= 0 || bPos[i * 3 + 1] > -0.1) { bLife[i] = 0; bPos[i * 3 + 1] = 9999; } }
  (bubbles.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  ventT -= dt; if (ventT < 0) { ventT = 0.15; for (const v of vents) if (Math.abs(v.x - cam.position.x) < 90 && Math.abs(v.z - cam.position.z) < 90) emitBubbles(v.x, v.y, v.z, 2, 0.8); }
  // lighting by time of day & depth
  const ang = (G.day - 0.25) * Math.PI * 2, sunH = Math.sin(ang);
  const dayK = clamp(sunH * 2 + 0.15, 0.04, 1);
  U.sunDir.value.set(Math.cos(ang), Math.max(0.1, sunH), 0.3).normalize();
  sun.position.copy(cam.position).addScaledVector(U.sunDir.value, 200); sun.target.position.copy(cam.position);
  const y = cam.position.y, under = y < 0; env.underwater = under;
  const depthK = under ? clamp(Math.exp(y / 90), 0.0, 1) : 1;
  const b = biomeAt(cam.position.x, y, cam.position.z);
  env.sunI = dayK; sun.intensity = 2.4 * dayK * depthK; hemi.intensity = (0.25 + 0.75 * dayK) * (0.12 + 0.88 * depthK) + 0.06;
  U.caus.value = dayK;
  if (under) {
    const fc = env.fogCol.setHex(b.fog).lerp(new THREE.Color(b.fogDeep), clamp(-y / 260, 0, 1));
    fc.multiplyScalar(0.12 + 0.88 * dayK * (0.25 + 0.75 * depthK));
    if (b === CAVERNS) fc.setHex(0x0c1a30);
    fog.color.copy(fc); fog.density = lerp(fog.density, b.density * (b === CAVERNS ? 1 : 1 + clamp(-y / 400, 0, 1)), 1 - Math.exp(-dt * 2));
    (G.scene as THREE.Scene).background = fc; skyDome.visible = false; waterTop.visible = false; waterBot.visible = true;
    (waterBot.material as THREE.MeshBasicMaterial).color.setHex(0x8fe6ff).multiplyScalar(0.2 + 0.8 * dayK);
    (snow.material as THREE.ShaderMaterial).uniforms.uA.value = 0.55;
  } else {
    const sky = env.sky.setHex(0x8fd0ff).lerp(new THREE.Color(0x0a1028), 1 - dayK); if (sunH > -0.1 && sunH < 0.25) sky.lerp(new THREE.Color(0xff9a60), 0.35 * (1 - Math.abs(sunH - 0.07) / 0.18));
    fog.color.copy(sky); fog.density = 0.0012; (G.scene as THREE.Scene).background = sky; (skyDome.material as THREE.MeshBasicMaterial).color.copy(sky);
    skyDome.visible = true; skyDome.position.copy(cam.position); waterTop.visible = true; waterBot.visible = false;
    (snow.material as THREE.ShaderMaterial).uniforms.uA.value = 0;
  }
  // inside a habitat or the pod: clear air, no water planes slicing through the cabin
  const inside = G.player?.interior;
  if (inside) { fog.density = 0.004; (snow.material as THREE.ShaderMaterial).uniforms.uA.value = 0; if (inside.id === 'pod') { waterTop.visible = waterBot.visible = false; } }
  ((snow.material as THREE.ShaderMaterial).uniforms.uCam.value as THREE.Vector3).copy(cam.position);
  waterTop.position.x = waterBot.position.x = cam.position.x; waterTop.position.z = waterBot.position.z = cam.position.z;
  // distance-cull decor chunks
  for (const c of chunkGroups) c.g.visible = Math.abs(c.x - cam.position.x) < 420 && Math.abs(c.z - cam.position.z) < 420;
}
export function setFlashlight(on: boolean, k = 1) { flash.intensity = on ? 160 * k : 0; }
export function caveMatRef() { return caveMat; }
