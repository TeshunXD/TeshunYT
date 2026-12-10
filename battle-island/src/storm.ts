// Shrinking storm: phases of wait -> shrink, rising damage, a visible wall and audio.
import * as THREE from 'three';
import { ctx } from './ctx';

const PHASES = [
  { wait: 50, shrink: 45, r: 380, dmg: 1 }, { wait: 40, shrink: 40, r: 240, dmg: 2 }, { wait: 35, shrink: 35, r: 140, dmg: 5 },
  { wait: 30, shrink: 30, r: 70, dmg: 8 }, { wait: 25, shrink: 25, r: 30, dmg: 10 }, { wait: 15, shrink: 25, r: 0, dmg: 15 },
];
export const storm = {
  cx: 0, cz: 0, r: 650, fromX: 0, fromZ: 0, fromR: 650, toX: 0, toZ: 0, toR: 380,
  phase: 0, state: 'wait' as 'wait' | 'shrink' | 'done', t: 0, dmg: 1, mesh: null as THREE.Mesh | null, ring: null as THREE.Mesh | null, tex: null as THREE.Texture | null,
  init() {
    const c = document.createElement('canvas'); c.width = 64; c.height = 256; const g = c.getContext('2d')!;
    const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, 'rgba(150,70,255,0)'); gr.addColorStop(0.3, 'rgba(150,70,255,0.45)'); gr.addColorStop(1, 'rgba(110,40,220,0.75)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 256); for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(230,200,255,${Math.random() * 0.25})`; g.fillRect(Math.random() * 64, Math.random() * 256, 2, 30 + Math.random() * 60); }
    this.tex = new THREE.CanvasTexture(c); this.tex.wrapS = THREE.RepeatWrapping; this.tex.repeat.set(30, 1);
    this.mesh = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 400, 96, 1, true), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, side: THREE.DoubleSide, depthWrite: false, fog: false }));
    this.mesh.position.y = 150; this.mesh.renderOrder = 2; ctx.scene.add(this.mesh);
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.995, 1, 128), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, side: THREE.DoubleSide, fog: false }));
    this.ring.rotation.x = -Math.PI / 2; this.ring.position.y = 1; ctx.scene.add(this.ring);
  },
  reset() {
    this.phase = 0; this.state = 'wait'; this.t = 0; this.cx = this.cz = 0; this.r = 650;
    this.pickNext();
  },
  pickNext() {
    const P = PHASES[this.phase]; this.fromX = this.cx; this.fromZ = this.cz; this.fromR = this.r; this.toR = P.r; this.dmg = P.dmg;
    const a = Math.random() * Math.PI * 2, d = Math.random() * Math.max(0, this.r - P.r) * 0.8;
    this.toX = this.cx + Math.cos(a) * d; this.toZ = this.cz + Math.sin(a) * d;
    const m = Math.hypot(this.toX, this.toZ); if (m + P.r > 520) { this.toX *= (520 - P.r) / m; this.toZ *= (520 - P.r) / m; }
  },
  update(dt: number) {
    if (this.state === 'done') return;
    const P = PHASES[this.phase]; this.t += dt;
    if (this.state === 'wait' && this.t >= P.wait) { this.state = 'shrink'; this.t = 0; ctx.feed('The storm is closing in', 'storm'); }
    else if (this.state === 'shrink') {
      const k = Math.min(1, this.t / P.shrink);
      this.cx = this.fromX + (this.toX - this.fromX) * k; this.cz = this.fromZ + (this.toZ - this.fromZ) * k; this.r = this.fromR + (this.toR - this.fromR) * k;
      if (k >= 1) { this.phase++; this.t = 0; if (this.phase >= PHASES.length) { this.state = 'done'; this.phase = PHASES.length - 1; } else { this.state = 'wait'; this.pickNext(); } }
    }
  },
  render(time: number) {
    if (!this.mesh || !this.ring || !this.tex) return;
    const r = Math.max(0.5, this.r); this.mesh.scale.set(r, 1, r); this.mesh.position.x = this.cx; this.mesh.position.z = this.cz;
    this.tex.offset.x = time * 0.01; this.tex.offset.y = Math.sin(time * 0.3) * 0.02;
    this.ring.scale.setScalar(Math.max(0.5, this.toR)); this.ring.position.set(this.toX, 40, this.toZ);
  },
  outside(x: number, z: number) { return Math.hypot(x - this.cx, z - this.cz) > this.r; },
  timeLeft() { const P = PHASES[this.phase]; return Math.max(0, (this.state === 'wait' ? P.wait : P.shrink) - this.t); },
};
