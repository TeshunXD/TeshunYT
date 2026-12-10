// Vehicles: Skipper (compact sub), Ardent (deep sub), Wayfarer (large mobile vessel with a walkable deck),
// and the floating Vehicle Cradle that fabricates them. Enter/exit, 6-DOF handling, battery, hull, depth, lights, upgrades, docking.
import * as THREE from 'three';
import { G } from './ctx';
import { collide, floorAt } from './world';
import { clamp } from './util';
import { Actions } from './input';
import { oceanMat, emitBubbles } from './scene';
import { Interior, anchorYaw } from './interior';
import { Container } from './inventory';
import { addMoving } from './entities';

interface Spec { name: string; speed: number; accel: number; turn: number; r: number; crush: number; hp: number; bat: number; drain: number; slots: number; seat: THREE.Vector3 }
const SPECS: Record<string, Spec> = {
  skipper: { name: 'Skipper', speed: 13, accel: 2.2, turn: 3.5, r: 2.2, crush: 200, hp: 300, bat: 200, drain: 0.55, slots: 3, seat: new THREE.Vector3(0, 0.3, -0.6) },
  ardent: { name: 'Ardent', speed: 10, accel: 1.6, turn: 2.2, r: 2.8, crush: 600, hp: 600, bat: 400, drain: 0.7, slots: 4, seat: new THREE.Vector3(0, 0.6, -1.4) },
  wayfarer: { name: 'Wayfarer', speed: 6.5, accel: 0.6, turn: 0.5, r: 6, crush: 300, hp: 1500, bat: 900, drain: 1.2, slots: 3, seat: new THREE.Vector3(0, 2.6, -11) },
};
const tv = new THREE.Vector3(), tq = new THREE.Quaternion(), te = new THREE.Euler();
let nextId = 1;
export const vehicles: Vehicle[] = [];

export class Vehicle {
  id: string; spec: Spec; pos = new THREE.Vector3(); quat = new THREE.Quaternion(); vel = new THREE.Vector3(); yaw = 0; pitch = 0;
  hp: number; battery: number; lights = true; modules: (string | null)[]; mesh = new THREE.Group(); docked: string | null = null; flooded = false; warnT = 0;
  lamp: THREE.SpotLight; interior: Interior | null = null; storage: Container | null = null; thrust = 0;
  constructor(public type: string, at: THREE.Vector3, id?: string) {
    this.id = id || type + '_' + nextId++; this.spec = SPECS[type]; this.hp = this.spec.hp; this.battery = this.spec.bat; this.modules = new Array(this.spec.slots).fill(null);
    this.pos.copy(at); this.buildMesh(); G.scene.add(this.mesh);
    this.lamp = new THREE.SpotLight(0xe8f4ff, 0, type === 'wayfarer' ? 120 : 80, 0.5, 0.4, 1.1); this.lamp.position.set(0, 0, -this.spec.r - 0.5); this.lamp.target.position.set(0, -1, -20); this.mesh.add(this.lamp, this.lamp.target);
    if (type === 'wayfarer') this.setupWayfarer();
    this.registerEntry(); vehicles.push(this);
  }
  get crush() { const m = this.modules; return this.spec.crush + (m.includes('mod_depth2') ? 350 : m.includes('mod_depth1') ? 150 : 0); }
  buildMesh() {
    const g = this.mesh; const hull = oceanMat({ color: this.type === 'ardent' ? 0x3a4a7a : this.type === 'wayfarer' ? 0x6a7078 : 0xe8d050, roughness: 0.35, metalness: 0.5 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x2a3038, roughness: 0.6 }); const glass = new THREE.MeshStandardMaterial({ color: 0x8fdcff, transparent: true, opacity: 0.35, roughness: 0.05, side: THREE.DoubleSide, depthWrite: false });
    if (this.type === 'skipper') {
      const b = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), hull); b.scale.set(1.5, 1.2, 2.3); g.add(b);
      const c = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), glass); c.scale.set(1.2, 1, 1.4); c.rotation.x = -Math.PI / 2; c.position.z = -1.3; g.add(c);
      for (const s of [-1, 1]) { const t = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 1.8, 10), dark); t.rotation.x = Math.PI / 2; t.position.set(s * 1.7, -0.2, 0.8); g.add(t); const fin = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.9, 1), hull); fin.position.set(s * 0.6, 1.1, 1.5); fin.rotation.z = s * 0.3; g.add(fin); }
    } else if (this.type === 'ardent') {
      const b = new THREE.Mesh(new THREE.CapsuleGeometry(1.5, 3.5, 6, 14), hull); b.rotation.x = Math.PI / 2; g.add(b);
      const c = new THREE.Mesh(new THREE.SphereGeometry(1.3, 16, 10), glass); c.position.set(0, 0.6, -1.8); c.scale.z = 1.2; g.add(c);
      for (const s of [-1, 1]) { const arm = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 2), dark); arm.position.set(s * 1.4, -0.9, -2.2); g.add(arm); const claw = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.6, 4), new THREE.MeshStandardMaterial({ color: 0xff8030 })); claw.rotation.x = -Math.PI / 2; claw.position.set(s * 1.4, -0.9, -3.4); g.add(claw); }
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.25, 8, 18), dark); ring.position.z = 2.6; g.add(ring);
    } else {
      const b = new THREE.Mesh(new THREE.BoxGeometry(9, 6, 28), hull); g.add(b);
      const bow = new THREE.Mesh(new THREE.ConeGeometry(4.5, 6, 4), hull); bow.rotation.set(-Math.PI / 2, Math.PI / 4, 0); bow.position.z = -17; bow.scale.set(1, 1, 0.7); g.add(bow);
      const br = new THREE.Mesh(new THREE.BoxGeometry(6, 2.5, 6), glass); br.position.set(0, 3.8, -10); g.add(br);
      for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.4, 6, 12), dark); e.rotation.x = Math.PI / 2; e.position.set(s * 5.5, -1.5, 11); g.add(e); }
      const dock = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.3, 8, 20), new THREE.MeshBasicMaterial({ color: 0xffd040 })); dock.rotation.x = Math.PI / 2; dock.position.set(0, -3.1, 6); g.add(dock);
      const deck = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.2, 24), dark); deck.position.y = -1.9; g.add(deck);
      const lamp = new THREE.PointLight(0xffeedd, 8, 18, 1.4); lamp.position.set(0, 1.8, 0); g.add(lamp);
      for (const z of [-6, 2]) { const fab = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.4, 0.6), new THREE.MeshStandardMaterial({ color: z < 0 ? 0x30404a : 0x8090a0, emissive: z < 0 ? 0x10a0ff : 0, emissiveIntensity: 0.4 })); fab.position.set(3.4, -1.1, z); g.add(fab); }
      const helm = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.1, 0.6), new THREE.MeshStandardMaterial({ color: 0x405060, emissive: 0x40ffa0, emissiveIntensity: 0.3 })); helm.position.set(0, -1.2, -11.5); g.add(helm);
    }
  }
  setupWayfarer() {
    this.storage = new Container(24, 'Wayfarer Hold');
    this.interior = { id: 'way_' + this.id, name: 'Wayfarer', anchor: this.mesh, boxes: [new THREE.Box3(new THREE.Vector3(-3.7, -1.8, -12.8), new THREE.Vector3(3.7, 2.8, 13.5))], air: () => this.battery > 0 && this.hp > 0,
      exitTo: () => tv.set(0, -4.5, 9).applyMatrix4(this.mesh.matrixWorld).clone() };
    const L = (x: number, y: number, z: number) => () => new THREE.Vector3(x, y, z).applyMatrix4(this.mesh.matrixWorld);
    const inside = () => G.player.interior === this.interior;
    const mk = (id: string, lp: () => THREE.Vector3, label: () => string, act: () => void, r = 0.9) => addMoving({ id: this.id + id, kind: 'veh', pos: lp(), r, mesh: null, label, act, alive: true, moving: lp });
    mk('_helm', L(0, -0.8, -11.2), () => (inside() ? 'Take the helm' : ''), () => { if (inside()) this.enter(); });
    mk('_fab', L(3.2, -1, -6), () => (inside() ? 'Use Fabricator' : ''), () => { if (inside()) G.ui.openCraft('fab'); });
    mk('_hold', L(3.2, -1, 2), () => (inside() ? 'Open cargo hold' : ''), () => { if (inside()) G.ui.openContainer(this.storage); });
    mk('_out', L(0, -1.4, 12.5), () => (inside() ? 'Leave through the stern lock' : 'Board the Wayfarer'), () => { if (inside()) G.player.exitInterior(); else G.player.enterInterior(this.interior!, new THREE.Vector3(0, -1.8, 11)); }, 2.2);
  }
  registerEntry() {
    if (this.type === 'wayfarer') return;
    const v = this; addMoving({ id: this.id + '_entry', kind: 'veh', pos: this.pos.clone(), r: this.spec.r + 0.6, mesh: null, alive: true, moving: () => v.pos,
      label: () => (G.player.vehicle ? '' : `Enter ${v.spec.name}  ·  Hull ${Math.round(v.hp / v.spec.hp * 100)}%  ·  Power ${Math.round(v.battery / v.spec.bat * 100)}%`), act: () => { if (!G.player.vehicle) v.enter(); } });
  }
  enter(silent = false) {
    const P = G.player; if (this.type === 'wayfarer' && P.interior === this.interior) P.interior = null;
    P.vehicle = this; this.docked = null; P.yaw = this.yaw; P.pitch = this.pitch; if (!silent) { G.audio.hatch(); G.toast(`${this.spec.name}: E to exit · F lights · U upgrades`, 'info'); }
  }
  exit(dead = false) {
    const P = G.player; P.vehicle = null; if (dead) return;
    if (this.type === 'wayfarer') { P.enterInterior(this.interior!, new THREE.Vector3(0, -1.8, -9.5)); return; }
    const dockBase = this.docked && this.docked.startsWith('base_') ? G.base.bases.find((b: any) => b.id === this.docked) : null;
    if (dockBase) { const pool = dockBase.interior.pools[0]; if (pool) { const c = pool.getCenter(new THREE.Vector3()); P.enterInterior(dockBase.interior, new THREE.Vector3(c.x + 2.4, pool.min.y + 0.5, c.z)); return; } }
    if (this.docked && this.docked.startsWith('wayfarer')) { const w = vehicles.find(x => x.id === this.docked); if (w) { P.enterInterior(w.interior!, new THREE.Vector3(0, -1.8, 4)); return; } }
    const side = new THREE.Vector3(this.spec.r + 1.6, 0.5, 0).applyQuaternion(this.quat); P.pos.copy(this.pos).add(side); P.vel.set(0, 0, 0); G.audio.hatch();
  }
  seat() { return tv.copy(this.spec.seat).applyQuaternion(this.quat).add(this.pos).clone(); }
  camQuat(yaw: number, pitch: number) { return tq.setFromEuler(te.set(this.type === 'wayfarer' ? pitch : 0, this.type === 'wayfarer' ? yaw - this.yaw : 0, 0, 'YXZ')).premultiply(this.quat).clone(); }
  damage(n: number, from?: THREE.Vector3) {
    const k = this.modules.includes('mod_armor') ? 0.65 : 1; this.hp -= n * k; G.audio.burst(0.3, 300, 1, 0.4);
    if (from) emitBubbles(from.x, from.y, from.z, 12);
    if (G.player.vehicle === this) { G.ui.flash('hurt'); G.toast(`Hull ${Math.max(0, Math.round(this.hp / this.spec.hp * 100))}%`, 'warn'); }
    if (this.hp <= 0) { this.hp = 0; this.flooded = true; if (G.player.vehicle === this) { this.exit(); G.toast(`${this.spec.name} hull failure — abandon ship!`, 'warn'); } }
  }
  drive(dt: number, a: Actions) {
    const P = G.player; const s = this.spec;
    // the sub turns toward where the pilot looks (rate-limited)
    if (this.type === 'wayfarer') { this.yaw += clamp(-a.mx, -1, 1) * s.turn * dt; P.pitch = clamp(P.pitch, -0.9, 0.9); }
    else { const dy = ((P.yaw - this.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI; this.yaw += clamp(dy, -s.turn * dt, s.turn * dt); P.yaw = this.yaw + clamp(((P.yaw - this.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI, -0.6, 0.6); P.pitch = clamp(P.pitch, -1.2, 1.2); this.pitch += clamp(P.pitch - this.pitch, -s.turn * dt, s.turn * dt); }
    const powered = this.battery > 0 && !this.flooded;
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(this.quat), r = new THREE.Vector3(1, 0, 0).applyQuaternion(this.quat);
    const want = new THREE.Vector3(); if (powered) { want.addScaledVector(f, a.mz).addScaledVector(this.type === 'wayfarer' ? new THREE.Vector3() : r, a.mx); want.y += a.up; }
    const thr = Math.min(1, want.length()); if (thr > 0) want.normalize().multiplyScalar(s.speed * (a.sprint ? 1.3 : 1) * thr);
    this.thrust = thr; this.vel.lerp(want, 1 - Math.exp(-s.accel * dt));
    const eff = this.modules.includes('mod_eff') ? 0.7 : 1;
    this.battery = Math.max(0, this.battery - dt * eff * (s.drain * thr * (a.sprint ? 1.6 : 1) + (this.lights ? 0.05 : 0) + 0.02));
    if (G.input.hit('KeyF')) { this.lights = !this.lights; G.audio.click(); }
    if (this.battery === 0 && this.warnT <= 0) { G.toast('Vehicle power depleted', 'warn'); this.warnT = 6; }
    G.audio.hum(thr, this.type === 'wayfarer' ? 40 : 60);
    if (thr > 0.3 && Math.random() < dt * 20) { const b = tv.copy(f).multiplyScalar(-s.r - 1).add(this.pos); emitBubbles(b.x, b.y, b.z, 2, 0.6); }
  }
  update(dt: number) {
    const piloted = G.player.vehicle === this; this.warnT -= dt;
    if (!piloted) { this.vel.multiplyScalar(Math.exp(-1.2 * dt)); if (this.type !== 'wayfarer' && !this.docked) this.vel.y -= 0.15 * dt; }
    if (this.docked) this.dockFollow(dt);
    else {
      if (this.pos.y > -s0(this)) this.vel.y -= 9 * dt;
      const before = this.vel.length(); this.pos.addScaledVector(this.vel, dt);
      if (this.pos.y > 0.5) { this.pos.y = 0.5; this.vel.y = Math.min(0, this.vel.y); }
      const hit = collide(this.pos, this.spec.r, this.vel); const after = this.vel.length();
      if (hit && before - after > 4.5) this.damage((before - after) * 6, this.pos.clone());
      if (!piloted && this.type !== 'wayfarer') this.tryDock();
    }
    // orientation
    if (!piloted && this.type !== 'wayfarer') this.pitch *= Math.exp(-dt);
    this.quat.setFromEuler(te.set(this.type === 'wayfarer' ? 0 : this.pitch, this.yaw, 0, 'YXZ'));
    this.mesh.position.copy(this.pos); this.mesh.quaternion.copy(this.quat); this.mesh.updateMatrixWorld();
    this.lamp.intensity = this.lights && this.battery > 0 ? (this.type === 'wayfarer' ? 400 : 260) : 0;
    // crush depth
    const depth = -this.pos.y; if (depth > this.crush) { this.damage(dt * (6 + (depth - this.crush) / 10)); if (piloted && this.warnT <= 0) { G.toast(`CRUSH DEPTH ${this.crush} m EXCEEDED`, 'warn'); G.audio.alarm(); this.warnT = 2; } }
    else if (piloted && depth > this.crush - 25 && this.warnT <= 0) { G.toast(`Approaching crush depth (${this.crush} m)`, 'warn'); this.warnT = 4; }
  }
  tryDock() {
    for (const b of G.base.bases) for (const m of b.mods) if (m.type === 'moonpool') { const c = new THREE.Vector3(m.i * 6, m.k * 4.5 - 1.6 - 2.6, m.j * 6); if (c.distanceTo(this.pos) < 4.5) { this.docked = b.id; this.dockAt = c; G.toast(`${this.spec.name} docked`, 'info'); return; } }
    for (const w of vehicles) if (w.type === 'wayfarer' && this.type === 'skipper') { const c = new THREE.Vector3(0, -5.5, 6).applyMatrix4(w.mesh.matrixWorld); if (c.distanceTo(this.pos) < 5) { this.docked = w.id; G.toast('Skipper docked to Wayfarer', 'info'); return; } }
  }
  dockAt = new THREE.Vector3();
  dockFollow(dt: number) {
    if (this.docked!.startsWith('base_')) { const b = G.base.bases.find((x: any) => x.id === this.docked); if (!b) { this.docked = null; return; } this.pos.copy(this.dockAt); if (b.energy > 2 && this.battery < this.spec.bat) { const k = Math.min(dt * 6, this.spec.bat - this.battery); this.battery += k; b.energy -= k * 0.15; } this.hp = Math.min(this.spec.hp, this.hp + dt * 2); }
    else { const w = vehicles.find(x => x.id === this.docked); if (!w) { this.docked = null; return; } this.pos.copy(new THREE.Vector3(0, -5.5, 6).applyMatrix4(w.mesh.matrixWorld)); this.yaw = w.yaw; this.pitch = 0; if (w.battery > 5 && this.battery < this.spec.bat) { this.battery += dt * 5; w.battery -= dt * 2; } }
    this.vel.set(0, 0, 0);
  }
  save() { return { id: this.id, type: this.type, pos: this.pos.toArray(), yaw: this.yaw, pitch: this.pitch, hp: this.hp, battery: this.battery, modules: this.modules, lights: this.lights, docked: this.docked, dockAt: this.dockAt.toArray(), storage: this.storage?.toJSON() }; }
}
const s0 = (v: Vehicle) => (v.type === 'wayfarer' ? 2.5 : 0.8);

// ---------- Vehicle Cradle (floating fabricator) ----------
export interface Cradle { id: string; pos: THREE.Vector3; mesh: THREE.Group }
export const cradles: Cradle[] = [];
export function deployCradle(at: THREE.Vector3, id?: string) {
  const g = new THREE.Group(); const y = new THREE.MeshStandardMaterial({ color: 0xffcf3a, roughness: 0.5 }), d = new THREE.MeshStandardMaterial({ color: 0x2a3038 });
  for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 12, 10), y); p.rotation.x = Math.PI / 2; p.position.x = s * 4; g.add(p); }
  for (const z of [-5, 0, 5]) { const b = new THREE.Mesh(new THREE.BoxGeometry(8, 0.3, 0.8), d); b.position.set(0, 0.3, z); g.add(b); }
  const con = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.4, 0.8), new THREE.MeshStandardMaterial({ color: 0x30404a, emissive: 0x10a0ff, emissiveIntensity: 0.6 })); con.position.set(3.6, 1.2, -5.2); g.add(con);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 10), d); arm.position.set(0, 2.5, 0); g.add(arm);
  g.position.set(at.x, 0.1, at.z); G.scene.add(g);
  const c: Cradle = { id: id || 'cradle_' + nextId++, pos: g.position, mesh: g }; cradles.push(c);
  addMoving({ id: c.id + '_con', kind: 'cradle', pos: g.position.clone(), r: 2.4, mesh: null, alive: true, moving: () => new THREE.Vector3(at.x + 3.6, 0.5, at.z - 5.2), label: () => 'Vehicle Cradle console', act: () => G.ui.openCraft('bay', c) });
  return c;
}
export function buildVehicle(type: string, c: Cradle) {
  if (type === 'driftjet_v') { G.ents.giveItem('driftjet'); return; }
  const v = new Vehicle(type, new THREE.Vector3(c.pos.x, type === 'wayfarer' ? -9 : -5, c.pos.z)); v.yaw = 0; G.toast(`${v.spec.name} is ready below the cradle`, 'story'); G.audio.craft(); G.flags.vehicles = (G.flags.vehicles || 0) + 1;
  return v;
}
export function updateVehicles(dt: number) { for (const v of vehicles) v.update(dt); for (const c of cradles) { c.mesh.position.y = 0.1 + Math.sin(G.time * 0.8 + c.pos.x) * 0.12; c.mesh.rotation.z = Math.sin(G.time * 0.6) * 0.02; } }
export function byId(id: string) { return vehicles.find(v => v.id === id); }
export function saveVehicles() { return { next: nextId, list: vehicles.map(v => v.save()), cradles: cradles.map(c => ({ id: c.id, pos: c.pos.toArray() })) }; }
export function loadVehicles(d: any) {
  if (!d) return; nextId = d.next || nextId;
  for (const c of d.cradles || []) deployCradle(new THREE.Vector3().fromArray(c.pos), c.id);
  for (const s of d.list || []) { const v = new Vehicle(s.type, new THREE.Vector3().fromArray(s.pos), s.id); v.yaw = s.yaw; v.pitch = s.pitch; v.hp = s.hp; v.battery = s.battery; v.modules = s.modules; v.lights = s.lights; v.docked = s.docked; if (s.dockAt) v.dockAt.fromArray(s.dockAt); if (s.storage && v.storage) v.storage.load(s.storage); v.update(0); }
}
export const _floor = floorAt; export const _ay = anchorYaw;
