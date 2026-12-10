// World entities: resource nodes, plants, fragments, story sites, terminals, crates, the escape pod.
// All are interactables found by ray-picking. Placement is seeded so ids are stable across saves.
import * as THREE from 'three';
import { G } from './ctx';
import { floorAt, BIOMES, biomeWeights, WORLD_R, addSolid, entranceTops, inCave } from './world';
import { rng, clamp } from './util';
import { FRAGMENTS, DATABANK, ITEMS } from './data';
import { Interior } from './interior';
import { oceanMat } from './scene';

export interface Ent {
  id: string; kind: string; pos: THREE.Vector3; r: number; mesh: THREE.Object3D | null;
  label: () => string; act?: () => void; scan?: string; frag?: string; alive: boolean; regrow?: number; needs?: string; site?: boolean; moving?: () => THREE.Vector3; hold?: number;
}
export const ents: Ent[] = [];
const byId = new Map<string, Ent>();
const grid = new Map<string, Ent[]>();
const gk = (x: number, z: number) => Math.floor(x / 32) + ',' + Math.floor(z / 32);
function reg(e: Ent) { ents.push(e); byId.set(e.id, e); if (!e.moving) { const k = gk(e.pos.x, e.pos.z); let a = grid.get(k); if (!a) grid.set(k, (a = [])); a.push(e); } if (e.mesh) G.scene.add(e.mesh); return e; }
export const ent = (id: string) => byId.get(id);
const moving: Ent[] = [];

// ---- shared geometry/materials ----
const geo = {
  rock: new THREE.DodecahedronGeometry(0.7, 0), pod: new THREE.SphereGeometry(0.35, 8, 6), disc: new THREE.CylinderGeometry(0.6, 0.7, 0.15, 8),
  shard: new THREE.ConeGeometry(0.25, 1.2, 5), crystal: new THREE.OctahedronGeometry(0.5, 0), box: new THREE.BoxGeometry(1, 1, 1),
  clam: new THREE.SphereGeometry(0.9, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2),
};
const matCache: Record<string, THREE.Material> = {};
const mat = (hex: string | number, emissive = 0, ei = 1) => { const k = hex + ':' + emissive + ':' + ei; return (matCache[k] ||= oceanMat({ color: hex as any, roughness: 0.7, emissive, emissiveIntensity: ei, flatShading: true })); };

const ORE: Record<string, [string, number][]> = {
  sunlit: [['titanite', 0.5], ['copper', 0.3], ['quartz', 0.2]], kelp: [['titanite', 0.35], ['copper', 0.35], ['silver', 0.3]],
  reefs: [['silver', 0.4], ['lithium', 0.3], ['quartz', 0.3]], crimson: [['lithium', 0.4], ['magnetite', 0.3], ['silver', 0.3]],
  thermal: [['sulfur', 0.35], ['magnetite', 0.3], ['emberite', 0.35]], trench: [['voidglass', 0.4], ['magnetite', 0.3], ['lithium', 0.3]],
};
const pickOre = (b: string, r: number) => { let acc = 0; for (const [id, p] of ORE[b]) { acc += p; if (r < acc) return id; } return ORE[b][0][0]; };

function giveItem(id: string, n = 1) {
  const left = G.inv.add(id, n);
  if (left) { G.toast(`Inventory full — ${ITEMS[id].name} lost`, 'warn'); return false; }
  G.inv.autoQuick(id); G.toast(`+${n} ${ITEMS[id].name}`, 'item'); G.audio.pick(); return true;
}
export { giveItem };

function place(b: string, n: number, seed: number, minW = 0.5, extra?: (x: number, z: number, y: number) => boolean) {
  const R = rng(seed), bi = BIOMES.findIndex(x => x.id === b), out: THREE.Vector3[] = []; let t = 0;
  const B = BIOMES[bi];
  while (out.length < n && t++ < n * 200) {
    const a = R() * Math.PI * 2, d = Math.sqrt(R()) * 300, x = B.x + Math.cos(a) * d, z = B.z + Math.sin(a) * d;
    if (Math.hypot(x, z) > WORLD_R - 60) continue;
    if (biomeWeights(x, z)[bi] < minW) continue; const y = floorAt(x, z);
    if (extra && !extra(x, z, y)) continue; out.push(new THREE.Vector3(x, y, z));
  }
  return out;
}

export function buildEntities() {
  let seed = 100;
  const node = (b: string, n: number, kind: string, minW = 0.5) => place(b, n, seed++, minW).forEach((p, i) => addNode(`${kind}_${b}_${i}`, kind, b, p, i));
  for (const b of ['sunlit', 'kelp', 'reefs', 'crimson', 'thermal', 'trench']) node(b, b === 'sunlit' ? 140 : 70, 'outcrop', 0.45);
  node('sunlit', 70, 'bladder'); node('kelp', 50, 'bladder'); node('sunlit', 50, 'salt'); node('sunlit', 45, 'quartz'); node('reefs', 30, 'quartz');
  node('sunlit', 40, 'coral'); node('reefs', 60, 'coral'); node('reefs', 28, 'clam'); node('kelp', 120, 'kelpknot');
  node('crimson', 80, 'frond'); node('thermal', 45, 'sulfurbloom', 0.6); node('trench', 40, 'voidshard', 0.5);
  // glassstone clusters inside the tunnels
  const R = rng(999); let ci = 0;
  for (let i = 0; i < 400 && ci < 45; i++) {
    const x = -140 + R() * 420, z = -640 + R() * 300, y = -200 + R() * 60;
    const m = inCave(x, y, z); if (m < 1 || m > 4) continue;
    const p = new THREE.Vector3(x, y, z); addNode('lumen_' + ci, 'lumen', 'caverns', p, ci++);
  }
  // fragments
  FRAGMENTS.forEach((f, fi) => {
    const pts = f.biome === 'caverns' ? [new THREE.Vector3(40, -183, -520), new THREE.Vector3(-90, -204, -600)] : place(f.biome, f.need + 2, 500 + fi * 7, 0.55);
    pts.forEach((p, i) => addFragment(`${f.id}_${i}`, f.id, p));
  });
  buildPod(); buildCamp(); buildLantern(); buildArray(); buildCaveCache();
}

function addNode(id: string, kind: string, biome: string, p: THREE.Vector3, i: number) {
  const r = (i * 0.618) % 1; let mesh: THREE.Object3D, label = '', scan = '', act: () => void, needs: string | undefined, pr = 1;
  const g = new THREE.Group(); g.position.copy(p);
  switch (kind) {
    case 'outcrop': {
      const ore = pickOre(biome, r); const m = new THREE.Mesh(geo.rock, mat(0x5a5a62)); m.scale.set(1.1, 0.8, 1); m.rotation.set(r * 3, r * 7, 0); m.position.y = 0.4;
      const v = new THREE.Mesh(geo.crystal, mat(ITEMS[ore].color, new THREE.Color(ITEMS[ore].color).getHex(), 0.25)); v.scale.setScalar(0.45); v.position.set(0.3, 0.7, 0.2); g.add(m, v);
      label = `Break nodule (${ITEMS[ore].name})`; scan = 'fl_outcrop'; act = () => { if (giveItem(ore, biome === 'sunlit' && r < 0.3 ? 2 : 1)) harvest(e, 300); };
      break;
    }
    case 'bladder': { for (let k = 0; k < 4; k++) { const m = new THREE.Mesh(geo.pod, mat(0x9fd8b5, 0x205030, 0.4)); m.position.set(Math.cos(k * 1.7) * 0.4, 0.4 + k * 0.25, Math.sin(k * 1.7) * 0.4); g.add(m); } label = 'Pick Bladderpod'; scan = 'fl_bladder'; act = () => { if (giveItem('bladder')) harvest(e, 240); }; break; }
    case 'salt': { const m = new THREE.Mesh(geo.disc, mat(0xf2ede0)); m.position.y = 0.08; g.add(m); label = 'Scrape Salt Crust'; act = () => { if (giveItem('salt')) harvest(e, 400); }; break; }
    case 'quartz': { for (let k = 0; k < 3; k++) { const m = new THREE.Mesh(geo.crystal, mat(0xe6f2ff, 0x506070, 0.3)); m.scale.set(0.4, 1, 0.4); m.position.set(k * 0.3 - 0.3, 0.4, (k % 2) * 0.3); m.rotation.z = (k - 1) * 0.3; g.add(m); } label = 'Take Quartz'; act = () => { if (giveItem('quartz')) harvest(e, 400); }; break; }
    case 'coral': { for (let k = 0; k < 5; k++) { const m = new THREE.Mesh(geo.shard, mat(0xf08a9a)); m.position.set(Math.cos(k) * 0.4, 0.6, Math.sin(k) * 0.4); m.rotation.set(Math.cos(k) * 0.5, 0, Math.sin(k) * 0.5); g.add(m); } label = 'Cut Coral Shard'; needs = 'knife'; scan = 'fl_coral'; act = () => { G.audio.knife(); if (giveItem('coral', 2)) harvest(e, 400); }; break; }
    case 'clam': { const a = new THREE.Mesh(geo.clam, mat(0xb0a0c0)); a.scale.y = 0.5; const b = a.clone(); b.rotation.x = Math.PI; b.position.y = 0.05; const pe = new THREE.Mesh(geo.pod, mat(0xf4e6f8, 0x605060, 0.6)); pe.position.y = 0.2; g.add(a, b, pe); label = 'Pry open Mirror Clam'; needs = 'knife'; scan = 'fl_clam'; act = () => { G.audio.knife(); if (giveItem('nacre')) harvest(e, 700); }; pr = 1.3; break; }
    case 'kelpknot': { for (let k = 0; k < 6; k++) { const m = new THREE.Mesh(geo.pod, mat(0xc89a3a)); m.position.set(Math.cos(k) * 0.5, 0.3, Math.sin(k) * 0.5); m.scale.set(1, 1.6, 1); g.add(m); } label = 'Cut Kelp Fibre'; needs = 'knife'; scan = 'fl_kelp'; act = () => { G.audio.knife(); if (giveItem('kelpfibre', 2)) harvest(e, 300); }; break; }
    case 'frond': { for (let k = 0; k < 5; k++) { const m = new THREE.Mesh(geo.shard, mat(0xc02838, 0x400010, 0.6)); m.scale.set(1, 1.8, 1); m.position.set(Math.cos(k * 1.3) * 0.5, 1, Math.sin(k * 1.3) * 0.5); g.add(m); } label = 'Cut Frond Resin'; needs = 'knife'; scan = 'fl_frond'; act = () => { G.audio.knife(); if (giveItem('frondresin')) harvest(e, 400); }; break; }
    case 'sulfurbloom': { for (let k = 0; k < 4; k++) { const m = new THREE.Mesh(geo.crystal, mat(0xe6d84a, 0x605010, 0.5)); m.scale.set(0.4, 0.8, 0.4); m.position.set(Math.cos(k * 2) * 0.4, 0.4, Math.sin(k * 2) * 0.4); g.add(m); } label = 'Collect Sulfur Bloom'; scan = 'fl_vent'; act = () => { if (giveItem('sulfur')) harvest(e, 400); }; break; }
    case 'voidshard': { for (let k = 0; k < 3; k++) { const m = new THREE.Mesh(geo.shard, mat(0x1a2040, 0x3040a0, 0.5)); m.scale.set(1.4, 2, 1.4); m.position.set(k * 0.4 - 0.4, 1, (k % 2) * 0.4); m.rotation.z = (k - 1) * 0.4; g.add(m); } label = 'Chip Void Glass'; needs = 'knife'; act = () => { G.audio.knife(); if (giveItem('voidglass')) harvest(e, 900); }; break; }
    case 'lumen': { for (let k = 0; k < 4; k++) { const m = new THREE.Mesh(geo.crystal, mat(0x7ab8ff, 0x3a7aff, 1.5)); m.scale.set(0.35, 1.1, 0.35); m.position.set(Math.cos(k * 1.6) * 0.35, 0, Math.sin(k * 1.6) * 0.35); m.rotation.set(Math.cos(k) * 0.5, 0, Math.sin(k) * 0.5); g.add(m); } label = 'Harvest Lumen Crystal'; needs = 'knife'; scan = 'fl_lumen'; act = () => { G.audio.knife(); if (giveItem('lumen')) harvest(e, 900); }; break; }
    default: act = () => {};
  }
  mesh = g;
  const e: Ent = reg({ id, kind, pos: p.clone().add(new THREE.Vector3(0, 0.5, 0)), r: pr, mesh, label: () => label, act: () => { if (needs && !G.inv.count(needs)) { G.toast(`Needs a ${ITEMS[needs].name}`, 'warn'); return; } act(); }, scan, alive: true, needs });
}
export function harvest(e: Ent, regrowSec: number) { e.alive = false; e.regrow = G.time + regrowSec; if (e.mesh) e.mesh.visible = false; }

function addFragment(id: string, fid: string, p: THREE.Vector3) {
  const f = FRAGMENTS.find(x => x.id === fid)!; const g = new THREE.Group(); g.position.copy(p);
  const a = new THREE.Mesh(geo.box, mat(0x707a88)); a.scale.set(1.6, 0.5, 1); a.rotation.set(0.3, (p.x * 7) % 3, 0.2); a.position.y = 0.3;
  const b = new THREE.Mesh(geo.box, mat(f.color, f.color, 0.5)); b.scale.set(1.62, 0.12, 0.4); b.position.copy(a.position); b.rotation.copy(a.rotation); b.position.y += 0.2;
  const c = new THREE.Mesh(geo.box, mat(0x505a68)); c.scale.set(0.5, 0.9, 0.5); c.position.set(0.7, 0.4, -0.3); c.rotation.z = 0.5; g.add(a, b, c);
  reg({ id, kind: 'fragment', pos: p.clone().add(new THREE.Vector3(0, 0.5, 0)), r: 1.4, mesh: g, label: () => `${f.name} — scan with the Hand Scanner`, frag: fid, alive: true });
}

// ---------- story sites ----------
export const markers: { id: string; name: string; pos: THREE.Vector3; color: string; visible: () => boolean }[] = [];
export const interiors: Interior[] = [];
function terminal(id: string, p: THREE.Vector3, log: string, after?: () => void, color = 0x40d0ff) {
  const g = new THREE.Group(); g.position.copy(p);
  const base = new THREE.Mesh(geo.box, mat(0x404850)); base.scale.set(0.8, 1.2, 0.5); base.position.y = 0.6;
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.4), new THREE.MeshBasicMaterial({ color })); scr.position.set(0, 1.1, 0.26); g.add(base, scr);
  reg({ id, kind: 'terminal', pos: p.clone().add(new THREE.Vector3(0, 1, 0)), r: 1.2, mesh: g, label: () => (G.flags['read_' + log] ? 'Re-read data terminal' : 'Download data terminal'), alive: true, site: true,
    act: () => { G.story.unlockLog(log); G.flags['read_' + log] = true; after?.(); G.ui.openLog('log_' + log); } });
}
function crate(id: string, p: THREE.Vector3, items: [string, number][]) {
  const g = new THREE.Group(); g.position.copy(p); const m = new THREE.Mesh(geo.box, mat(0x8a6a30)); m.scale.set(1.2, 0.8, 0.8); m.position.y = 0.4; const s = new THREE.Mesh(geo.box, mat(0xffc040, 0xffa000, 0.4)); s.scale.set(1.22, 0.1, 0.82); s.position.y = 0.6; g.add(m, s);
  const e = reg({ id, kind: 'crate', pos: p.clone().add(new THREE.Vector3(0, 0.5, 0)), r: 1.1, mesh: g, label: () => 'Open supply crate', alive: true, site: true,
    act: () => { for (const [it, n] of items) giveItem(it, n); e.alive = false; g.visible = false; G.flags['crate_' + id] = true; } });
}
function wreckBox(p: THREE.Vector3, sx: number, sy: number, sz: number, ry: number, col = 0x6a7480) {
  const m = new THREE.Mesh(geo.box, mat(col)); m.scale.set(sx, sy, sz); m.position.copy(p); m.rotation.y = ry; G.scene.add(m);
  const c = Math.abs(Math.cos(ry)), s = Math.abs(Math.sin(ry));
  addSolid({ kind: 'box', x: p.x, y: p.y, z: p.z, r: 0, hx: (sx * c + sz * s) / 2, hy: sy / 2, hz: (sx * s + sz * c) / 2 });
  return m;
}
export let pod: THREE.Group;
export const POD_HOME = new THREE.Vector3(14, 0, 10);
function buildPod() {
  pod = new THREE.Group(); pod.position.copy(POD_HOME);
  const hull = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.6, 4.2, 20, 1, true), oceanMat({ color: 0xe8e4d8, roughness: 0.6, side: THREE.DoubleSide })); hull.position.y = -0.6;
  const top = new THREE.Mesh(new THREE.SphereGeometry(2.4, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2), oceanMat({ color: 0xe8e4d8, roughness: 0.6, side: THREE.DoubleSide })); top.position.y = 1.5;
  const floor = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 0.2, 20), mat(0x505860)); floor.position.y = -2.7;
  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(2.62, 2.62, 0.4, 20, 1, true), mat(0xff7a20, 0xff5000, 0.5)); stripe.position.y = 0.6;
  const fab = new THREE.Mesh(geo.box, mat(0x30404a, 0x10a0ff, 0.3)); fab.scale.set(1.2, 1.4, 0.4); fab.position.set(0, -1.6, -2.1);
  const med = new THREE.Mesh(geo.box, mat(0xe0e0e0, 0xff2040, 0.3)); med.scale.set(0.8, 0.8, 0.3); med.position.set(-1.8, -1.2, -1.2); med.rotation.y = 0.9;
  const radio = new THREE.Mesh(geo.box, mat(0x303840, 0x40ff80, 0.3)); radio.scale.set(0.7, 0.5, 0.3); radio.position.set(1.8, -1.2, -1.2); radio.rotation.y = -0.9;
  const lamp = new THREE.PointLight(0xffe0b0, 12, 9, 1.5); lamp.position.y = 1;
  pod.add(hull, top, floor, stripe, fab, med, radio, lamp); G.scene.add(pod);
  const interior: Interior = { id: 'pod', name: 'Escape Pod 7', anchor: pod, boxes: [new THREE.Box3(new THREE.Vector3(-1.75, -2.6, -1.75), new THREE.Vector3(1.75, 1.4, 1.75))], air: () => true,
    exitTo: () => new THREE.Vector3(pod.position.x + 3.6, -1.2, pod.position.z) };
  interiors.push(interior);
  const P = (x: number, y: number, z: number) => () => new THREE.Vector3(x, y, z).applyMatrix4(pod.matrixWorld);
  const mk = (id: string, lp: () => THREE.Vector3, label: () => string, act: () => void, r = 0.8, scan?: string) => { const e: Ent = { id, kind: 'pod', pos: lp(), r, mesh: null, label, act, alive: true, moving: lp, scan }; reg(e); moving.push(e); };
  mk('pod_hatch_out', P(2.7, -1.0, 0), () => 'Enter Escape Pod 7', () => G.player.enterInterior(interior, new THREE.Vector3(1.2, -2.6, 0)), 1.6, 'eq_pod');
  mk('pod_top', P(0, 3.6, 0), () => 'Enter Escape Pod 7', () => G.player.enterInterior(interior, new THREE.Vector3(0, -2.6, 0.8)), 1.5);
  mk('pod_fab', P(0, -1.6, -1.9), () => 'Use Fabricator', () => G.ui.openCraft('fab'), 0.8);
  mk('pod_med', P(-1.6, -1.2, -1.0), () => (G.flags.medReady !== false && G.time >= (G.flags.medAt || 0) ? 'Take Med Pack' : `Medical cabinet restocking (${Math.ceil(((G.flags.medAt || 0) - G.time) / 60)} min)`), () => { if (G.time >= (G.flags.medAt || 0)) { if (giveItem('medkit')) G.flags.medAt = G.time + 600; } }, 0.6);
  mk('pod_radio', P(1.6, -1.2, -1.0), () => 'Radio log', () => G.ui.openPDA('logs'), 0.6);
  mk('pod_hatch_in', P(1.6, -1.6, 0.4), () => 'Exit pod', () => G.player.exitInterior(), 0.7);
  markers.push({ id: 'pod', name: 'Pod 7', pos: pod.position, color: '#ffa040', visible: () => true });
}
export function updatePod(t: number) {
  if (!pod) return;
  // drift and bob on the swell
  pod.position.y = Math.sin(t * 0.7) * 0.25 + 0.4; pod.rotation.z = Math.sin(t * 0.5) * 0.04; pod.rotation.x = Math.cos(t * 0.6) * 0.03; pod.updateMatrixWorld();
}
const SITE = { camp: new THREE.Vector3(445, 0, 30), lantern: new THREE.Vector3(350, 0, 395), array: new THREE.Vector3(-232, 0, 560), cave: new THREE.Vector3(30, -188, -555) };
export const SITES = SITE;
function onFloor(v: THREE.Vector3, dy = 0) { return new THREE.Vector3(v.x, floorAt(v.x, v.z) + dy, v.z); }
function buildCamp() {
  const c = SITE.camp; c.y = floorAt(c.x, c.z);
  const hab = new THREE.CylinderGeometry(2.5, 2.5, 9, 14, 1, true); hab.rotateZ(Math.PI / 2);
  for (let i = 0; i < 3; i++) { const p = onFloor(new THREE.Vector3(c.x + i * 9 - 9, 0, c.z + (i % 2) * 6), 2.2); const m = new THREE.Mesh(hab, oceanMat({ color: 0x9aa4b0, roughness: 0.8, side: THREE.DoubleSide })); m.position.copy(p); m.rotation.set(0.1 * i, i * 0.7, 0.15 * (i - 1)); G.scene.add(m); addSolid({ kind: 'sphere', x: p.x, y: p.y, z: p.z, r: 2.4, hx: 0, hy: 0, hz: 0 }); }
  wreckBox(onFloor(new THREE.Vector3(c.x + 4, 0, c.z - 7), 1.5), 6, 3, 4, 0.3, 0x8a5a40);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, 14), mat(0x606870)); mast.position.copy(onFloor(c, 7)); G.scene.add(mast);
  const bl = new THREE.Mesh(new THREE.SphereGeometry(0.5), new THREE.MeshBasicMaterial({ color: 0xff3030 })); bl.position.copy(onFloor(c, 14)); G.scene.add(bl); G.flags._campBeacon = bl;
  terminal('t_camp1', onFloor(new THREE.Vector3(c.x - 3, 0, c.z + 3)), 'camp1');
  terminal('t_camp2', onFloor(new THREE.Vector3(c.x + 9, 0, c.z - 3)), 'camp2', () => { G.flags.showLantern = true; G.toast('New site marked: Lantern Facility', 'story'); });
  crate('c_camp1', onFloor(new THREE.Vector3(c.x + 2, 0, c.z + 8)), [['battery', 2], ['tank', 1], ['medkit', 2]]);
  crate('c_camp2', onFloor(new THREE.Vector3(c.x - 8, 0, c.z - 5)), [['ingot', 3], ['wiring', 2], ['lube', 1]]);
  markers.push({ id: 'camp', name: 'Redline Camp', pos: c, color: '#ff5050', visible: () => !!G.flags.showCamp });
}
function buildLantern() {
  const c = SITE.lantern; c.y = floorAt(c.x, c.z);
  const deck = c.y + 9;
  for (const [dx, dz] of [[-8, -6], [8, -6], [-8, 6], [8, 6]]) { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.8, 10), mat(0x505860)); leg.position.set(c.x + dx, c.y + 5, c.z + dz); G.scene.add(leg); }
  wreckBox(new THREE.Vector3(c.x, deck, c.z), 20, 1, 16, 0, 0x3a4048);
  wreckBox(new THREE.Vector3(c.x - 4, deck + 3, c.z), 10, 5, 12, 0, 0x6a7078);
  const win = new THREE.Mesh(new THREE.PlaneGeometry(8, 2), new THREE.MeshBasicMaterial({ color: 0xffd080 })); win.position.set(c.x - 4, deck + 3.5, c.z + 6.05); G.scene.add(win);
  const lights: THREE.PointLight[] = []; for (const dx of [-8, 8]) { const l = new THREE.PointLight(0xffc070, 30, 30, 1.5); l.position.set(c.x + dx, deck + 6, c.z + 8); G.scene.add(l); lights.push(l); }
  G.flags._lanternLights = lights;
  terminal('t_lantern1', new THREE.Vector3(c.x + 5, deck + 0.5, c.z + 4), 'lantern1', undefined, 0xffc070);
  terminal('t_lantern2', new THREE.Vector3(c.x + 7, deck + 0.5, c.z - 5), 'lantern2', () => {
    if (!G.flags.gotFork) { giveItem('arraykey'); G.flags.gotFork = true; }
    G.inv.unlocked.add('rescore'); G.flags.showArray = true; G.toast('Blueprint unlocked: Resonance Core', 'story'); G.toast('New site marked: The Lumen Array', 'story');
  }, 0xffc070);
  crate('c_lantern', new THREE.Vector3(c.x + 1, deck + 0.5, c.z - 6), [['powercell', 1], ['advwiring', 2], ['alloy', 1]]);
  markers.push({ id: 'lantern', name: 'Lantern Facility', pos: new THREE.Vector3(c.x, deck, c.z), color: '#ffc070', visible: () => !!G.flags.showLantern });
}
export let relayGlow: THREE.Mesh;
function buildArray() {
  const c = SITE.array; c.y = floorAt(c.x, c.z);
  const ringMat = oceanMat({ color: 0x2a3040, roughness: 0.9, emissive: 0x101830, emissiveIntensity: 0.5 }, { caustics: false });
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2, x = c.x + Math.cos(a) * 26, z = c.z + Math.sin(a) * 26, y = floorAt(x, z);
    const p = new THREE.Mesh(new THREE.BoxGeometry(3, 26, 3), ringMat); p.position.set(x, y + 12, z); p.rotation.y = -a; G.scene.add(p);
    const vein = new THREE.Mesh(new THREE.BoxGeometry(0.4, 22, 3.05), new THREE.MeshBasicMaterial({ color: 0x6ab0ff })); vein.position.copy(p.position); vein.rotation.y = -a; G.scene.add(vein);
    addSolid({ kind: 'box', x, y: y + 12, z, r: 0, hx: 2, hy: 13, hz: 2 });
  }
  const ped = new THREE.Mesh(new THREE.CylinderGeometry(3, 4.5, 5, 10), ringMat); ped.position.set(c.x, c.y + 2.5, c.z); G.scene.add(ped);
  addSolid({ kind: 'box', x: c.x, y: c.y + 2.5, z: c.z, r: 0, hx: 3.2, hy: 2.5, hz: 3.2 });
  relayGlow = new THREE.Mesh(new THREE.IcosahedronGeometry(1.2, 1), new THREE.MeshBasicMaterial({ color: 0x8ab8ff })); relayGlow.position.set(c.x, c.y + 6.5, c.z); G.scene.add(relayGlow);
  const l = new THREE.PointLight(0x6a9aff, 120, 80, 1.3); l.position.set(c.x, c.y + 10, c.z); G.scene.add(l);
  reg({ id: 'relay', kind: 'relay', pos: new THREE.Vector3(c.x, c.y + 6, c.z), r: 3, mesh: null, alive: true, site: true, scan: 'site_array',
    label: () => G.flags.ended ? 'The relay hums quietly' : !G.inv.count('arraykey') ? 'A recess shaped for a key…' : !G.inv.count('rescore') ? 'Relay accepts the fork. Needs a Resonance Core.' : 'Seat the Resonance Core',
    act: () => { G.story.unlockLog('array'); if (G.flags.ended) return; if (G.inv.count('arraykey') && G.inv.count('rescore')) { G.inv.remove('rescore', 1); G.story.ending(); } else if (!G.inv.count('arraykey')) G.toast('You need the Array Tuning Fork from the Lantern Facility', 'warn'); else G.toast('You need a Resonance Core', 'warn'); } });
  markers.push({ id: 'array', name: 'Lumen Array', pos: new THREE.Vector3(c.x, c.y + 6, c.z), color: '#8ab8ff', visible: () => !!G.flags.showArray });
}
function buildCaveCache() {
  terminal('t_cave', SITE.cave.clone().setY(SITE.cave.y - 2), 'radio1', () => { G.toast('The carrier tone is loudest here, under the shelf', 'story'); }, 0x7ab8ff);
  crate('c_cave', new THREE.Vector3(-20, -205, -618), [['lumen', 2], ['alloy', 1], ['chip', 1]]);
  entranceTops.forEach((e, i) => markers.push({ id: 'cave' + i, name: 'Cave entrance', pos: new THREE.Vector3(e.x, e.y, e.z), color: '#7ab8ff', visible: () => !!G.flags['seen_cave' + i] }));
}

// ---------- picking & upkeep ----------
const ray = new THREE.Ray(), tv = new THREE.Vector3();
export function pick(o: THREE.Vector3, d: THREE.Vector3, reach: number, filter?: (e: Ent) => boolean): Ent | null {
  ray.set(o, d); let best: Ent | null = null, bt = reach;
  const consider = (e: Ent) => {
    if (!e.alive || (filter && !filter(e))) return; if (e.moving) e.pos.copy(e.moving());
    const t = tv.subVectors(e.pos, o).dot(d); if (t < -e.r || t > bt + e.r) return;
    if (ray.distanceSqToPoint(e.pos) < e.r * e.r) { const tt = Math.max(0, t); if (tt < bt) { bt = tt; best = e; } }
  };
  const ci = Math.floor(o.x / 32), cj = Math.floor(o.z / 32), span = Math.ceil(reach / 32);
  for (let i = ci - span; i <= ci + span; i++) for (let j = cj - span; j <= cj + span; j++) for (const e of grid.get(i + ',' + j) || []) consider(e);
  for (const e of moving) consider(e);
  return best;
}
export function addMoving(e: Ent) { reg(e); moving.push(e); return e; }
export function removeEnt(e: Ent) { e.alive = false; if (e.mesh) G.scene.remove(e.mesh); const mi = moving.indexOf(e); if (mi >= 0) moving.splice(mi, 1); const k = gk(e.pos.x, e.pos.z); const a = grid.get(k); if (a) { const i = a.indexOf(e); if (i >= 0) a.splice(i, 1); } const ii = ents.indexOf(e); if (ii >= 0) ents.splice(ii, 1); byId.delete(e.id); }
let cullT = 0;
export function updateEntities(dt: number) {
  updatePod(G.time);
  if (relayGlow) { relayGlow.rotation.y += dt * 0.5; const s = 1 + Math.sin(G.time * 2) * 0.1; relayGlow.scale.setScalar(G.flags.ended ? 2 : s); }
  if (G.flags._campBeacon) (G.flags._campBeacon as THREE.Mesh).visible = Math.sin(G.time * 4) > 0;
  cullT -= dt; if (cullT > 0) return; cullT = 0.4;
  const cp = G.camera.position;
  for (const e of ents) {
    if (!e.alive && e.regrow && G.time > e.regrow && !e.frag) { e.alive = true; e.regrow = undefined; if (e.mesh) e.mesh.visible = true; }
    if (e.mesh && e.alive && !e.site) e.mesh.visible = Math.abs(e.pos.x - cp.x) < 140 && Math.abs(e.pos.z - cp.z) < 140 && Math.abs(e.pos.y - cp.y) < 140;
  }
  entranceTops.forEach((e, i) => { if (!G.flags['seen_cave' + i] && Math.hypot(e.x - cp.x, e.z - cp.z) < 60) { G.flags['seen_cave' + i] = true; G.toast('Discovered: a cave entrance', 'story'); } });
}
export function saveEntities() { const h: Record<string, number> = {}; for (const e of ents) if (!e.alive && !e.moving) h[e.id] = e.regrow ? e.regrow - G.time : -1; return h; }
export function loadEntities(h: Record<string, number>) {
  for (const [id, left] of Object.entries(h || {})) { const e = byId.get(id); if (!e) continue; e.alive = false; if (e.mesh) e.mesh.visible = false; if (left >= 0) e.regrow = G.time + left; else e.regrow = undefined; }
}
export function scanDB(id: string) { return DATABANK[id]; }
export const clampW = clamp;
