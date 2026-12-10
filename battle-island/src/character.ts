// Original procedural character rig and animation state machine (no external assets).
import * as THREE from 'three';
import { damp } from './util';

export const OUTFITS = [
  { name: 'Tidebreaker', body: 0x1fb5a8, accent: 0xffd166, skin: 0xc68642, hair: 0x2b1b0e, visor: 0x9be7ff },
  { name: 'Ember Scout', body: 0xff6b3d, accent: 0x2d2a32, skin: 0xf1c27d, hair: 0x7a2e12, visor: 0xffe08a },
  { name: 'Moss Ranger', body: 0x5a8f3a, accent: 0xd9c48a, skin: 0x8d5524, hair: 0x111111, visor: 0xc6ff9b },
  { name: 'Night Courier', body: 0x3a3f7a, accent: 0xff4fa3, skin: 0xe0ac69, hair: 0xd8d8e8, visor: 0xff9ad5 },
  { name: 'Solar Pilot', body: 0xf2f2f2, accent: 0xff9f1c, skin: 0x5c3a21, hair: 0x1a1a1a, visor: 0xffcf5c },
];
export type Anim = 'idle' | 'walk' | 'run' | 'sprint' | 'jump' | 'fall' | 'land' | 'crouch' | 'crouchwalk' | 'slide' | 'glide' | 'skydive' | 'dead';
export type Upper = 'none' | 'aim' | 'shoot' | 'reload' | 'build' | 'harvest' | 'heal';

const box = (w: number, h: number, d: number, m: THREE.Material, y = -h / 2) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(0, y, 0); const me = new THREE.Mesh(g, m); me.castShadow = true; return me; };
const piv = (x: number, y: number, z: number, parent: THREE.Object3D) => { const o = new THREE.Object3D(); o.position.set(x, y, z); parent.add(o); return o; };

export class Rig {
  root = new THREE.Group(); hips: THREE.Object3D; spine: THREE.Object3D; head: THREE.Object3D;
  lArm: THREE.Object3D; rArm: THREE.Object3D; lFore: THREE.Object3D; rFore: THREE.Object3D;
  lLeg: THREE.Object3D; rLeg: THREE.Object3D; lShin: THREE.Object3D; rShin: THREE.Object3D;
  gun: THREE.Group; glider: THREE.Group; tool: THREE.Mesh;
  phase = 0; land = 0; kick = 0; a: Record<string, number> = {};
  constructor(outfit: number, isBot = false) {
    const o = OUTFITS[outfit % OUTFITS.length];
    const mb = new THREE.MeshStandardMaterial({ color: o.body, roughness: 0.6 }), ma = new THREE.MeshStandardMaterial({ color: o.accent, roughness: 0.5 });
    const ms = new THREE.MeshStandardMaterial({ color: o.skin, roughness: 0.7 }), mh = new THREE.MeshStandardMaterial({ color: o.hair, roughness: 0.9 });
    const mv = new THREE.MeshStandardMaterial({ color: o.visor, emissive: o.visor, emissiveIntensity: isBot ? 0.2 : 0.5, roughness: 0.2 });
    this.hips = piv(0, 0.95, 0, this.root);
    this.hips.add(box(0.42, 0.22, 0.26, ma, 0));
    this.spine = piv(0, 0.1, 0, this.hips);
    const chest = box(0.5, 0.6, 0.3, mb, 0.3); this.spine.add(chest);
    const pack = box(0.36, 0.42, 0.16, ma, 0.32); pack.position.z = -0.22; this.spine.add(pack);
    this.head = piv(0, 0.66, 0, this.spine);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.19, 14, 10), ms); skull.position.y = 0.16; skull.castShadow = true; this.head.add(skull);
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.205, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), mh); hair.position.y = 0.18; hair.rotation.x = -0.25; this.head.add(hair);
    const visor = box(0.3, 0.08, 0.06, mv, 0); visor.position.set(0, 0.19, 0.17); this.head.add(visor);
    const mkArm = (s: number) => {
      const sh = piv(0.31 * s, 0.55, 0, this.spine); sh.add(box(0.14, 0.32, 0.14, mb));
      const el = piv(0, -0.32, 0, sh); el.add(box(0.12, 0.3, 0.12, ms)); return [sh, el];
    };
    [this.lArm, this.lFore] = mkArm(1); [this.rArm, this.rFore] = mkArm(-1);
    const mkLeg = (s: number) => {
      const hp = piv(0.12 * s, -0.08, 0, this.hips); hp.add(box(0.17, 0.42, 0.18, ma));
      const kn = piv(0, -0.42, 0, hp); kn.add(box(0.15, 0.4, 0.16, mb)); const ft = box(0.16, 0.08, 0.28, mh, -0.04); ft.position.set(0, -0.4, 0.06); kn.add(ft); return [hp, kn];
    };
    [this.lLeg, this.lShin] = mkLeg(1); [this.rLeg, this.rShin] = mkLeg(-1);
    this.gun = new THREE.Group(); this.rFore.add(this.gun); this.gun.position.set(0, -0.3, 0.05);
    this.tool = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.9), new THREE.MeshStandardMaterial({ color: 0x555b66, metalness: 0.6 }));
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.36, 0.1), new THREE.MeshStandardMaterial({ color: o.accent, metalness: 0.3 })); head.position.z = 0.42; this.tool.add(head);
    this.tool.position.set(0, -0.3, 0.3); this.rFore.add(this.tool);
    this.glider = new THREE.Group();
    const wing = new THREE.Mesh(new THREE.ConeGeometry(2.4, 0.6, 3, 1, true), new THREE.MeshStandardMaterial({ color: o.accent, side: THREE.DoubleSide, roughness: 0.5 }));
    wing.scale.set(1, 1, 0.5); wing.rotation.x = Math.PI; wing.position.y = 2.6; this.glider.add(wing); this.glider.visible = false; this.root.add(this.glider);
    for (const k of ['lA', 'rA', 'lF', 'rF', 'lL', 'rL', 'lS', 'rS', 'sp', 'hy', 'hd', 'gx', 'tw']) this.a[k] = 0;
  }
  setWeapon(cls: string | null, color = '#cccccc') {
    this.gun.clear(); this.tool.visible = cls === 'tool';
    if (!cls || cls === 'tool') return;
    const len = { AR: 0.8, Shotgun: 0.85, SMG: 0.5, Sniper: 1.2, Pistol: 0.3 }[cls] || 0.6;
    const m = new THREE.MeshStandardMaterial({ color: 0x2b2f36, metalness: 0.5, roughness: 0.4 }), r = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.25 });
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, len), m); b.position.z = len / 2 - 0.1; this.gun.add(b);
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.05, len * 0.4), r); s.position.set(0, 0.09, len * 0.35); this.gun.add(s);
    if (cls === 'Sniper') { const sc = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.3), m); sc.rotation.x = Math.PI / 2; sc.position.set(0, 0.14, 0.4); this.gun.add(sc); }
    const g = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.16, 0.08), m); g.position.set(0, -0.12, 0); this.gun.add(g);
  }
  /** Drive the rig. speed in m/s, aimPitch radians. */
  update(dt: number, anim: Anim, upper: Upper, speed: number, aimPitch: number, upperT: number) {
    const A = this.a; const T: Record<string, number> = { lA: 0.1, rA: 0.1, lF: -0.2, rF: -0.2, lL: 0, rL: 0, lS: 0, rS: 0, sp: 0, hy: 0.95, hd: 0, gx: 0, tw: 0 };
    const cyc = anim === 'sprint' ? 11 : anim === 'run' ? 9 : anim === 'crouchwalk' ? 6 : 7;
    if (['walk', 'run', 'sprint', 'crouchwalk'].includes(anim)) this.phase += dt * cyc * Math.min(1.4, 0.5 + speed / 7);
    const s = Math.sin(this.phase), c = Math.cos(this.phase);
    const amp = anim === 'sprint' ? 1.05 : anim === 'run' ? 0.8 : anim === 'walk' ? 0.45 : 0.4;
    switch (anim) {
      case 'idle': T.lA = 0.08 + Math.sin(performance.now() / 700) * 0.03; T.rA = T.lA; break;
      case 'walk': case 'run': case 'sprint':
        T.lL = s * amp; T.rL = -s * amp; T.lS = -Math.max(0, -c) * amp * 1.3; T.rS = -Math.max(0, c) * amp * 1.3;
        T.lA = -s * amp * 0.8; T.rA = s * amp * 0.8; T.lF = -0.4 - amp * 0.4; T.rF = T.lF; T.sp = anim === 'sprint' ? 0.32 : 0.1; T.hy = 0.95 + Math.abs(c) * 0.05; break;
      case 'crouch': case 'crouchwalk':
        T.lL = -1.1 + s * 0.35; T.rL = -1.1 - s * 0.35; T.lS = -1.5 - Math.max(0, c) * 0.3; T.rS = -1.5 - Math.max(0, -c) * 0.3; T.hy = 0.55; T.sp = 0.35; break;
      case 'slide': T.lL = -1.5; T.rL = -0.6; T.lS = -0.3; T.rS = -1.8; T.hy = 0.42; T.sp = -0.55; T.lA = -1.2; T.rA = -0.4; break;
      case 'jump': T.lL = -0.9; T.rL = 0.2; T.lS = -1.4; T.rS = -0.3; T.lA = -2.4; T.rA = -0.6; break;
      case 'fall': T.lL = -0.4 + Math.sin(performance.now() / 120) * 0.2; T.rL = 0.2; T.lS = -0.8; T.rS = -0.5; T.lA = -2.6; T.rA = -2.2; break;
      case 'skydive': T.sp = 1.3; T.lA = -2.6; T.rA = -2.6; T.lL = 0.4; T.rL = 0.4; T.lS = -0.6; T.rS = -0.6; break;
      case 'glide': T.lA = -3; T.rA = -3; T.lF = 0; T.rF = 0; T.lL = -0.3; T.rL = 0.2; T.lS = -0.6; T.rS = -0.4; break;
      case 'land': T.lL = -0.9; T.rL = -0.9; T.lS = -1.4; T.rS = -1.4; T.hy = 0.7; T.sp = 0.3; break;
      case 'dead': T.sp = -1.4; T.hy = 0.3; break;
    }
    if (this.land > 0) { this.land -= dt; T.hy -= this.land * 0.6; T.lS -= this.land * 1.5; T.rS -= this.land * 1.5; T.lL -= this.land; T.rL -= this.land; }
    const gliding = anim === 'glide' || anim === 'skydive';
    if (!gliding && anim !== 'dead') {
      if (upper === 'aim' || upper === 'shoot') { T.rA = -1.45 - aimPitch; T.rF = 0; T.lA = -1.35 - aimPitch; T.lF = -0.5; T.tw = 0.35; T.gx = 0; }
      if (upper === 'shoot') this.kick = Math.max(this.kick, 0.25);
      if (upper === 'reload') { T.rA = -0.9; T.rF = -0.5; T.lA = -0.6 - Math.sin(upperT * 9) * 0.5; T.lF = -1.4; T.gx = 0.6; }
      if (upper === 'build') { T.rA = -1.9 - aimPitch; T.rF = -0.3; T.lA = -0.9; T.lF = -1.1; }
      if (upper === 'harvest') { const w = Math.sin(Math.min(1, upperT * 2.6) * Math.PI); T.rA = -2.6 + w * 2.2; T.rF = -0.6; T.lA = -1.2; T.lF = -0.8; T.tw = -0.4 + w * 0.7; }
      if (upper === 'heal') { T.rA = -1.3; T.rF = -1.6; T.lA = -1.1; T.lF = -1.7; T.hd = 0.3; }
      if (upper === 'none' && this.gun.children.length && !['sprint'].includes(anim)) { T.rA = Math.min(T.rA, -0.5); T.rF = -0.9; T.gx = 0.9; }
    }
    this.kick = Math.max(0, this.kick - dt * 3);
    const k = 14;
    for (const key in T) A[key] = damp(A[key], T[key], key === 'hy' ? 10 : k, dt);
    this.lArm.rotation.x = A.lA; this.rArm.rotation.x = A.rA - this.kick; this.lFore.rotation.x = A.lF; this.rFore.rotation.x = A.rF;
    this.lArm.rotation.z = 0.08; this.rArm.rotation.z = -0.08;
    this.lLeg.rotation.x = A.lL; this.rLeg.rotation.x = A.rL; this.lShin.rotation.x = -A.lS; this.rShin.rotation.x = -A.rS;
    this.spine.rotation.x = A.sp; this.spine.rotation.y = A.tw; this.hips.position.y = A.hy; this.head.rotation.x = A.hd - A.sp * 0.6 + (upper === 'aim' || upper === 'shoot' ? aimPitch * 0.6 : 0);
    const aiming = upper === 'aim' || upper === 'shoot';
    this.gun.rotation.x = -(A.rA - this.kick) - A.rF - A.sp - (aiming ? aimPitch : 0) + A.gx * 0.4;
    this.glider.visible = anim === 'glide';
    if (anim === 'dead') this.root.rotation.z = damp(this.root.rotation.z, 1.5, 6, dt); else this.root.rotation.z = 0;
  }
}
