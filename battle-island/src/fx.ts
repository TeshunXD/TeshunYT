// Pooled visual effects: particles (one InstancedMesh), tracers, muzzle flashes, damage numbers.
import * as THREE from 'three';

const MAXP = 600;
let scene: THREE.Scene, inst: THREE.InstancedMesh, tracerGeo: THREE.BufferGeometry, tracerLines: THREE.LineSegments;
const P: { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; s: number; g: number; c: THREE.Color }[] = [];
const tracers: { a: THREE.Vector3; b: THREE.Vector3; life: number }[] = [];
const flashes: { l: THREE.PointLight; m: THREE.Mesh; life: number }[] = [];
const dummy = new THREE.Object3D();
let numLayer: HTMLElement;
const nums: { el: HTMLElement; p: THREE.Vector3; life: number }[] = [];
let camRef: THREE.Camera;

export const fx = {
  init(s: THREE.Scene, cam: THREE.Camera) {
    scene = s; camRef = cam;
    inst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ vertexColors: false }), MAXP);
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage); inst.frustumCulled = false; inst.count = 0;
    inst.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAXP * 3), 3);
    scene.add(inst);
    tracerGeo = new THREE.BufferGeometry(); tracerGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(200 * 6), 3));
    tracerLines = new THREE.LineSegments(tracerGeo, new THREE.LineBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.85 }));
    tracerLines.frustumCulled = false; scene.add(tracerLines);
    for (let i = 0; i < 4; i++) {
      const l = new THREE.PointLight(0xffc266, 0, 12); const m = new THREE.Mesh(new THREE.SphereGeometry(0.18, 6, 4), new THREE.MeshBasicMaterial({ color: 0xfff1b0 }));
      m.visible = false; scene.add(l, m); flashes.push({ l, m, life: 0 });
    }
    numLayer = document.getElementById('nums')!;
  },
  burst(x: number, y: number, z: number, color: number, n: number, speed: number, size = 0.12, grav = 9, life = 0.6) {
    const c = new THREE.Color(color);
    for (let i = 0; i < n && P.length < MAXP; i++) {
      const a = Math.random() * Math.PI * 2, u = Math.random() * 2 - 1, r = Math.sqrt(1 - u * u), s = speed * (0.4 + Math.random() * 0.6);
      P.push({ x, y, z, vx: Math.cos(a) * r * s, vy: u * s + speed * 0.3, vz: Math.sin(a) * r * s, life: life * (0.6 + Math.random() * 0.4), max: life, s: size * (0.6 + Math.random() * 0.8), g: grav, c });
    }
  },
  impact(x: number, y: number, z: number, flesh: boolean) { this.burst(x, y, z, flesh ? 0x7af7ff : 0xd8c9a8, flesh ? 8 : 6, flesh ? 3 : 4, 0.07, 6, 0.35); },
  debris(x: number, y: number, z: number, color: number) { this.burst(x, y, z, color, 40, 7, 0.3, 14, 1.1); },
  elim(x: number, y: number, z: number, color: number) { this.burst(x, y + 1, z, color, 70, 6, 0.16, -2, 1.4); this.burst(x, y + 1, z, 0xffffff, 30, 9, 0.08, 0, 0.6); },
  tracer(a: THREE.Vector3, b: THREE.Vector3) { if (tracers.length < 200) tracers.push({ a: a.clone(), b: b.clone(), life: 0.06 }); },
  flash(p: THREE.Vector3) { const f = flashes.find(f => f.life <= 0) || flashes[0]; f.life = 0.05; f.l.position.copy(p); f.m.position.copy(p); f.l.intensity = 30; f.m.visible = true; },
  number(p: THREE.Vector3, v: number, shield: boolean, head: boolean) {
    const el = document.createElement('div'); el.className = 'dmg' + (shield ? ' sh' : '') + (head ? ' hd' : ''); el.textContent = String(Math.round(v));
    numLayer.appendChild(el); nums.push({ el, p: p.clone(), life: 0.9 });
  },
  update(dt: number) {
    let n = 0;
    for (let i = P.length - 1; i >= 0; i--) {
      const p = P[i]; p.life -= dt; if (p.life <= 0) { P.splice(i, 1); continue; }
      p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const s = p.s * Math.min(1, (p.life / p.max) * 2);
      dummy.position.set(p.x, p.y, p.z); dummy.scale.setScalar(s); dummy.rotation.set(p.life * 7, p.life * 5, 0); dummy.updateMatrix();
      inst.setMatrixAt(n, dummy.matrix); inst.setColorAt(n, p.c); n++;
    }
    inst.count = n; inst.instanceMatrix.needsUpdate = true; if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    const arr = tracerGeo.attributes.position.array as Float32Array; let t = 0;
    for (let i = tracers.length - 1; i >= 0; i--) { const tr = tracers[i]; tr.life -= dt; if (tr.life <= 0) tracers.splice(i, 1); }
    for (const tr of tracers) { arr.set([tr.a.x, tr.a.y, tr.a.z, tr.b.x, tr.b.y, tr.b.z], t * 6); t++; }
    tracerGeo.setDrawRange(0, t * 2); tracerGeo.attributes.position.needsUpdate = true;
    for (const f of flashes) { if (f.life > 0) { f.life -= dt; if (f.life <= 0) { f.l.intensity = 0; f.m.visible = false; } } }
    const W = innerWidth, H = innerHeight, v = new THREE.Vector3();
    for (let i = nums.length - 1; i >= 0; i--) {
      const d = nums[i]; d.life -= dt; d.p.y += dt * 1.2;
      if (d.life <= 0) { d.el.remove(); nums.splice(i, 1); continue; }
      v.copy(d.p).project(camRef);
      if (v.z > 1) { d.el.style.opacity = '0'; continue; }
      d.el.style.transform = `translate(${(v.x * 0.5 + 0.5) * W}px,${(-v.y * 0.5 + 0.5) * H}px)`; d.el.style.opacity = String(Math.min(1, d.life * 2));
    }
  },
  clear() { P.length = 0; tracers.length = 0; for (const d of nums) d.el.remove(); nums.length = 0; },
};
