// Fully synthesized audio: ambient ocean bed per biome, spatial creature calls, and UI/gameplay effects.
import * as THREE from 'three';

let ac: AudioContext | null = null, master: GainNode, music: GainNode, sfxG: GainNode, amb: GainNode;
let noiseBuf: AudioBuffer, ambLP: BiquadFilterNode, drone: OscillatorNode[] = [], droneG: GainNode, humO: OscillatorNode, humG: GainNode;
const vol = { master: 0.8, sfx: 0.9, amb: 0.7 };

function noise(sec = 2) { const b = ac!.createBuffer(1, ac!.sampleRate * sec, ac!.sampleRate); const d = b.getChannelData(0); let last = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } return b; }
function whiteBuf() { const b = ac!.createBuffer(1, ac!.sampleRate, ac!.sampleRate); const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; }
let white: AudioBuffer;

export const audio = {
  ready: false,
  start() {
    if (ac) { ac.resume(); return; }
    try { ac = new AudioContext(); } catch { return; }
    master = ac.createGain(); master.connect(ac.destination);
    sfxG = ac.createGain(); sfxG.connect(master); amb = ac.createGain(); amb.connect(master); music = ac.createGain(); music.connect(master);
    noiseBuf = noise(4); white = whiteBuf();
    const src = ac.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    ambLP = ac.createBiquadFilter(); ambLP.type = 'lowpass'; ambLP.frequency.value = 500; src.connect(ambLP); ambLP.connect(amb); src.start();
    droneG = ac.createGain(); droneG.gain.value = 0.05; droneG.connect(amb);
    for (const f of [55, 82.4, 110]) { const o = ac.createOscillator(); o.type = 'sine'; o.frequency.value = f; const g = ac.createGain(); g.gain.value = 0.33; o.connect(g); g.connect(droneG); o.start(); drone.push(o); }
    humO = ac.createOscillator(); humO.type = 'sawtooth'; humO.frequency.value = 60; humG = ac.createGain(); humG.gain.value = 0; const hl = ac.createBiquadFilter(); hl.type = 'lowpass'; hl.frequency.value = 300; humO.connect(hl); hl.connect(humG); humG.connect(sfxG); humO.start();
    audio.ready = true; audio.setVolumes(vol.master, vol.sfx, vol.amb);
  },
  setVolumes(m: number, s: number, a: number) { vol.master = m; vol.sfx = s; vol.amb = a; if (!ac) return; master.gain.value = m; sfxG.gain.value = s; amb.gain.value = a; },
  /** Called each frame: listener transform, ambience follows biome/depth. */
  update(cam: THREE.Camera, depth: number, biome: string, underwater: boolean) {
    if (!ac) return; const t = ac.currentTime;
    const L: any = ac.listener; const p = cam.position, f = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion), u = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    if (L.positionX) { L.positionX.setTargetAtTime(p.x, t, 0.05); L.positionY.setTargetAtTime(p.y, t, 0.05); L.positionZ.setTargetAtTime(p.z, t, 0.05); L.forwardX.setTargetAtTime(f.x, t, 0.05); L.forwardY.setTargetAtTime(f.y, t, 0.05); L.forwardZ.setTargetAtTime(f.z, t, 0.05); L.upX.setTargetAtTime(u.x, t, 0.05); L.upY.setTargetAtTime(u.y, t, 0.05); L.upZ.setTargetAtTime(u.z, t, 0.05); }
    else L.setPosition?.(p.x, p.y, p.z);
    const base: Record<string, number> = { sunlit: 82.4, kelp: 73.4, reefs: 98, crimson: 61.7, thermal: 49, caverns: 110, trench: 41.2, rim: 36.7 };
    const f0 = base[biome] || 60;
    drone.forEach((o, i) => o.frequency.setTargetAtTime(f0 * [1, 1.5, 2.01][i], t, 2));
    droneG.gain.setTargetAtTime(underwater ? 0.03 + Math.min(0.06, depth / 4000) : 0.0, t, 1);
    ambLP.frequency.setTargetAtTime(underwater ? Math.max(180, 600 - depth) : 2400, t, 0.5);
  },
  tone(freq: number, dur: number, type: OscillatorType = 'sine', gain = 0.2, slide = 0, at?: THREE.Vector3) {
    if (!ac) return; const t = ac.currentTime; const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(at ? spatial(at) : sfxG); o.start(t); o.stop(t + dur + 0.05);
  },
  burst(dur: number, freq: number, q = 1, gain = 0.3, at?: THREE.Vector3, type: BiquadFilterType = 'bandpass') {
    if (!ac) return; const t = ac.currentTime; const s = ac.createBufferSource(); s.buffer = white; const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; const g = ac.createGain();
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(f); f.connect(g); g.connect(at ? spatial(at) : sfxG); s.start(t); s.stop(t + dur + 0.05);
  },
  // gameplay sounds
  click() { audio.tone(900, 0.05, 'square', 0.05); },
  pick() { audio.tone(660, 0.08, 'triangle', 0.15); setTimeout(() => audio.tone(990, 0.1, 'triangle', 0.12), 60); },
  craft() { for (let i = 0; i < 4; i++) setTimeout(() => audio.burst(0.08, 1800 + i * 300, 6, 0.15), i * 90); setTimeout(() => audio.tone(523, 0.25, 'triangle', 0.15), 380); },
  scanTick() { audio.tone(1400 + Math.random() * 200, 0.04, 'sine', 0.05); },
  scanDone() { audio.tone(880, 0.12, 'sine', 0.15); setTimeout(() => audio.tone(1320, 0.18, 'sine', 0.15), 110); },
  hurt() { audio.tone(160, 0.25, 'sawtooth', 0.25, 0.5); audio.burst(0.2, 400, 1, 0.3); },
  bite(at?: THREE.Vector3) { audio.burst(0.18, 900, 2, 0.6, at); audio.tone(90, 0.2, 'square', 0.3, 0.6, at); },
  alarm() { audio.tone(740, 0.18, 'square', 0.08); setTimeout(() => audio.tone(740, 0.18, 'square', 0.08), 260); },
  build() { audio.burst(0.35, 600, 2, 0.3); audio.tone(220, 0.3, 'triangle', 0.15, 1.5); },
  unbuild() { audio.tone(330, 0.3, 'triangle', 0.15, 0.5); audio.burst(0.3, 500, 2, 0.2); },
  bubbles() { if (!ac) return; for (let i = 0; i < 3; i++) setTimeout(() => audio.tone(500 + Math.random() * 700, 0.06, 'sine', 0.04, 1.6), i * 50); },
  splash() { audio.burst(0.6, 1200, 0.6, 0.35, undefined, 'lowpass'); },
  knife() { audio.burst(0.1, 2500, 3, 0.2); },
  hatch() { audio.burst(0.4, 300, 1.5, 0.3); audio.tone(120, 0.4, 'triangle', 0.15, 1.3); },
  ping() { audio.tone(1500, 0.6, 'sine', 0.12, 0.98); },
  /** Long falling creature song, positioned in 3D. */
  call(kind: string, at: THREE.Vector3) {
    if (!ac) return;
    const P: Record<string, [number, number, OscillatorType, number]> = { vaultback: [180, 3, 'sine', 0.5], hollowmaw: [70, 1.8, 'sawtooth', 0.35], gloomwhisper: [240, 2.4, 'triangle', 0.3], razorwake: [520, 0.5, 'square', 0.12], frondlurker: [300, 0.6, 'sawtooth', 0.1], cinderray: [130, 1.2, 'triangle', 0.25], cragscuttle: [900, 0.25, 'square', 0.08], spinebar: [420, 0.4, 'triangle', 0.1] };
    const p = P[kind]; if (!p) return; audio.tone(p[0], p[1], p[2], p[3], 0.55, at);
    if (kind === 'hollowmaw') for (let i = 1; i < 5; i++) setTimeout(() => audio.burst(0.05, 3000, 8, 0.25, at), i * 120);
  },
  hum(k: number, pitch = 60) { if (!ac) return; humG.gain.setTargetAtTime(k * 0.08, ac.currentTime, 0.1); humO.frequency.setTargetAtTime(pitch + k * 40, ac.currentTime, 0.2); },
  chord(notes: number[], dur = 4) { notes.forEach((n, i) => setTimeout(() => audio.tone(n, dur, 'sine', 0.08), i * 250)); },
};
function spatial(at: THREE.Vector3) {
  const p = ac!.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 6; p.maxDistance = 400; p.rolloffFactor = 1.2;
  if (p.positionX) { p.positionX.value = at.x; p.positionY.value = at.y; p.positionZ.value = at.z; } else (p as any).setPosition(at.x, at.y, at.z);
  p.connect(sfxG); return p;
}
