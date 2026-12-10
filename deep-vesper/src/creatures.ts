// Fauna: procedural bodies, a behaviour state machine per agent, boids schooling, pooling, spawn/despawn and AI LOD.
import * as THREE from 'three';
import { G } from './ctx';
import { SPECIES, Species, SPECIES_BY, ITEMS } from './data';
import { floorAt, biomeAt, collide, raycast, WORLD_R, caveQuery } from './world';
import { clamp, rng } from './util';
import { oceanMat, vents, emitBubbles } from './scene';
import { SITES } from './entities';

type State = 'wander' | 'school' | 'lurk' | 'patrol' | 'hunt' | 'strike' | 'retreat' | 'flee' | 'feed' | 'guard' | 'return';
export interface Agent {
  sp: Species; mesh: THREE.Group; pos: THREE.Vector3; vel: THREE.Vector3; hp: number; state: State; home: THREE.Vector3; goal: THREE.Vector3;
  timer: number; think: number; school: School | null; active: boolean; fixed: boolean; phase: number; cool: number; seen: number; aggro: number; prey: Agent | null;
  parts: { tail?: THREE.Object3D; segs?: THREE.Object3D[]; trail?: THREE.Vector3[]; wings?: THREE.Object3D[]; legs?: THREE.Object3D[]; bell?: THREE.Object3D; jaw?: THREE.Object3D }; scared: number; id: number; callT: number; r: number;
}
interface School { members: Agent[]; center: THREE.Vector3; heading: THREE.Vector3 }
export const agents: Agent[] = [];
const pool = new Map<string, Agent[]>();
let nextId = 1;

// ---------- procedural bodies (original designs) ----------
function makeBody(sp: Species): { g: THREE.Group; parts: Agent['parts'] } {
  const g = new THREE.Group(); const parts: Agent['parts'] = {};
  const body = oceanMat({ color: sp.color, roughness: 0.5, metalness: 0.2 }, { caustics: true });
  const acc = new THREE.MeshStandardMaterial({ color: sp.accent, emissive: sp.glow || 0, emissiveIntensity: sp.glow ? 1.4 : 0, roughness: 0.4 });
  const L = sp.len;
  if (sp.shape === 'fish') {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 8), body); b.scale.set(0.32 * L, 0.38 * L, L); g.add(b);
    const tailPivot = new THREE.Group(); tailPivot.position.z = 0.45 * L; g.add(tailPivot);
    const tg = new THREE.ConeGeometry(0.22 * L, 0.4 * L, 3); tg.rotateX(-Math.PI / 2); tg.scale(0.25, 1.6, 1); const t = new THREE.Mesh(tg, acc); t.position.z = 0.2 * L; tailPivot.add(t); parts.tail = tailPivot;
    const fin = new THREE.Mesh(new THREE.ConeGeometry(0.12 * L, 0.3 * L, 3), acc); fin.position.set(0, 0.22 * L, 0.05 * L); fin.scale.z = 2; g.add(fin);
    for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.04 * L + 0.02, 6, 4), new THREE.MeshBasicMaterial({ color: sp.glow || 0x111111 })); e.position.set(s * 0.13 * L, 0.06 * L, -0.36 * L); g.add(e); }
    if (sp.temper === 'hunter' || sp.temper === 'ambush') { const jaw = new THREE.Mesh(new THREE.ConeGeometry(0.1 * L, 0.3 * L, 4), acc); jaw.rotation.x = -Math.PI / 2; jaw.position.set(0, -0.08 * L, -0.5 * L); g.add(jaw); parts.jaw = jaw; }
    if (sp.id === 'frondlurker') for (let i = 0; i < 6; i++) { const f = new THREE.Mesh(new THREE.PlaneGeometry(0.15 * L, 0.5 * L), new THREE.MeshStandardMaterial({ color: 0xb0a040, side: THREE.DoubleSide })); f.position.set(0, 0.25 * L, -0.3 * L + i * 0.12 * L); f.rotation.x = 0.6; g.add(f); }
    if (sp.id === 'spinebar') for (let i = 0; i < 5; i++) { const s = new THREE.Mesh(new THREE.ConeGeometry(0.03 * L, 0.35 * L, 4), acc); s.position.set(0, 0.3 * L, -0.25 * L + i * 0.12 * L); s.rotation.x = -0.5; g.add(s); }
  } else if (sp.shape === 'jelly') {
    const bell = new THREE.Mesh(new THREE.SphereGeometry(0.5 * L, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: sp.color, emissive: sp.glow || 0, emissiveIntensity: 0.6, transparent: true, opacity: 0.6, side: THREE.DoubleSide })); g.add(bell); parts.bell = bell;
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; const t = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.02, L * 1.6, 3), acc); t.position.set(Math.cos(a) * 0.3 * L, -0.8 * L, Math.sin(a) * 0.3 * L); g.add(t); }
  } else if (sp.shape === 'eel') {
    parts.segs = []; parts.trail = [];
    const n = 16; for (let i = 0; i < n; i++) {
      const r = (0.07 * L) * (i < 2 ? 0.9 + i * 0.1 : 1.0 - (i / n) * 0.75);
      const s = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 7), body); s.scale.z = 1.6; g.add(s); parts.segs.push(s);
      if (i % 3 === 1) { const st = new THREE.Mesh(new THREE.BoxGeometry(r * 0.3, r * 0.3, r * 1.6), acc); st.position.y = r * 0.8; s.add(st); }
    }
    const head = parts.segs[0]; const jaw = new THREE.Mesh(new THREE.ConeGeometry(0.06 * L, 0.12 * L, 5), acc); jaw.rotation.x = -Math.PI / 2; jaw.position.set(0, -0.02 * L, -0.12 * L); head.add(jaw); parts.jaw = jaw;
    for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.012 * L, 6, 4), new THREE.MeshBasicMaterial({ color: sp.glow || 0xffffff })); e.position.set(s * 0.05 * L, 0.03 * L, -0.06 * L); head.add(e); }
  } else if (sp.shape === 'ray') {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 6), body); b.scale.set(0.35 * L, 0.08 * L, 0.5 * L); g.add(b);
    parts.wings = [];
    for (const s of [-1, 1]) { const piv = new THREE.Group(); piv.position.x = s * 0.12 * L; const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.25 * L, s * 0.5 * L, 0, 0.05 * L, 0, 0, 0.25 * L], 3)); wg.computeVertexNormals(); const w = new THREE.Mesh(wg, new THREE.MeshStandardMaterial({ color: sp.color, side: THREE.DoubleSide })); piv.add(w); const under = new THREE.Mesh(wg, new THREE.MeshBasicMaterial({ color: sp.glow || sp.accent, side: THREE.BackSide, transparent: true, opacity: 0.7 })); under.position.y = -0.02; piv.add(under); g.add(piv); parts.wings.push(piv); }
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.005 * L, 0.02 * L, 0.6 * L, 4), acc); tail.rotation.x = Math.PI / 2; tail.position.z = 0.5 * L; g.add(tail);
  } else if (sp.shape === 'crab') {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 6), body); b.scale.set(0.8 * L, 0.35 * L, 0.6 * L); g.add(b);
    for (let i = 0; i < 4; i++) { const c = new THREE.Mesh(new THREE.OctahedronGeometry(0.12 * L), acc); c.position.set((i - 1.5) * 0.15 * L, 0.18 * L, 0); c.scale.y = 2; g.add(c); }
    parts.legs = []; for (let i = 0; i < 6; i++) { const s = i < 3 ? -1 : 1; const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.02 * L, 0.03 * L, 0.5 * L, 4), body); leg.position.set(s * 0.4 * L, -0.08 * L, ((i % 3) - 1) * 0.2 * L); leg.rotation.z = s * 1.0; g.add(leg); parts.legs.push(leg); }
  } else if (sp.shape === 'whale') {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.5, 18, 12), body); b.scale.set(0.24 * L, 0.22 * L, L); g.add(b);
    for (let i = 0; i < 7; i++) { const pl = new THREE.Mesh(new THREE.BoxGeometry(0.16 * L, 0.03 * L, 0.09 * L), acc); pl.position.set(0, 0.1 * L + Math.sin(i / 6 * Math.PI) * 0.015 * L, -0.3 * L + i * 0.09 * L); pl.rotation.x = -0.15; g.add(pl); }
    const tp = new THREE.Group(); tp.position.z = 0.48 * L; g.add(tp); const fl = new THREE.Mesh(new THREE.BoxGeometry(0.35 * L, 0.01 * L, 0.1 * L), body); fl.position.z = 0.05 * L; tp.add(fl); parts.tail = tp;
    for (const s of [-1, 1]) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.18 * L, 0.01 * L, 0.06 * L), body); f.position.set(s * 0.15 * L, -0.06 * L, -0.15 * L); f.rotation.z = s * 0.3; g.add(f); }
  }
  g.traverse(o => { o.frustumCulled = true; });
  return { g, parts };
}

function obtain(sp: Species): Agent {
  const p = pool.get(sp.id); const a = p?.pop();
  if (a) { a.active = true; a.mesh.visible = true; G.scene.add(a.mesh); return a; }
  const { g, parts } = makeBody(sp); G.scene.add(g);
  return { sp, mesh: g, pos: new THREE.Vector3(), vel: new THREE.Vector3(), hp: sp.hp, state: 'wander', home: new THREE.Vector3(), goal: new THREE.Vector3(), timer: 0, think: 0, school: null, active: true, fixed: false, phase: Math.random() * 10, cool: 0, seen: 0, aggro: 0, prey: null, parts, scared: 0, id: nextId++, callT: 5 + Math.random() * 20, r: Math.min(sp.len * 0.3, 4) };
}
function release(a: Agent) {
  a.active = false; G.scene.remove(a.mesh); const i = agents.indexOf(a); if (i >= 0) agents.splice(i, 1);
  if (a.school) { const k = a.school.members.indexOf(a); if (k >= 0) a.school.members.splice(k, 1); a.school = null; }
  let p = pool.get(a.sp.id); if (!p) pool.set(a.sp.id, (p = [])); if (p.length < 40) p.push(a);
}
export function spawn(spId: string, at: THREE.Vector3, opts: { fixed?: boolean; school?: School } = {}) {
  const sp = SPECIES_BY(spId); const a = obtain(sp);
  a.pos.copy(at); a.vel.set(Math.random() - 0.5, 0, Math.random() - 0.5).multiplyScalar(sp.speed * 0.3); a.hp = sp.hp; a.home.copy(at); a.goal.copy(at);
  a.state = sp.temper === 'ambush' ? 'lurk' : sp.temper === 'territorial' ? 'guard' : sp.temper === 'hunter' ? 'patrol' : sp.school ? 'school' : 'wander';
  a.fixed = !!opts.fixed; a.school = opts.school || null; if (a.school) a.school.members.push(a); a.scared = 0; a.aggro = 0; a.prey = null; a.cool = 0; a.timer = 0;
  if (a.parts.trail) { a.parts.trail.length = 0; for (let i = 0; i < 40; i++) a.parts.trail.push(at.clone().add(new THREE.Vector3(0, 0, i * 0.4))); }
  a.mesh.position.copy(at); agents.push(a); return a;
}

// ---------- spawning tables ----------
const TABLE: Record<string, [string, number][]> = {
  sunlit: [['glimmerfin', 4], ['chimejelly', 3], ['spinebar', 1]],
  kelp: [['glimmerfin', 2], ['reedkit', 3], ['frondlurker', 3]],
  reefs: [['glimmerfin', 3], ['spinebar', 2], ['razorwake', 1], ['chimejelly', 2]],
  crimson: [['razorwake', 2], ['reedkit', 1], ['chimejelly', 3]],
  thermal: [['cinderray', 2], ['cragscuttle', 2], ['lanternpip', 2]],
  caverns: [['cragscuttle', 3], ['lanternpip', 3]],
  trench: [['lanternpip', 3]],
  rim: [],
};
let spawnT = 0;
const R = rng(4242);
function waterPointNear(center: THREE.Vector3, rmin: number, rmax: number, biome: string) {
  for (let k = 0; k < 12; k++) {
    const a = R() * Math.PI * 2, d = rmin + R() * (rmax - rmin);
    const x = center.x + Math.cos(a) * d, z = center.z + Math.sin(a) * d;
    if (Math.hypot(x, z) > WORLD_R + 100) continue;
    if (biome === 'caverns') { const y = center.y + (R() - 0.5) * 10; const cq = caveQuery(x, y, z); if (cq.margin > 2) return new THREE.Vector3(x, y, z); continue; }
    const f = floorAt(x, z); if (biomeAt(x, f + 3, z).id !== biome) continue;
    const y = clamp(Math.min(center.y + (R() - 0.5) * 30, -3), f + 3, -3); return new THREE.Vector3(x, y, z);
  }
  return null;
}
function manageSpawns() {
  const pp = G.player.pos as THREE.Vector3; const b = biomeAt(pp.x, pp.y, pp.z).id;
  for (const a of [...agents]) if (!a.fixed && a.pos.distanceTo(pp) > 300) release(a);
  const near = (id: string) => agents.filter(a => a.sp.id === id && a.pos.distanceTo(pp) < 240 && (!a.school || a.school.members[0] === a)).length;
  for (const [id, n] of TABLE[b] || []) {
    if (near(id) >= n) continue; const sp = SPECIES_BY(id);
    let at = id === 'cinderray' ? ventNear(pp) : id === 'cragscuttle' && b === 'caverns' ? waterPointNear(pp, 30, 70, 'caverns') : waterPointNear(pp, 70, 150, b);
    if (!at) continue;
    if (sp.school) { const s: School = { members: [], center: at.clone(), heading: new THREE.Vector3(1, 0, 0) }; for (let i = 0; i < sp.school; i++) spawn(id, at.clone().add(new THREE.Vector3(R() * 4 - 2, R() * 2 - 1, R() * 4 - 2)), { school: s }); }
    else spawn(id, at);
    break; // at most one group per tick: smooth population growth
  }
  // apex visitors
  const rimDist = Math.hypot(pp.x, pp.z);
  const maw = agents.find(a => a.sp.id === 'hollowmaw');
  if (!maw && (rimDist > 800 || (b === 'trench' && pp.y < -380)) && R() < 0.5) { const at = waterPointNear(pp, 120, 180, b) || pp.clone().add(new THREE.Vector3(150, -20, 0)); at.y = Math.min(at.y, -40); spawn('hollowmaw', at); G.audio.call('hollowmaw', at); }
  if (maw && rimDist < 700 && b !== 'trench' && maw.pos.distanceTo(pp) > 200) release(maw);
}
function ventNear(p: THREE.Vector3) { const vs = vents.filter(v => Math.hypot(v.x - p.x, v.z - p.z) < 160); if (!vs.length) return null; const v = vs[Math.floor(R() * vs.length)]; return new THREE.Vector3(v.x + 6, v.y + 6, v.z); }
export function spawnFixed() {
  // three grazing giants on long loops, and the guardian of the Array
  [[60, -60, 80], [380, -50, -60], [120, -80, -300]].forEach(([x, y, z]) => { const a = spawn('vaultback', new THREE.Vector3(x, y, z), { fixed: true }); a.home.set(x, y, z); });
  const s = SITES.array; spawn('gloomwhisper', new THREE.Vector3(s.x + 20, floorAt(s.x, s.z) + 15, s.z), { fixed: true });
}

// ---------- behaviour ----------
const tv = new THREE.Vector3(), tv2 = new THREE.Vector3(), desired = new THREE.Vector3();
function playerTarget() {
  const P = G.player; if (P.dead || P.interior) return null;
  if (P.vehicle) return { pos: P.vehicle.pos as THREE.Vector3, veh: P.vehicle };
  return { pos: P.pos as THREE.Vector3, veh: null };
}
function canSee(a: Agent, p: THREE.Vector3, range: number) {
  const d = a.pos.distanceTo(p); if (d > range) return false;
  const dir = tv.subVectors(p, a.pos).normalize(); const hit = raycast(a.pos, dir, d, 1.5); return hit < 0 || hit > d - 2;
}
function think(a: Agent, dt: number) {
  const sp = a.sp, tgt = playerTarget(); const dP = tgt ? a.pos.distanceTo(tgt.pos) : 1e9;
  const sight = (sp.sight || 0) * (G.flags.flashOn && dP < 30 ? 1.3 : 1);
  a.timer -= dt; a.cool -= dt; a.scared -= dt;
  if (a.scared > 0 && sp.temper !== 'passive') { a.state = 'flee'; }
  switch (a.state) {
    case 'school': case 'wander': {
      if (sp.temper === 'skittish' && tgt && dP < (tgt.veh ? 14 : 6)) { a.state = 'flee'; a.timer = 2.5; break; }
      if (sp.temper === 'defensive' && tgt && dP < (sp.territory || 8)) { a.aggro += dt * 2; if (a.aggro > 3) { a.state = 'hunt'; a.timer = 8; } } else a.aggro = Math.max(0, a.aggro - dt);
      if (a.timer <= 0) { a.timer = 4 + Math.random() * 6; const g = waterPointNear(a.home, 5, sp.size === 'large' ? 160 : 40, biomeAt(a.home.x, a.home.y, a.home.z).id); if (g) a.goal.copy(g); if (sp.id === 'vaultback' || sp.id === 'reedkit' || sp.id === 'spinebar') if (Math.random() < 0.35) { a.state = 'feed'; a.timer = 6; } }
      break;
    }
    case 'feed': { a.goal.set(a.pos.x, floorAt(a.pos.x, a.pos.z) + a.r + 1.5, a.pos.z); if (a.timer <= 0) { a.state = sp.school ? 'school' : 'wander'; a.timer = 0; } if (sp.temper === 'skittish' && tgt && dP < 6) { a.state = 'flee'; a.timer = 2; } break; }
    case 'lurk': {
      a.goal.copy(a.home);
      if (tgt && canSee(a, tgt.pos, sight) && tgt.pos.distanceTo(a.home) < (sp.territory || 30)) { a.state = 'strike'; a.timer = 3; G.audio.call(sp.id, a.pos); }
      break;
    }
    case 'patrol': {
      if (a.timer <= 0) { a.timer = 6; const g = waterPointNear(a.home, 20, sp.territory || 60, biomeAt(a.home.x, a.home.y, a.home.z).id); if (g) a.goal.copy(g); }
      if (tgt && a.cool <= 0 && canSee(a, tgt.pos, sight)) { a.state = 'hunt'; a.timer = 12; a.seen = 0; G.audio.call(sp.id, a.pos); break; }
      // feeding: hunters take small fish when the player is not around
      if (!a.prey && Math.random() < 0.05) a.prey = agents.find(o => o.sp.size === 'small' && o.sp.temper !== 'passive' && o.pos.distanceTo(a.pos) < 30) || null;
      if (a.prey) { if (!a.prey.active) a.prey = null; else { a.state = 'feed'; a.timer = 8; } }
      break;
    }
    case 'guard': {
      if (a.timer <= 0) { a.timer = 5; a.goal.copy(a.home).add(tv.set(Math.random() - .5, (Math.random() - .5) * 0.4, Math.random() - .5).multiplyScalar(sp.territory || 10)); if (sp.shape === 'crab') a.goal.y = floorAt(a.goal.x, a.goal.z) + a.r; }
      if (tgt && tgt.pos.distanceTo(a.home) < (sp.territory || 10) && canSee(a, tgt.pos, sight)) { a.state = 'hunt'; a.timer = 10; G.audio.call(sp.id, a.pos); }
      break;
    }
    case 'hunt': {
      if (!tgt) { a.state = 'return'; break; }
      const vis = canSee(a, tgt.pos, sight * 1.6); a.seen = vis ? 0 : a.seen + dt;
      a.goal.copy(tgt.pos);
      // disengagement rules: lost sight, left territory, timer out, or hurt
      const leftTerritory = sp.territory && tgt.pos.distanceTo(a.home) > sp.territory * 1.8;
      if (a.seen > 5 || leftTerritory || a.timer <= 0 || a.hp < sp.hp * 0.3) { a.state = a.hp < sp.hp * 0.3 ? 'flee' : 'return'; a.timer = 6; a.cool = 10; break; }
      if (dP < a.r + 2.2 && a.cool <= 0) { // contact
        a.cool = sp.temper === 'hunter' ? 3 : 2.2; const dmg = sp.damage || 5;
        if (tgt.veh) tgt.veh.damage(dmg * 0.8, a.pos); else G.player.damage(dmg, sp.name);
        G.audio.bite(a.pos); a.state = 'retreat'; a.timer = sp.temper === 'defensive' ? 4 : 2.2; if (sp.temper === 'defensive') a.cool = 12;
      }
      break;
    }
    case 'strike': { if (!tgt) { a.state = 'return'; break; } a.goal.copy(tgt.pos); if (dP < a.r + 2) { a.cool = 4; tgt.veh ? tgt.veh.damage(sp.damage!, a.pos) : G.player.damage(sp.damage || 10, sp.name); G.audio.bite(a.pos); a.state = 'return'; a.timer = 6; } else if (a.timer <= 0 || a.pos.distanceTo(a.home) > (sp.territory || 30)) { a.state = 'return'; a.timer = 6; } break; }
    case 'retreat': { if (tgt) a.goal.copy(a.pos).add(tv.subVectors(a.pos, tgt.pos).normalize().multiplyScalar(30)); if (a.timer <= 0) { a.state = sp.temper === 'defensive' ? 'wander' : 'hunt'; a.timer = 8; } break; }
    case 'flee': { const from = tgt ? tgt.pos : a.pos; a.goal.copy(a.pos).add(tv.subVectors(a.pos, from).normalize().multiplyScalar(25)); a.goal.y = Math.min(a.goal.y, -2); if (a.timer <= 0 && a.scared <= 0) { a.state = sp.school ? 'school' : sp.temper === 'ambush' ? 'return' : 'wander'; a.timer = 0; } break; }
    case 'return': { a.goal.copy(a.home); if (a.pos.distanceTo(a.home) < 6 || a.timer <= -10) { a.state = sp.temper === 'ambush' ? 'lurk' : sp.temper === 'territorial' ? 'guard' : sp.temper === 'hunter' ? 'patrol' : 'wander'; a.timer = 0; } break; }
  }
  if (a.state === 'feed' && a.prey) { a.goal.copy(a.prey.pos); if (!a.prey.active) a.prey = null; else if (a.pos.distanceTo(a.prey.pos) < a.r + 1) { emitBubbles(a.prey.pos.x, a.prey.pos.y, a.prey.pos.z, 10); release(a.prey); a.prey = null; a.state = 'patrol'; } if (a.timer <= 0) { a.prey = null; a.state = 'patrol'; } }
}
const SPEED: Partial<Record<State, number>> = { wander: 0.35, school: 0.5, feed: 0.25, lurk: 0.1, patrol: 0.45, guard: 0.35, hunt: 1, strike: 1.4, retreat: 0.8, flee: 1.1, return: 0.5 };
function move(a: Agent, dt: number) {
  const sp = a.sp; let spd = sp.speed * (SPEED[a.state] ?? 0.5);
  desired.subVectors(a.goal, a.pos); const dist = desired.length();
  if (dist > 0.01) desired.multiplyScalar(Math.min(spd, dist * 0.8) / dist); else desired.set(0, 0, 0);
  if (a.school && (a.state === 'school' || a.state === 'flee')) {
    const s = a.school; if (s.members[0] === a) { s.center.copy(a.pos); }
    // boids: cohesion toward leader, separation from neighbours, alignment with leader heading
    const lead = s.members[0]; if (lead !== a) {
      tv.subVectors(lead.pos, a.pos); desired.addScaledVector(tv, 0.6);
      for (const o of s.members) if (o !== a) { tv2.subVectors(a.pos, o.pos); const d = tv2.length(); if (d < 1.2 && d > 0) desired.addScaledVector(tv2, (1.2 - d) * 3 / d); }
      desired.addScaledVector(lead.vel, 0.4); if (desired.length() > sp.speed) desired.setLength(sp.speed);
    }
  }
  const turn = sp.size === 'large' ? 0.8 : sp.size === 'medium' ? 2.5 : 5;
  a.vel.lerp(desired, 1 - Math.exp(-turn * dt));
  a.pos.addScaledVector(a.vel, dt);
  if (a.pos.y > -1.5) { a.pos.y = -1.5; a.vel.y = Math.min(0, a.vel.y); }
  if (sp.shape === 'crab') { const cq = caveQuery(a.pos.x, a.pos.y, a.pos.z); if (cq.margin < 0 || cq.margin > 4) { const f = floorAt(a.pos.x, a.pos.z); if (cq.margin < -5) a.pos.y = f + a.r; } }
  if (sp.size !== 'large' || a.pos.y < floorAt(a.pos.x, a.pos.z) + a.r) collide(a.pos, a.r, a.vel);
}
function animate(a: Agent, dt: number, near: boolean) {
  const sp = a.sp; a.phase += dt * (2 + a.vel.length() * (sp.size === 'large' ? 0.3 : 1.2));
  a.mesh.position.copy(a.pos);
  if (a.vel.lengthSq() > 0.01 && sp.shape !== 'eel') { tv.copy(a.pos).sub(a.vel); a.mesh.lookAt(tv); }
  if (!near) return;
  const P = a.parts;
  if (P.tail) P.tail.rotation.y = Math.sin(a.phase * (sp.size === 'large' ? 1 : 3)) * 0.5;
  if (P.wings) { const f = Math.sin(a.phase * 1.2) * 0.35; P.wings[0].rotation.z = f; P.wings[1].rotation.z = -f; }
  if (P.bell) { const s = 1 + Math.sin(a.phase * 2) * 0.15; P.bell.scale.set(s, 2 - s, s); }
  if (P.legs) P.legs.forEach((l, i) => (l.rotation.x = Math.sin(a.phase * 4 + i) * 0.5));
  if (P.jaw) P.jaw.rotation.x = -Math.PI / 2 + (a.state === 'hunt' || a.state === 'strike' ? Math.abs(Math.sin(a.phase * 2)) * 0.5 : 0);
  if (P.segs && P.trail) {
    // eel: head leads, segments follow a breadcrumb trail
    const tr = P.trail; if (tr[0].distanceTo(a.pos) > 0.03 * sp.len) { tr.unshift(tr.pop()!.copy(a.pos)); }
    const sp2 = sp.len / P.segs.length; let idx = 0, acc = 0; const pts: THREE.Vector3[] = [a.pos];
    for (let i = 1; i < P.segs.length; i++) { let need = sp2; let cur = pts[i - 1]; while (idx < tr.length - 1) { const d = cur.distanceTo(tr[idx + 1]); if (acc + d >= need) break; acc += d; idx++; cur = tr[idx]; } pts.push(tr[Math.min(idx + 1, tr.length - 1)].clone()); acc = 0; }
    a.mesh.rotation.set(0, 0, 0); a.mesh.updateMatrixWorld();
    P.segs.forEach((s, i) => {
      const wob = Math.sin(a.phase * 2 - i * 0.6) * 0.02 * sp.len * (i / P.segs!.length);
      s.position.copy(pts[i]).sub(a.pos); s.position.x += wob;
      if (i === 0) s.lookAt(tv2.copy(a.pos).sub(a.vel)); else s.lookAt(tv2.copy(pts[i]).multiplyScalar(2).sub(pts[i - 1]));
    });

  }
  if (sp.glow && Math.random() < dt * 0.3) emitBubbles(a.pos.x, a.pos.y, a.pos.z, 1);
}
export function updateCreatures(dt: number) {
  spawnT -= dt; if (spawnT <= 0) { spawnT = 1.5; manageSpawns(); }
  const cp = G.camera.position as THREE.Vector3;
  for (const a of [...agents]) {
    if (!a.active) continue;
    const d = a.pos.distanceTo(cp);
    // AI LOD: think less often when far away; skip animation detail when far
    const every = d < 60 ? 0 : d < 130 ? 0.1 : 0.3; a.think -= dt;
    if (a.think <= 0) { think(a, Math.max(dt, every)); a.think = every; }
    move(a, dt); animate(a, dt, d < 120);
    a.mesh.visible = d < 260;
    a.callT -= dt; if (a.callT < 0) { a.callT = 15 + Math.random() * 30; if (d < 200) G.audio.call(a.sp.id, a.pos); }
    if (a.sp.id === 'chimejelly' && !G.player.vehicle && !G.player.interior && a.pos.distanceTo(G.player.pos) < 1.4 && a.cool <= 0) { a.cool = 2; G.player.damage(a.sp.damage!, 'Chime Jelly'); }
  }
}
// ---------- player interactions ----------
export function hitAgent(o: THREE.Vector3, d: THREE.Vector3, reach: number, dmg: number) {
  let best: Agent | null = null, bd = reach + 5;
  for (const a of agents) { tv.subVectors(a.pos, o); const t = tv.dot(d); if (t < 0 || t > reach + a.r) continue; const off = tv.addScaledVector(d, -t).length(); if (off < a.r + 0.6 && t < bd) { bd = t; best = a; } }
  if (!best) return null;
  best.hp -= dmg; emitBubbles(best.pos.x, best.pos.y, best.pos.z, 8);
  if (best.hp <= 0) { kill(best); return best; }
  const sp = best.sp; if (sp.temper === 'passive' || sp.temper === 'skittish') { best.state = 'flee'; best.timer = 4; } else if (sp.temper !== 'hunter' || best.hp < sp.hp * 0.3) { best.state = sp.size === 'large' ? 'hunt' : 'flee'; best.timer = 6; best.cool = 0; } else { best.state = 'hunt'; best.timer = 10; }
  if (best.school) for (const m of best.school.members) { m.state = 'flee'; m.timer = 3; }
  return best;
}
function kill(a: Agent) { emitBubbles(a.pos.x, a.pos.y, a.pos.z, 20); if (a.sp.food && a.sp.size === 'small') { G.ents?.giveItem(a.sp.food); } release(a); }
export function pickAgent(o: THREE.Vector3, d: THREE.Vector3, reach: number) {
  let best: Agent | null = null, bd = reach;
  for (const a of agents) { if (!a.mesh.visible) continue; tv.subVectors(a.pos, o); const t = tv.dot(d); if (t < 0 || t > bd + a.r) continue; const off = tv.addScaledVector(d, -t).length(); if (off < a.r + 0.5) { bd = t; best = a; } }
  return best;
}
export function catchAgent(a: Agent) { if (!a.sp.food || a.sp.size !== 'small') return false; if (G.ents.giveItem(a.sp.food)) { release(a); return true; } return false; }
/** Pulse emitter: predators within range break off and flee. */
export function scare(at: THREE.Vector3, r: number) { let n = 0; for (const a of agents) if (a.pos.distanceTo(at) < r * (a.sp.size === 'large' ? 1.5 : 1)) { a.scared = 8; a.state = 'flee'; a.timer = 8; n++; } return n; }
export function clearCreatures() { for (const a of [...agents]) release(a); }
export const speciesName = (id: string) => SPECIES_BY(id)?.name;
export { ITEMS as _ITEMS, SPECIES as _SP };
