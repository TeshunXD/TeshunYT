// Fighter: one combatant (player or bot) driven by an Intent. Movement, combat, building, inventory.
// Network-ready: a remote client would only need to supply Intents.
import * as THREE from 'three';
import { ctx } from './ctx';
import { groundAt, resolveCylinder, ceilingAt, raycast, type Collider } from './collision';
import { Rig, type Anim, type Upper } from './character';
import { type Item, RARITY, type AmmoType, type Consumable, weaponItem, ammoFor } from './items';
import { G, MAT_HP, canPlace, placePiece, damagePiece, editPiece, resetEdit, type Piece, type PType, type Mat } from './pieces';
import { damageProp, type Prop } from './world';
import { spawnItem, removeItem, nearestItem, nearestChest, openChest } from './loot';
import { fx } from './fx';
import { play } from './audio';
import { clamp, damp, angDiff } from './util';

export interface Intent {
  mx: number; my: number; yaw: number; pitch: number; sprint: boolean; jump: boolean; crouch: boolean; crouchPressed: boolean;
  fire: boolean; firePressed: boolean; aim: boolean; reload: boolean; interact: boolean; slot: number; next: boolean; prev: boolean;
  buildToggle: boolean; piece: PType | null; rotate: boolean; edit: boolean; resetEdit: boolean; heal: boolean; drop: boolean; deploy: boolean;
  aimFrom?: THREE.Vector3; aimDir?: THREE.Vector3; // player: camera ray for crosshair-accurate shots
}
export const emptyIntent = (): Intent => ({ mx: 0, my: 0, yaw: 0, pitch: 0, sprint: false, jump: false, crouch: false, crouchPressed: false, fire: false, firePressed: false, aim: false, reload: false, interact: false, slot: -2, next: false, prev: false, buildToggle: false, piece: null, rotate: false, edit: false, resetEdit: false, heal: false, drop: false, deploy: false });

const GRAV = 24, R = 0.38;
export interface BuildTarget { type: PType; i: number; j: number; k: number; axis: 'x' | 'z'; dir: number; valid: boolean }
interface Bullet { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; owner: Fighter; dmg: number; head: number }
export const bullets: Bullet[] = [];

let nextId = 1;
export class Fighter {
  id = nextId++; name: string; isBot: boolean; rig: Rig;
  pos = new THREE.Vector3(); vel = new THREE.Vector3(); yaw = 0; lookYaw = 0; lookPitch = 0;
  grounded = false; crouching = false; slideT = 0; airT = 0; phase: 'sky' | 'glide' | 'ground' = 'ground';
  hp = 100; shield = 0; alive = true; deadT = 0;
  slots: (Item | null)[] = [null, null, null, null, null]; cur = -1; // -1 = harvesting tool
  ammo: Record<AmmoType, number> = { light: 0, medium: 0, heavy: 0, shells: 0 };
  mats: Record<Mat, number> = { wood: 0, stone: 0, metal: 0 };
  mode: 'combat' | 'build' | 'edit' = 'combat'; piece: PType = 'wall'; buildMat: Mat = 'wood'; rotOff = 0;
  target: BuildTarget | null = null; editTarget: Piece | null = null;
  fireCD = 0; reloadT = 0; bloom = 0; recoilP = 0; recoilY = 0; healT = 0; healItem: Consumable | null = null; swingT = 0; buildCD = 0;
  upper: Upper = 'none'; upperT = 0; anim: Anim = 'idle'; stepAcc = 0;
  elims = 0; dmgDone = 0; placement = 0; lastAttacker: Fighter | null = null; outsideStorm = false;
  intent: Intent = emptyIntent();
  constructor(name: string, outfit: number, isBot: boolean) {
    this.name = name; this.isBot = isBot; this.rig = new Rig(outfit, isBot); ctx.scene.add(this.rig.root); this.rig.setWeapon('tool');
  }
  get height() { return this.slideT > 0 ? 0.9 : this.crouching ? 1.2 : 1.8; }
  get eye() { return new THREE.Vector3(this.pos.x, this.pos.y + this.height - 0.2, this.pos.z); }
  get weapon() { const it = this.cur >= 0 ? this.slots[this.cur] : null; return it && it.kind === 'weapon' ? it : null; }
  get aiming() { return this.intent.aim && this.mode === 'combat' && !!this.weapon && this.reloadT <= 0 && this.phase === 'ground'; }

  spawnSky(x: number, z: number, y: number) { this.pos.set(x, y, z); this.vel.set(0, 0, 0); this.phase = 'sky'; this.alive = true; this.hp = 100; this.shield = 0; this.rig.root.visible = true; this.rig.root.rotation.z = 0; }

  update(dt: number) {
    if (!this.alive) { this.deadT += dt; this.rig.update(dt, 'dead', 'none', 0, 0, 0); if (this.deadT > 2.5) this.rig.root.visible = false; return; }
    const I = this.intent;
    this.lookYaw = I.yaw; this.lookPitch = I.pitch;
    this.fireCD -= dt; this.buildCD -= dt; this.swingT -= dt; this.upperT += dt;
    this.recoilP = damp(this.recoilP, 0, 10, dt); this.recoilY = damp(this.recoilY, 0, 10, dt);
    this.bloom = Math.max(0, this.bloom - dt * 0.08);
    this.move(dt, I);
    if (this.phase === 'ground') this.actions(dt, I);
    this.animate(dt);
  }

  private move(dt: number, I: Intent) {
    const p = this.pos, v = this.vel;
    // camera-relative input -> world direction
    const sy = Math.sin(I.yaw), cy = Math.cos(I.yaw);
    let wx = -I.mx * cy + I.my * sy, wz = I.mx * sy + I.my * cy; // right = (-cos, sin) // forward = (sin yaw, cos yaw)
    const L = Math.hypot(wx, wz), mag = Math.min(1, L); if (L > 0) { wx /= L; wz /= L; }
    if (this.phase === 'sky' || this.phase === 'glide') {
      const sky = this.phase === 'sky', spd = sky ? 22 : 15;
      v.x = damp(v.x, wx * spd * mag, sky ? 2 : 3, dt); v.z = damp(v.z, wz * spd * mag, sky ? 2 : 3, dt);
      v.y = sky ? Math.max(v.y - GRAV * dt, -45) : damp(v.y, -7 + (I.my < 0 ? 2 : 0), 3, dt);
      p.addScaledVector(v, dt);
      const g = groundAt(p.x, p.z, p.y, R, 0.4).y;
      if (sky && (p.y - g < 55 || I.deploy)) { this.phase = 'glide'; play('glide', p); }
      if (p.y <= g + 0.05) { p.y = g; v.set(0, 0, 0); this.phase = 'ground'; this.grounded = true; this.rig.land = 0.3; play('land', p); }
      if (Math.hypot(wx, wz) > 0.1) this.yaw += angDiff(this.yaw, Math.atan2(wx, wz)) * Math.min(1, dt * 4);
      resolveCylinder(p, R, this.height); this.clampWorld(); return;
    }
    // crouch & slide
    const speedH = Math.hypot(v.x, v.z);
    if (I.crouchPressed && this.grounded && speedH > 6.5 && this.slideT <= 0) { this.slideT = 0.9; const k = 11 / (speedH || 1); v.x *= k; v.z *= k; this.crouching = true; }
    else if (I.crouchPressed && this.slideT <= 0) this.crouching = !this.crouching;
    if (this.slideT > 0) { this.slideT -= dt; if (this.slideT <= 0) this.crouching = true; }
    if (I.sprint && this.crouching && this.slideT <= 0 && mag > 0.5) this.crouching = false;
    if (this.crouching && ceilingAt(p.x, p.z, p.y + 1.0) < p.y + 1.85) this.crouching = true; // can't stand up under things
    const sprinting = I.sprint && mag > 0.5 && !this.crouching && !this.aiming && I.my > -0.3 && this.healT <= 0;
    let max = this.crouching ? 2.8 : sprinting ? 7.8 : 5.6;
    if (this.aiming) max = 3.4; if (this.healT > 0) max = 2.5; if (this.mode !== 'combat') max = Math.min(max, 6.2);
    const inWater = p.y < -0.6; if (inWater) max *= 0.55;
    const tx = wx * max * mag, tz = wz * max * mag;
    if (this.slideT > 0) { v.x = damp(v.x, 0, 1.2, dt); v.z = damp(v.z, 0, 1.2, dt); }
    else if (this.grounded) { const acc = mag > 0 ? 14 : 12; v.x = damp(v.x, tx, acc, dt); v.z = damp(v.z, tz, acc, dt); }
    else { v.x = damp(v.x, tx, 2.2, dt); v.z = damp(v.z, tz, 2.2, dt); } // air control
    if (I.jump && (this.grounded || inWater) && this.slideT <= 0.5) { v.y = inWater ? 5 : 8.6; this.grounded = false; this.crouching = false; this.slideT = 0; play('jump', p); }
    v.y -= GRAV * dt; if (inWater) { v.y = Math.max(v.y, -2); if (p.y < -1.1) v.y = Math.max(v.y, 2); }
    p.x += v.x * dt; p.z += v.z * dt;
    resolveCylinder(p, R, this.height);
    this.clampWorld();
    const ny = p.y + v.y * dt;
    if (v.y > 0) { const ceil = ceilingAt(p.x, p.z, p.y + this.height - 0.1); if (ny + this.height > ceil) { v.y = 0; } }
    const g = groundAt(p.x, p.z, p.y, R);
    const wasGrounded = this.grounded;
    if (v.y <= 0 && (ny <= g.y || (wasGrounded && p.y - g.y < 0.55))) {
      if (!wasGrounded) {
        const impact = -v.y; this.rig.land = Math.min(0.35, impact / 40); if (impact > 6) play('land', p);
        if (impact > 21 && !this.isBot) this.damage((impact - 21) * 5, null, false, p);
        else if (impact > 21) this.damage((impact - 21) * 5, null, false, p);
      }
      p.y = g.y; v.y = 0; this.grounded = true; this.airT = 0;
    } else { p.y = ny; this.grounded = false; this.airT += dt; }
    // facing
    const face = this.aiming || this.mode !== 'combat' || this.intent.fire || this.upper === 'shoot' || this.healT > 0;
    const desired = face ? I.yaw : Math.hypot(v.x, v.z) > 0.5 ? Math.atan2(v.x, v.z) : this.yaw;
    this.yaw += angDiff(this.yaw, desired) * Math.min(1, dt * (face ? 20 : 10));
    // footsteps
    const sp = Math.hypot(v.x, v.z);
    if (this.grounded && sp > 1) { this.stepAcc += sp * dt; if (this.stepAcc > (sprinting ? 2.1 : 1.6)) { this.stepAcc = 0; if (!this.crouching) play('step', p, sprinting ? 1 : 0); } }
  }
  private clampWorld() { const p = this.pos, d = Math.hypot(p.x, p.z); if (d > 620) { p.x *= 620 / d; p.z *= 620 / d; } if (p.y < -3) p.y = -3; }

  private actions(dt: number, I: Intent) {
    // slot selection
    if (I.slot >= -1 && I.slot <= 4 && I.slot !== this.cur) this.select(I.slot);
    if (I.next && this.mode === 'combat') this.cycle(1); if (I.prev && this.mode === 'combat') this.cycle(-1);
    if (I.buildToggle) { this.mode = this.mode === 'combat' ? 'build' : 'combat'; this.cancelReload(); this.cancelHeal(); this.editTarget = null; }
    if (this.mode === 'build' && I.piece) this.piece = I.piece;
    if (I.edit) { if (this.mode === 'edit') { this.mode = 'combat'; this.editTarget = null; } else { const t = this.lookPiece(7); if (t && (t.owner === this || t.owner === 'world')) { this.mode = 'edit'; this.editTarget = t; } } }
    if (I.interact) this.interact();
    if (I.drop) this.dropCurrent();
    if (I.heal) this.startHeal();
    // healing
    if (this.healT > 0) {
      this.healT -= dt; this.upper = 'heal';
      if (Math.hypot(this.vel.x, this.vel.z) > 3 || I.fire || this.mode !== 'combat') this.cancelHeal();
      else if (this.healT <= 0 && this.healItem) this.finishHeal();
      return;
    }
    if (this.mode === 'build') { this.target = this.computeTarget(); if (I.rotate) this.rotOff = (this.rotOff + 1) % 4; if (I.prev) this.rotOff = (this.rotOff + 1) % 4; if (I.next) this.cycleMat(); if (I.fire) this.place(); this.upper = 'build'; return; }
    this.target = null;
    if (this.mode === 'edit') {
      this.upper = 'build';
      const t = this.editTarget; if (!t || !t.group.parent) { this.mode = 'combat'; this.editTarget = null; return; }
      if (I.firePressed) { editPiece(t); play('edit', this.pos); }
      if (I.resetEdit || I.next) { resetEdit(t); play('edit', this.pos); }
      return;
    }
    // reload
    const w = this.weapon;
    if (this.reloadT > 0) {
      this.reloadT -= dt; this.upper = 'reload';
      if (this.reloadT <= 0 && w) { const need = w.def.mag - w.mag, take = Math.min(need, this.ammo[w.def.ammo]); w.mag += take; this.ammo[w.def.ammo] -= take; }
      return;
    }
    if (w && (I.reload || (w.mag === 0 && I.firePressed)) && w.mag < w.def.mag && this.ammo[w.def.ammo] > 0) { this.reloadT = w.def.reload * RARITY[w.rarity].reload; this.upperT = 0; play('reload', this.pos); return; }
    if (!w) { // harvesting tool
      if (I.fire && this.swingT <= 0) { this.swingT = 0.5; this.upper = 'harvest'; this.upperT = 0; setTimeout(() => this.swing(), 140); }
      else if (this.swingT <= 0) this.upper = 'none';
      return;
    }
    this.upper = this.aiming ? 'aim' : 'none';
    if ((w.def.auto ? I.fire : I.firePressed) && this.fireCD <= 0) {
      if (w.mag <= 0) { if (I.firePressed) play('dry', this.pos); return; }
      this.shoot(w);
    }
    if (this.fireCD > 0 && this.fireCD > 1 / w.def.rate - 0.12) this.upper = 'shoot';
  }

  select(i: number) {
    if (i < -1 || i > 4) return;
    this.cur = i; this.cancelReload(); this.cancelHeal(); this.mode = 'combat'; this.fireCD = Math.max(this.fireCD, 0.25);
    const w = this.weapon; this.rig.setWeapon(w ? w.def.cls : i === -1 ? 'tool' : null, w ? RARITY[w.rarity].color : undefined);
  }
  cycle(d: number) { let i = this.cur; for (let n = 0; n < 6; n++) { i += d; if (i > 4) i = -1; if (i < -1) i = 4; if (i === -1 || this.slots[i]) break; } this.select(i); }
  cycleMat() { const order: Mat[] = ['wood', 'stone', 'metal']; this.buildMat = order[(order.indexOf(this.buildMat) + 1) % 3]; }
  cancelReload() { this.reloadT = 0; }
  cancelHeal() { this.healT = 0; this.healItem = null; }

  // ---------- combat ----------
  private shoot(w: Extract<Item, { kind: 'weapon' }>) {
    const d = w.def; w.mag--; this.fireCD = 1 / d.rate; this.upperT = 0;
    const ads = this.aiming, moving = Math.hypot(this.vel.x, this.vel.z) > 1, air = !this.grounded;
    let spread = (ads ? d.spreadAds : d.spreadHip) + this.bloom + (moving ? 0.01 : 0) + (air ? 0.03 : 0) - (this.crouching ? 0.005 : 0);
    if (d.cls === 'Sniper' && ads) spread = moving ? 0.01 : 0;
    this.bloom = Math.min(0.06, this.bloom + d.bloom);
    const muzzle = this.muzzle();
    // aim point: player uses the camera ray so shots land on the crosshair
    let aimPoint: THREE.Vector3;
    if (this.intent.aimFrom && this.intent.aimDir) {
      const o = this.intent.aimFrom, dir = this.intent.aimDir, h = this.trace(o, dir, d.range, true);
      aimPoint = o.clone().addScaledVector(dir, h ? h.t : d.range);
    } else aimPoint = this.eye.add(this.lookDir().multiplyScalar(d.range));
    const base = aimPoint.clone().sub(muzzle).normalize();
    const mult = RARITY[w.rarity].mult;
    for (let n = 0; n < d.pellets; n++) {
      const dir = base.clone(); dir.x += (Math.random() - 0.5) * 2 * spread; dir.y += (Math.random() - 0.5) * 2 * spread; dir.z += (Math.random() - 0.5) * 2 * spread; dir.normalize();
      if (d.projectile) { bullets.push({ x: muzzle.x, y: muzzle.y, z: muzzle.z, vx: dir.x * d.projectile.speed, vy: dir.y * d.projectile.speed, vz: dir.z * d.projectile.speed, life: 3, owner: this, dmg: d.dmg * mult, head: d.headMult }); continue; }
      const h = this.trace(muzzle, dir, d.range, false);
      const end = h ? new THREE.Vector3(h.x, h.y, h.z) : muzzle.clone().addScaledVector(dir, d.range);
      fx.tracer(muzzle.clone().addScaledVector(dir, 0.6), end);
      if (h) {
        const dist = h.t, fall = dist < 20 ? 1 : Math.max(d.falloff, 1 - (dist - 20) / d.range);
        this.applyHit(h, d.dmg * mult * fall, d.headMult, dir);
      }
    }
    fx.flash(muzzle); play(d.sound, this.pos);
    const kick = d.recoil * (ads ? 0.6 : 1) * (this.crouching ? 0.8 : 1);
    this.recoilP += kick; this.recoilY += (Math.random() - 0.5) * kick * 0.6;
    if (!this.isBot) (this as any).onRecoil?.(kick, d.cls);
  }
  applyHit(h: TraceHit, dmg: number, headMult: number, dir: THREE.Vector3) {
    if (h.fighter) {
      const head = h.head; const done = h.fighter.damage(dmg * (head ? headMult : 1), this, head, h);
      if (!this.isBot && done > 0) ctx.hitMarker(head, !h.fighter.alive);
      fx.impact(h.x, h.y, h.z, true);
    } else {
      fx.impact(h.x, h.y, h.z, false);
      const c = h.collider; if (c?.owner) this.hitObject(c, dmg);
    }
    void dir;
  }
  private hitObject(c: Collider, dmg: number) {
    const o = c.owner;
    if (o.type && o.key) { const broke = damagePiece(o as Piece, dmg); if (broke) play('break', this.pos); }
    else if (o.kind) { damageProp(o as Prop, dmg * 0.5, ctx.scene); if (!(o as Prop).alive) play('break', this.pos); }
  }
  muzzle() { const f = this.lookDir(); const r = new THREE.Vector3(Math.cos(this.lookYaw), 0, -Math.sin(this.lookYaw)); return this.eye.addScaledVector(f, 0.7).addScaledVector(r, -0.35).add(new THREE.Vector3(0, -0.25, 0)); }
  lookDir() { const cp = Math.cos(this.lookPitch); return new THREE.Vector3(Math.sin(this.lookYaw) * cp, Math.sin(this.lookPitch), Math.cos(this.lookYaw) * cp); }

  /** Ray vs world and fighters. */
  trace(o: THREE.Vector3, d: THREE.Vector3, max: number, fromCam: boolean): TraceHit | null {
    const w = raycast(o.x, o.y, o.z, d.x, d.y, d.z, max);
    let best: TraceHit | null = w ? { ...w, fighter: null, head: false } : null;
    const fh = rayFighters(o, d, best ? best.t : max, this, fromCam);
    if (fh) best = fh;
    return best;
  }
  /** Returns damage actually applied. */
  damage(amount: number, from: Fighter | null, head: boolean, at: { x: number; y: number; z: number }) {
    if (!this.alive || amount <= 0) return 0;
    let a = amount, shieldHit = false;
    if (this.shield > 0) { const s = Math.min(this.shield, a); this.shield -= s; a -= s; shieldHit = true; }
    this.hp -= a;
    if (from) { this.lastAttacker = from; from.dmgDone += amount; }
    if (from && !from.isBot) { fx.number(new THREE.Vector3(at.x, at.y + 0.3, at.z), amount, shieldHit && a === 0, head); play(head ? 'head' : shieldHit ? 'shieldhit' : 'hit'); }
    if (!this.isBot) { play('hurt'); if (from) ctx.playerHurt(from.pos.x, from.pos.z); else ctx.playerHurt(this.pos.x, this.pos.z); }
    if (this.isBot && from) (this as any).onDamaged?.(from);
    if (this.hp <= 0) this.die(from);
    return amount;
  }
  die(killer: Fighter | null) {
    this.hp = 0; this.alive = false; this.deadT = 0; this.mode = 'combat';
    fx.elim(this.pos.x, this.pos.y, this.pos.z, 0x7af7ff);
    for (const it of this.slots) if (it) spawnItem(it, this.pos.x, this.pos.y + 1, this.pos.z);
    for (const a of Object.keys(this.ammo) as AmmoType[]) if (this.ammo[a] > 0) spawnItem({ kind: 'ammo', ammo: a, count: this.ammo[a] }, this.pos.x, this.pos.y + 1, this.pos.z);
    for (const m of Object.keys(this.mats) as Mat[]) if (this.mats[m] > 0) spawnItem({ kind: 'mat', mat: m, count: Math.min(this.mats[m], 200) }, this.pos.x, this.pos.y + 1, this.pos.z);
    this.slots = [null, null, null, null, null];
    if (killer) killer.elims++;
    ctx.onElim(this, killer);
  }

  // ---------- harvesting ----------
  private swing() {
    if (!this.alive) return;
    const o = this.eye, d = this.lookDir();
    const h = this.trace(o, d, 3.4, false);
    if (!h) return;
    fx.impact(h.x, h.y, h.z, !!h.fighter);
    if (h.fighter) { h.fighter.damage(20, this, false, h); return; }
    const c = h.collider; if (!c?.owner) { play('harvest', this.pos, 0); return; }
    const own = c.owner;
    if (own.kind) { const pr = own as Prop, got = damageProp(pr, 50, ctx.scene); this.mats[pr.mat] = Math.min(999, this.mats[pr.mat] + got); play('harvest', this.pos, pr.mat === 'wood' ? 0 : 1); if (!pr.alive) play('break', this.pos); }
    else if (own.key) { const pc = own as Piece; if (pc.owner === 'world') this.mats[pc.mat] = Math.min(999, this.mats[pc.mat] + 4); if (damagePiece(pc, 50)) play('break', this.pos); else play('harvest', this.pos, 1); }
    (this as any).onHarvest?.();
  }

  // ---------- building ----------
  computeTarget(): BuildTarget {
    const p = this.pos, fwd = this.lookDir(), yaw = this.lookYaw, pitch = this.lookPitch;
    const dirIdx = ((Math.round(yaw / (Math.PI / 2)) % 4) + 4) % 4; // 0:+z 1:+x 2:-z 3:-x
    const k = Math.floor((p.y + 1) / G);
    const ci = Math.floor(p.x / G), cj = Math.floor(p.z / G);
    const t = this.piece;
    if (t === 'wall') {
      const fx_ = p.x / G - ci, fz = p.z / G - cj;
      let i = ci, j = cj, axis: 'x' | 'z' = 'x';
      if (dirIdx === 0) { j = cj + 1 + (fz > 0.75 ? 1 : 0); axis = 'x'; } else if (dirIdx === 2) { j = cj - (fz < 0.25 ? 1 : 0); axis = 'x'; }
      else if (dirIdx === 1) { i = ci + 1 + (fx_ > 0.75 ? 1 : 0); axis = 'z'; } else { i = ci - (fx_ < 0.25 ? 1 : 0); axis = 'z'; }
      const kk = pitch > 0.5 ? k + 1 : k;
      return { type: t, i, j, k: kk, axis, dir: 0, valid: canPlace(t, i, j, kk, axis) };
    }
    if (t === 'roof') return { type: t, i: ci, j: cj, k: k + 1, axis: 'x', dir: 0, valid: canPlace(t, ci, cj, k + 1, 'x') };
    const ahead = t === 'floor' && pitch < -0.6 ? 0 : 2.6;
    const ti = Math.floor((p.x + fwd.x * ahead) / G), tj = Math.floor((p.z + fwd.z * ahead) / G);
    const sameCell = ti === ci && tj === cj;
    let kk = k; if (t === 'floor' && pitch > 0.35) kk = k + 1;
    if (t === 'ramp') { const dir = (dirIdx === 0 ? 0 : dirIdx === 1 ? 1 : dirIdx === 2 ? 2 : 3) as number; const d2 = [0, 3, 2, 1][dir]; const rd = ((d2 + this.rotOff) % 4); const ii = sameCell ? ci + [0, 1, 0, -1][dirIdx] : ti, jj = sameCell ? cj + [1, 0, -1, 0][dirIdx] : tj; return { type: t, i: ii, j: jj, k: kk, axis: 'x', dir: rampDir(dirIdx, this.rotOff), valid: canPlace(t, ii, jj, kk, 'x') && rd >= 0 }; }
    return { type: t, i: ti, j: tj, k: kk, axis: 'x', dir: 0, valid: canPlace(t, ti, tj, kk, 'x') };
  }
  place() {
    const t = this.target; if (!t || !t.valid || this.buildCD > 0) return false;
    if (this.mats[this.buildMat] < 10) { if (!this.isBot) ctx.toast(`Not enough ${this.buildMat}`); this.buildCD = 0.3; return false; }
    const pc = placePiece(t.type, t.i, t.j, t.k, t.axis, t.dir, this.buildMat, this); if (!pc) return false;
    this.mats[this.buildMat] -= 10; this.buildCD = 0.12; play('build', this.pos); (this as any).onBuild?.(pc);
    return true;
  }
  lookPiece(max: number): Piece | null {
    const o = this.intent.aimFrom || this.eye, d = this.intent.aimDir || this.lookDir();
    const h = raycast(o.x, o.y, o.z, d.x, d.y, d.z, max + (this.intent.aimFrom ? 3 : 0));
    const own = h?.collider?.owner; return own && own.key ? own as Piece : null;
  }

  // ---------- inventory ----------
  give(it: Item): boolean {
    if (it.kind === 'ammo') { this.ammo[it.ammo] = Math.min(999, this.ammo[it.ammo] + it.count); return true; }
    if (it.kind === 'mat') { this.mats[it.mat] = Math.min(999, this.mats[it.mat] + it.count); return true; }
    if (it.kind === 'consumable') {
      const s = this.slots.find(x => x && x.kind === 'consumable' && x.c.id === it.c.id) as Extract<Item, { kind: 'consumable' }> | undefined;
      if (s) { const room = s.c.stack - s.count; if (room <= 0) return false; s.count += Math.min(room, it.count); return true; }
    }
    const free = this.slots.indexOf(null);
    if (free >= 0) { this.slots[free] = it; if (this.cur === free || (this.cur === -1 && it.kind === 'weapon' && this.isBot)) this.select(free); return true; }
    return false;
  }
  interact() {
    const c = nearestChest(this.pos.x, this.pos.y, this.pos.z); if (c) { openChest(c); return true; }
    const w = nearestItem(this.pos.x, this.pos.y, this.pos.z); if (!w) return false;
    if (this.give(w.item)) { removeItem(w); play('pickup', this.pos); return true; }
    // full: swap with the current slot
    if (this.cur >= 0 && this.slots[this.cur]) { const old = this.slots[this.cur]!; this.slots[this.cur] = w.item; removeItem(w); spawnItem(old, this.pos.x, this.pos.y + 1, this.pos.z); this.select(this.cur); play('pickup', this.pos); return true; }
    if (!this.isBot) ctx.toast('Inventory full: select a slot to swap');
    return false;
  }
  autoPickup() { // ammo and materials are collected by walking over them
    const w = nearestItem(this.pos.x, this.pos.y, this.pos.z, 1.6);
    if (w && (w.item.kind === 'ammo' || w.item.kind === 'mat')) { this.give(w.item); removeItem(w); play('pickup', this.pos); }
  }
  dropCurrent() {
    if (this.cur < 0 || !this.slots[this.cur]) return;
    const it = this.slots[this.cur]!; this.slots[this.cur] = null; spawnItem(it, this.pos.x, this.pos.y + 1, this.pos.z); this.select(this.cur);
  }
  startHeal() {
    if (this.healT > 0) return;
    const pick = () => {
      const cs = this.slots.filter(x => x && x.kind === 'consumable') as Extract<Item, { kind: 'consumable' }>[];
      const cur = this.cur >= 0 ? this.slots[this.cur] : null; if (cur && cur.kind === 'consumable') return cur;
      return cs.find(c => c.c.shield && this.shield < c.c.shieldCap) || cs.find(c => c.c.heal && this.hp < c.c.healCap) || null;
    };
    const c = pick(); if (!c) return false;
    if ((c.c.heal && this.hp >= c.c.healCap) || (c.c.shield && this.shield >= c.c.shieldCap)) return false;
    this.healItem = c.c; this.healT = c.c.time; this.upperT = 0; this.cancelReload(); play('heal', this.pos); return true;
  }
  private finishHeal() {
    const c = this.healItem!; this.healItem = null;
    if (c.heal) this.hp = Math.min(Math.max(this.hp, c.healCap), this.hp + c.heal > c.healCap ? Math.max(this.hp, c.healCap) : this.hp + c.heal);
    if (c.shield) this.shield = Math.min(100, Math.min(Math.max(this.shield, c.shieldCap), this.shield + c.shield));
    const i = this.slots.findIndex(x => x && x.kind === 'consumable' && x.c.id === c.id);
    if (i >= 0) { const s = this.slots[i] as Extract<Item, { kind: 'consumable' }>; s.count--; if (s.count <= 0) { this.slots[i] = null; if (this.cur === i) this.select(i); } }
    play('pickup', this.pos);
  }

  private animate(dt: number) {
    const sp = Math.hypot(this.vel.x, this.vel.z);
    let a: Anim;
    if (this.phase === 'sky') a = 'skydive'; else if (this.phase === 'glide') a = 'glide';
    else if (this.slideT > 0) a = 'slide';
    else if (!this.grounded) a = this.vel.y > 0 ? 'jump' : this.airT > 0.25 ? 'fall' : 'jump';
    else if (this.rig.land > 0.15) a = 'land';
    else if (this.crouching) a = sp > 0.5 ? 'crouchwalk' : 'crouch';
    else a = sp < 0.4 ? 'idle' : sp < 3.5 ? 'walk' : sp < 6.6 ? 'run' : 'sprint';
    this.anim = a;
    this.rig.root.position.copy(this.pos); this.rig.root.rotation.y = this.yaw;
    const sky = this.phase !== 'ground'; this.rig.root.rotation.x = sky && this.phase === 'sky' ? 0 : 0;
    this.rig.update(dt, a, this.upper, sp, this.lookPitch, this.upperT);
  }
}
function rampDir(dirIdx: number, rot: number) { const base = [0, 1, 2, 3][dirIdx]; return (base + rot) % 4; }

export type TraceHit = { t: number; x: number; y: number; z: number; nx: number; ny: number; nz: number; collider: Collider | null; terrain: boolean; fighter: Fighter | null; head: boolean };
const tmp = new THREE.Vector3();
function raySphere(o: THREE.Vector3, d: THREE.Vector3, cx: number, cy: number, cz: number, r: number) {
  tmp.set(o.x - cx, o.y - cy, o.z - cz); const b = tmp.dot(d), c = tmp.lengthSq() - r * r, h = b * b - c; if (h < 0) return -1; const t = -b - Math.sqrt(h); return t > 0 ? t : -1;
}
export function rayFighters(o: THREE.Vector3, d: THREE.Vector3, max: number, self: Fighter | null, _fromCam = false): TraceHit | null {
  let best: TraceHit | null = null, bt = max;
  for (const f of ctx.fighters) {
    if (f === self || !f.alive) continue;
    const p = f.pos, hgt = f.height;
    if (Math.abs((p.x - o.x) * d.z - (p.z - o.z) * d.x) > 2.5 && Math.hypot(p.x - o.x, p.z - o.z) > 3) continue;
    const parts: [number, number, boolean][] = [[hgt - 0.18, 0.2, true], [hgt * 0.62, 0.36, false], [hgt * 0.3, 0.32, false]];
    for (const [y, r, head] of parts) { const t = raySphere(o, d, p.x, p.y + y, p.z, r); if (t > 0 && t < bt) { bt = t; best = { t, x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t, nx: 0, ny: 0, nz: 0, collider: null, terrain: false, fighter: f, head }; } }
  }
  return best;
}
export function updateBullets(dt: number) {
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i]; b.life -= dt; b.vy -= 9.8 * dt;
    const sx = b.vx * dt, sy = b.vy * dt, sz = b.vz * dt, len = Math.hypot(sx, sy, sz);
    const o = new THREE.Vector3(b.x, b.y, b.z), d = new THREE.Vector3(sx / len, sy / len, sz / len);
    const h = b.owner.trace(o, d, len, false);
    const end = h ? new THREE.Vector3(h.x, h.y, h.z) : o.clone().addScaledVector(d, len);
    fx.tracer(o, end);
    if (h) { b.owner.applyHit(h, b.dmg, b.head, d); bullets.splice(i, 1); continue; }
    b.x += sx; b.y += sy; b.z += sz;
    if (b.life <= 0) bullets.splice(i, 1);
  }
}
export function giveStarter(f: Fighter) { f.give(weaponItem('pistol', 0)); f.give(ammoFor('light', 1)); void MAT_HP; }
