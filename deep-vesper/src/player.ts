// The diver: first-person swimming, walking inside interiors, survival stats, tools.
import * as THREE from 'three';
import { G } from './ctx';
import { collide, floorAt, biomeAt, CAVERNS } from './world';
import { clamp, damp } from './util';
import { Actions } from './input';
import { Interior, fits, floorUnder, onLadder, inPool, toWorld, toLocal, anchorYaw } from './interior';
import { vents, emitBubbles, setFlashlight } from './scene';
import { ITEMS } from './data';

export class Player {
  pos = new THREE.Vector3(14, -2, 18); vel = new THREE.Vector3(); yaw = Math.PI; pitch = 0;
  hp = 100; o2 = 45; food = 80; water = 80; temp = 22; dead = false;
  interior: Interior | null = null; local = new THREE.Vector3(); vy = 0; grounded = false; localYaw = 0;
  vehicle: any = null; spawn: { kind: 'pod' | 'bed'; id?: string; pos?: number[] } = { kind: 'pod' };
  hurtT = 0; lastHurt = ''; bubbleT = 0; stepT = 0; atSurface = false; warnT = 0; jetOn = false;
  get maxO2() { const t = G.inv.equip.tank?.id; return 45 + (t === 'tank' ? 30 : t === 'tank2' ? 75 : 0); }
  get crush() { return G.inv.equip.body?.id === 'reinsuit' ? 500 : 200; }
  get depth() { return Math.max(0, -(this.vehicle ? this.vehicle.pos.y : this.pos.y)); }
  eye() { return this.pos; }
  enterInterior(it: Interior, localFeet: THREE.Vector3) {
    this.interior = it; this.local.copy(localFeet); this.vy = 0; this.vel.set(0, 0, 0); this.localYaw = this.yaw - anchorYaw(it);
    G.audio.hatch(); G.toast(it.name, 'info');
  }
  exitInterior(at?: THREE.Vector3) {
    const it = this.interior; if (!it) return; const p = at || it.exitTo(this.local);
    this.interior = null; this.pos.copy(p); this.vel.set(0, 0, 0); G.audio.hatch(); G.audio.splash(); emitBubbles(p.x, p.y, p.z, 30, 1);
  }
  damage(n: number, src: string) {
    if (this.dead || G.flags.god) return;
    const armor = G.inv.equip.body?.id === 'reinsuit' ? 0.8 : 1;
    this.hp -= n * armor; this.hurtT = 0.6; this.lastHurt = src; G.audio.hurt(); G.ui.flash('hurt');
    if (this.hp <= 0) this.die(src);
  }
  die(src: string) { this.hp = 0; this.dead = true; this.vehicle?.exit?.(true); G.ui.death(src); }
  update(dt: number, a: Actions) {
    if (this.dead) return;
    this.yaw -= a.lookX; this.pitch = clamp(this.pitch - a.lookY, -1.5, 1.5);
    if (this.vehicle) { this.vehicle.drive(dt, a); this.pos.copy(this.vehicle.seat()); }
    else if (this.interior) this.walk(dt, a);
    else this.swim(dt, a);
    this.survive(dt, a);
    const cam = G.camera as THREE.PerspectiveCamera;
    if (this.vehicle) { cam.position.copy(this.pos); cam.quaternion.copy(this.vehicle.camQuat(this.yaw, this.pitch)); }
    else { cam.position.copy(this.pos); cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ'); }
    if (this.hurtT > 0) { this.hurtT -= dt; cam.rotation.z += Math.sin(G.time * 60) * this.hurtT * 0.02; }
  }
  swim(dt: number, a: Actions) {
    const fins = G.inv.equip.feet?.id === 'fins' ? 1.25 : 1;
    const held = G.inv.heldStack(); this.jetOn = held?.id === 'driftjet' && a.use && (held.charge ?? 0) > 0 && a.mz >= 0;
    let max = 5 * fins * (a.sprint ? 1.45 : 1); if (this.jetOn) { max = 13; held!.charge = Math.max(0, held!.charge! - dt * 0.9); }
    const fwd = new THREE.Vector3(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const want = new THREE.Vector3().addScaledVector(fwd, this.jetOn ? 1 : a.mz).addScaledVector(right, a.mx); want.y += a.up;
    if (want.lengthSq() > 1) want.normalize(); want.multiplyScalar(max);
    const air = this.pos.y > -0.3;
    this.vel.lerp(want, 1 - Math.exp(-(this.jetOn ? 3 : 4) * dt));
    if (air) this.vel.y -= 14 * dt; // gravity when out of the water
    else if (want.lengthSq() < 0.01) this.vel.y += (-0.05 - this.vel.y) * dt; // near-neutral buoyancy
    this.pos.addScaledVector(this.vel, dt);
    if (this.pos.y > 0.35) { this.pos.y = 0.35; this.vel.y = Math.min(this.vel.y, 0); }
    collide(this.pos, 0.45, this.vel);
    const r = Math.hypot(this.pos.x, this.pos.z); if (r > 1120) { this.pos.x *= 1120 / r; this.pos.z *= 1120 / r; }
    this.atSurface = this.pos.y > -0.6;
    const sp = this.vel.length(); this.bubbleT -= dt * (0.4 + sp * 0.2);
    if (this.bubbleT < 0 && !this.atSurface) { this.bubbleT = 2.2; const f = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); emitBubbles(this.pos.x + f.x * 0.4, this.pos.y - 0.1, this.pos.z + f.z * 0.4, 6, 0.15); G.audio.bubbles(); }
  }
  walk(dt: number, a: Actions) {
    const it = this.interior!; it.anchor.updateMatrixWorld();
    this.localYaw -= a.lookX; this.yaw = this.localYaw + anchorYaw(it);
    const f = new THREE.Vector3(-Math.sin(this.localYaw), 0, -Math.cos(this.localYaw)), r = new THREE.Vector3(Math.cos(this.localYaw), 0, -Math.sin(this.localYaw));
    const want = new THREE.Vector3().addScaledVector(f, a.mz).addScaledVector(r, a.mx); if (want.lengthSq() > 1) want.normalize(); want.multiplyScalar(a.sprint ? 5 : 3.2);
    const ladder = onLadder(it, this.local);
    if (ladder && a.up !== 0) this.vy = a.up * 3; else if (!ladder) this.vy -= 18 * dt; else this.vy = 0;
    if (this.grounded && a.up > 0 && !ladder) { this.vy = 5; this.grounded = false; }
    const tryMove = (dx: number, dz: number) => { const n = this.local.clone(); n.x += dx; n.z += dz; if (fits(it, n)) this.local.copy(n); };
    tryMove(want.x * dt, 0); tryMove(0, want.z * dt);
    const ny = this.local.y + this.vy * dt; const fl = floorUnder(it, this.local);
    const ceilOk = fits(it, new THREE.Vector3(this.local.x, ny + 1.6, this.local.z)) || this.vy <= 0;
    if (ny <= fl) { this.local.y = fl; this.vy = 0; this.grounded = true; } else if (ceilOk) { this.local.y = ny; this.grounded = false; } else this.vy = 0;
    if (fl === -Infinity) this.local.y = Math.max(this.local.y, -50);
    if (inPool(it, this.local)) { const out = toWorld(it, this.local.clone().add(new THREE.Vector3(0, -2.5, 0))); this.exitInterior(out); return; }
    toWorld(it, this.local.clone().add(new THREE.Vector3(0, 1.62, 0)), this.pos);
    if (this.grounded && want.lengthSq() > 0.5) { this.stepT -= dt * want.length(); if (this.stepT < 0) { this.stepT = 1.6; G.audio.tone(90 + Math.random() * 20, 0.05, 'triangle', 0.05); } }
  }
  survive(dt: number, a: Actions) {
    const inv = G.inv, depth = this.depth;
    // oxygen
    const vehAir = this.vehicle && this.vehicle.battery > 0 && !this.vehicle.flooded;
    const air = this.atSurface && !this.interior && !this.vehicle || (this.interior && this.interior.air()) || vehAir;
    if (air) this.o2 = Math.min(this.maxO2, this.o2 + dt * 25);
    else { const deep = inv.equip.head?.id === 'rebreather' ? 1 : 1 + clamp((depth - 100) / 200, 0, 1.5); this.o2 -= dt * deep * (a.sprint && !this.vehicle ? 1.3 : 1); }
    if (this.o2 <= 0) { this.o2 = 0; this.damage(dt * 8, 'Drowning'); this.hurtT = 0.05; }
    // hunger & thirst
    this.food -= dt * 0.065; this.water -= dt * 0.085;
    if (this.food <= 0) { this.food = 0; this.damage(dt * 0.6, 'Starvation'); this.hurtT = 0; }
    if (this.water <= 0) { this.water = 0; this.damage(dt * 0.8, 'Dehydration'); this.hurtT = 0; }
    if (this.hp < 100 && this.food > 25 && this.water > 25) this.hp = Math.min(100, this.hp + dt * 0.5);
    // temperature: water cools with depth, vents scald
    const p = this.vehicle ? this.vehicle.pos : this.pos;
    let t = this.interior ? 21 : 24 - clamp(depth / 25, 0, 20);
    const b = biomeAt(p.x, p.y, p.z); if (b.id === 'thermal') t += 12;
    for (const v of vents) { const d = Math.hypot(v.x - p.x, (v.y - p.y) * 0.6, v.z - p.z); if (d < 14) t = Math.max(t, 30 + v.heat * (1 - d / 14)); }
    this.temp = damp(this.temp, t, 1.5, dt);
    if (!this.interior && !this.vehicle && this.temp > 48 && inv.equip.body?.id !== 'thermsuit') { this.damage(dt * (this.temp - 48) * 0.25, 'Scalding heat'); this.hurtT = 0.05; }
    // depth pressure
    if (!this.interior && !this.vehicle && depth > this.crush) { this.damage(dt * (3 + (depth - this.crush) / 12), 'Crushing pressure'); this.hurtT = 0.05; }
    this.warnT -= dt;
    if (this.warnT < 0) {
      this.warnT = 3;
      if (!air && this.o2 < 12 && this.o2 > 0) { G.audio.alarm(); G.toast('Oxygen low!', 'warn'); }
      else if (!this.interior && !this.vehicle && depth > this.crush - 15) G.toast(depth > this.crush ? 'CRUSH DEPTH EXCEEDED — ascend!' : 'Approaching suit depth limit', 'warn');
      else if (this.temp > 44 && inv.equip.body?.id !== 'thermsuit' && !this.vehicle) G.toast('Water temperature dangerous', 'warn');
    }
    // tools recharge inside powered interiors
    if (this.interior && this.interior.air()) for (const s of inv.slots) if (s && ITEMS[s.id].kind === 'tool' && s.charge !== undefined && s.charge < 100) s.charge = Math.min(100, s.charge + dt * 2);
    const held = inv.heldStack(); setFlashlight(!!G.flags.flashOn && held?.id === 'torch' && (held.charge ?? 0) > 0 && !this.vehicle, b === CAVERNS ? 1.2 : 1);
    if (G.flags.flashOn && held?.id === 'torch') held.charge = Math.max(0, (held.charge ?? 0) - dt * 0.15);
  }
  consume(id: string) {
    const d = ITEMS[id]; if (!d || !(d.food || d.water || d.heal)) return false;
    if (!G.inv.remove(id, 1)) return false;
    this.food = clamp(this.food + (d.food || 0), 0, 100); this.water = clamp(this.water + (d.water || 0), 0, 100); this.hp = clamp(this.hp + (d.heal || 0), 0, 100);
    G.audio.tone(300, 0.15, 'sine', 0.1, 1.5); G.toast(`Used ${d.name}`, 'info'); return true;
  }
  respawn() {
    this.dead = false; this.hp = 60; this.o2 = this.maxO2; this.food = Math.max(this.food, 40); this.water = Math.max(this.water, 40); this.vel.set(0, 0, 0); this.vehicle = null;
    // lose carried raw resources, keep tools and equipment
    const lost: string[] = [];
    G.inv.slots.forEach((s: any, i: number) => { if (s && ITEMS[s.id].kind === 'resource' && Math.random() < 0.5) { lost.push(`${s.n}× ${ITEMS[s.id].name}`); G.inv.slots[i] = null; } });
    G.inv.onChange?.();
    if (this.spawn.kind === 'bed' && this.spawn.id && G.base.respawnAt(this.spawn.id, this)) {} else { const pod = G.ents.interiors.find((i: Interior) => i.id === 'pod'); this.enterInterior(pod, new THREE.Vector3(0, -2.6, 0.5)); }
    return lost;
  }
  save() { return { pos: this.pos.toArray(), yaw: this.yaw, pitch: this.pitch, hp: this.hp, o2: this.o2, food: this.food, water: this.water, interior: this.interior?.id || null, local: this.local.toArray(), spawn: this.spawn, vehicle: this.vehicle?.id || null }; }
  load(d: any) {
    this.pos.fromArray(d.pos); this.yaw = d.yaw; this.pitch = d.pitch; this.hp = d.hp; this.o2 = d.o2; this.food = d.food; this.water = d.water; this.spawn = d.spawn || { kind: 'pod' };
    this.interior = null; this.vehicle = null; this.dead = false;
    if (d.interior) { const it = G.ents.interiors.find((i: Interior) => i.id === d.interior) || G.base.interiorById?.(d.interior); if (it) { this.interior = it; this.local.fromArray(d.local); this.localYaw = this.yaw - anchorYaw(it); } }
    if (d.vehicle) { const v = G.veh.byId(d.vehicle); if (v) v.enter(true); }
  }
}
export const floorY = floorAt;
export const _toLocal = toLocal;
