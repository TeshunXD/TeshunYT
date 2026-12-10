// Bot brains. Each bot produces an Intent for its Fighter: the same interface the player uses.
import * as THREE from 'three';
import { ctx } from './ctx';
import { Fighter, emptyIntent, type Intent } from './fighter';
import { raycast } from './collision';
import { POIS } from './world';
import { items, chests } from './loot';
import { storm } from './storm';
import { angDiff } from './util';

type State = 'drop' | 'loot' | 'roam' | 'fight' | 'storm' | 'heal';
interface Brain { state: State; goal: THREE.Vector3; target: Fighter | null; think: number; strafe: number; strafeT: number; lastPos: THREE.Vector3; stuckT: number; skill: number; reaction: number; burst: number; buildT: number; seenT: number; aimErr: THREE.Vector2 }
const brains = new Map<Fighter, Brain>();

export function addBot(f: Fighter, skill: number) {
  const poi = POIS[Math.floor(Math.random() * POIS.length)];
  brains.set(f, { state: 'drop', goal: new THREE.Vector3(poi.x + (Math.random() - 0.5) * 50, 0, poi.z + (Math.random() - 0.5) * 50), target: null, think: Math.random(), strafe: 1, strafeT: 0, lastPos: f.pos.clone(), stuckT: 0, skill, reaction: 0, burst: 0, buildT: 0, seenT: 0, aimErr: new THREE.Vector2() });
  (f as any).onDamaged = (from: Fighter) => { const b = brains.get(f); if (b && from !== f && from.alive) { if (!b.target || Math.random() < 0.6) b.target = from; b.state = 'fight'; b.seenT = 3; if (f.mats.wood + f.mats.stone >= 10 && Math.random() < 0.35 * skill) b.buildT = 0.01; } };
}
export function clearBots() { brains.clear(); }

const eye = (f: Fighter) => new THREE.Vector3(f.pos.x, f.pos.y + f.height - 0.2, f.pos.z);
function canSee(a: Fighter, b: Fighter, max: number) {
  const o = eye(a), t = eye(b), d = t.clone().sub(o), len = d.length(); if (len > max) return false; d.divideScalar(len);
  const h = raycast(o.x, o.y, o.z, d.x, d.y, d.z, len); return !h || h.t > len - 0.5;
}
function bestWeaponSlot(f: Fighter, dist: number) {
  let best = -1, score = -1;
  f.slots.forEach((it, i) => {
    if (!it || it.kind !== 'weapon') return; const d = it.def; if (it.mag <= 0 && f.ammo[d.ammo] <= 0) return;
    const s = d.cls === 'Shotgun' ? (dist < 14 ? 10 : 2) : d.cls === 'SMG' ? (dist < 25 ? 8 : 4) : d.cls === 'AR' ? (dist < 80 ? 7 : 5) : d.cls === 'Sniper' ? (dist > 50 ? 9 : 1) : 3;
    if (s + it.rarity * 0.3 > score) { score = s + it.rarity * 0.3; best = i; }
  });
  return best;
}

export function botThink(f: Fighter, dt: number) {
  const b = brains.get(f); if (!b || !f.alive) return;
  const I: Intent = emptyIntent(); I.yaw = f.lookYaw; I.pitch = f.lookPitch;
  const face = (x: number, y: number, z: number, rate = 6) => {
    const dx = x - f.pos.x, dz = z - f.pos.z, ty = Math.atan2(dx, dz), tp = Math.atan2(y - (f.pos.y + 1.5), Math.hypot(dx, dz));
    I.yaw = f.lookYaw + angDiff(f.lookYaw, ty) * Math.min(1, dt * rate); I.pitch = f.lookPitch + (tp - f.lookPitch) * Math.min(1, dt * rate);
  };
  const goTo = (g: THREE.Vector3, sprint = true) => { face(g.x, f.pos.y + 1.5, g.z, 5); I.my = 1; I.sprint = sprint && f.healT <= 0; };

  if (f.phase !== 'ground') { goTo(b.goal); I.pitch = -0.4; f.intent = I; return; }
  if (b.state === 'drop') b.state = 'loot';

  b.think -= dt;
  if (b.think <= 0) {
    b.think = 0.35 + Math.random() * 0.2;
    // perception
    if (!b.target || !b.target.alive) b.target = null;
    let near: Fighter | null = null, nd = 75 + b.skill * 25;
    for (const o of ctx.fighters) { if (o === f || !o.alive || o.phase !== 'ground') continue; const d = o.pos.distanceTo(f.pos); if (d < nd && canSee(f, o, nd)) { nd = d; near = o; } }
    if (near) { if (!b.target) b.reaction = 0.6 - b.skill * 0.35; b.target = near; b.seenT = 2.5; }
    const hasGun = f.slots.some(s => s && s.kind === 'weapon' && (s.mag > 0 || f.ammo[s.def.ammo] > 0));
    const outside = storm.outside(f.pos.x, f.pos.z) || (storm.state === 'shrink' && Math.hypot(f.pos.x - storm.toX, f.pos.z - storm.toZ) > storm.toR * 0.9);
    if (outside && !(b.target && hasGun && b.seenT > 0 && !storm.outside(f.pos.x, f.pos.z))) { b.state = 'storm'; b.goal.set(storm.toX + (Math.random() - 0.5) * storm.toR * 0.6, 0, storm.toZ + (Math.random() - 0.5) * storm.toR * 0.6); }
    else if (b.target && b.seenT > 0 && hasGun) b.state = 'fight';
    else if ((f.hp < 60 || f.shield < 40) && f.slots.some(s => s && s.kind === 'consumable')) b.state = 'heal';
    else if (!hasGun || Math.random() < 0.02 || b.state === 'loot') {
      // nearest useful loot
      let best: THREE.Vector3 | null = null, bd = 90;
      for (const c of chests) if (!c.open) { const d = Math.hypot(c.x - f.pos.x, c.z - f.pos.z); if (d < bd) { bd = d; best = new THREE.Vector3(c.x, c.y, c.z); } }
      for (const w of items) if (w.item.kind === 'weapon' || (w.item.kind === 'consumable')) { const d = Math.hypot(w.x - f.pos.x, w.z - f.pos.z); if (d < bd * 0.8) { bd = d; best = new THREE.Vector3(w.x, w.y, w.z); } }
      if (best && (!hasGun || bd < 40)) { b.state = 'loot'; b.goal.copy(best); } else { b.state = 'roam'; }
    }
    if (b.state === 'roam' && f.pos.distanceTo(b.goal) < 8) {
      const cands = POIS.filter(p => !storm.outside(p.x, p.z)); const p = cands[Math.floor(Math.random() * cands.length)];
      if (p) b.goal.set(p.x + (Math.random() - 0.5) * 40, 0, p.z + (Math.random() - 0.5) * 40); else b.goal.set(storm.toX, 0, storm.toZ);
    }
  }
  b.seenT -= dt;

  // stuck detection: jump, then pick a sideways detour
  if (f.pos.distanceTo(b.lastPos) < 0.5 * dt * 10 && b.state !== 'fight' && b.state !== 'heal') { b.stuckT += dt; if (b.stuckT > 1) { I.jump = true; if (b.stuckT > 2.5) { b.goal.x += (Math.random() - 0.5) * 30; b.goal.z += (Math.random() - 0.5) * 30; b.stuckT = 0; } } } else b.stuckT = 0;
  b.lastPos.copy(f.pos);

  switch (b.state) {
    case 'storm': case 'roam': goTo(b.goal); break;
    case 'loot': {
      goTo(b.goal, true);
      if (Math.hypot(b.goal.x - f.pos.x, b.goal.z - f.pos.z) < 2) { I.interact = true; I.my = 0; b.think = 0; b.state = 'roam'; b.goal.set(f.pos.x + (Math.random() - 0.5) * 120, 0, f.pos.z + (Math.random() - 0.5) * 120); }
      break;
    }
    case 'heal': { I.heal = f.healT <= 0; break; }
    case 'fight': {
      const t = b.target; if (!t || !t.alive) { b.state = 'roam'; break; }
      const dist = t.pos.distanceTo(f.pos), slot = bestWeaponSlot(f, dist);
      if (slot >= 0 && slot !== f.cur && f.reloadT <= 0) I.slot = slot;
      if (f.mode !== 'combat') I.buildToggle = b.buildT <= 0;
      // aim with skill-based error that tightens while tracking
      b.aimErr.multiplyScalar(Math.exp(-dt * (1 + b.skill * 2)));
      if (Math.random() < dt * 2) b.aimErr.set((Math.random() - 0.5) * (1.6 - b.skill), (Math.random() - 0.5) * (1 - b.skill * 0.6));
      const lead = t.vel.clone().multiplyScalar(Math.min(0.3, dist / 300));
      face(t.pos.x + lead.x + b.aimErr.x, t.pos.y + 1.15 + b.aimErr.y, t.pos.z + lead.z, 6 + b.skill * 8);
      // movement: strafe, keep preferred range
      b.strafeT -= dt; if (b.strafeT <= 0) { b.strafe = Math.random() < 0.5 ? -1 : 1; b.strafeT = 0.6 + Math.random() * 1.2; if (Math.random() < 0.15) I.jump = true; }
      const w = f.weapon, pref = w?.def.cls === 'Shotgun' ? 6 : w?.def.cls === 'Sniper' ? 70 : w?.def.cls === 'SMG' ? 14 : 25;
      I.mx = b.strafe * 0.8; I.my = dist > pref + 6 ? 0.8 : dist < pref - 4 ? -0.6 : 0;
      I.aim = !!w && dist > 15;
      // build cover when under fire
      if (b.buildT > 0) {
        b.buildT -= dt;
        if (f.mode === 'combat') I.buildToggle = true; else { I.piece = Math.random() < 0.7 ? 'wall' : 'ramp'; I.fire = true; }
        if (b.buildT <= 0) b.buildT = -2;
        break;
      }
      b.buildT = Math.min(b.buildT + dt * 0, b.buildT);
      if (b.reaction > 0) { b.reaction -= dt; break; }
      const visible = b.seenT > 2.2 || canSeeCached(f, t);
      if (w && visible) {
        if (w.mag <= 0) { I.reload = true; I.mx = b.strafe; I.my = -0.5; }
        else { b.burst -= dt; if (b.burst > -0.35) { I.fire = true; I.firePressed = Math.random() < (w.def.auto ? 1 : 0.35 + b.skill * 0.3); } else if (b.burst < -0.6 - Math.random()) b.burst = 0.5 + b.skill * 0.8; }
      }
      break;
    }
  }
  if (f.healT > 0) { I.my = 0; I.mx = 0; I.fire = false; }
  f.intent = I;
}
let cacheT = 0; const losCache = new Map<number, boolean>();
function canSeeCached(a: Fighter, b: Fighter) {
  const k = a.id * 1000 + b.id; if (ctx.time - cacheT > 0.25) { losCache.clear(); cacheT = ctx.time; }
  let v = losCache.get(k); if (v === undefined) { v = canSee(a, b, 200); losCache.set(k, v); } return v;
}
export const BOT_NAMES = ['Kestrel', 'Bramble', 'Quill', 'Vesper', 'Rook', 'Juniper', 'Ash Marlow', 'Pike', 'Sable', 'Tamsin', 'Orrin', 'Wren', 'Calder', 'Indigo', 'Fennick', 'Lumen', 'Harrow', 'Nyx', 'Bastion', 'Cobalt', 'Mira Vale', 'Thistle', 'Ozzie', 'Talon', 'Ember', 'Glint', 'Sorrel', 'Basalt', 'Zephyr'];
