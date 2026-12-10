// Fully synthesized Web Audio: weapons, footsteps, building, UI, ambience, storm, music, stingers.
import { settings } from './settings';

let ac: AudioContext | null = null, master: GainNode, music: GainNode, sfx: GainNode, noiseBuf: AudioBuffer;
let windG: GainNode, stormG: GainNode, musicTimer = 0, musicOn = false, step = 0;
const listener = { x: 0, y: 0, z: 0 };

export function initAudio() {
  if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
  try { ac = new AudioContext(); } catch { return; }
  master = ac.createGain(); master.connect(ac.destination);
  music = ac.createGain(); music.connect(master); sfx = ac.createGain(); sfx.connect(master);
  applyVolumes();
  noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const loopNoise = (freq: number, q: number) => { const s = ac!.createBufferSource(); s.buffer = noiseBuf; s.loop = true; const f = ac!.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq; f.Q.value = q; const g = ac!.createGain(); g.gain.value = 0; s.connect(f).connect(g).connect(sfx); s.start(); return g; };
  windG = loopNoise(420, 0.7); stormG = loopNoise(180, 4);
}
export function applyVolumes() { if (!ac) return; master.gain.value = settings.master; music.gain.value = settings.music * 0.5; sfx.gain.value = settings.sfx; }
export function setListener(x: number, y: number, z: number) { listener.x = x; listener.y = y; listener.z = z; }
export function ambience(wind: number, storm: number) { if (!ac) return; windG.gain.setTargetAtTime(wind * 0.06, ac.currentTime, 0.5); stormG.gain.setTargetAtTime(storm * 0.35, ac.currentTime, 0.3); }

function att(pos?: { x: number; y: number; z: number }, range = 120) {
  if (!pos) return [1, 0];
  const dx = pos.x - listener.x, dz = pos.z - listener.z, d = Math.hypot(dx, dz, pos.y - listener.y);
  return [Math.max(0, 1 - d / range) ** 1.6, Math.max(-1, Math.min(1, dx / (d + 4)))];
}
function out(vol: number, pan: number) { const g = ac!.createGain(); g.gain.value = vol; const p = ac!.createStereoPanner(); p.pan.value = pan; g.connect(p).connect(sfx); return g; }
function noise(dst: AudioNode, t: number, dur: number, f0: number, f1: number, type: BiquadFilterType = 'lowpass', vol = 1) {
  const s = ac!.createBufferSource(); s.buffer = noiseBuf; s.playbackRate.value = 0.8 + Math.random() * 0.4;
  const f = ac!.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
  const g = ac!.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f).connect(g).connect(dst); s.start(t, Math.random()); s.stop(t + dur + 0.05);
}
function tone(dst: AudioNode, t: number, dur: number, f0: number, f1: number, type: OscillatorType = 'sine', vol = 0.5) {
  const o = ac!.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = ac!.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); o.connect(g).connect(dst); o.start(t); o.stop(t + dur + 0.05);
}
const GUN: Record<string, [number, number, number, number]> = { ar: [2600, 300, 0.16, 0.9], smg: [3200, 500, 0.1, 0.7], pistol: [2800, 400, 0.13, 0.8], shotgun: [1500, 120, 0.35, 1.2], sniper: [2000, 90, 0.6, 1.3] };

export function play(name: string, pos?: { x: number; y: number; z: number }, extra = 0) {
  if (!ac || ac.state !== 'running') return;
  const t = ac.currentTime;
  if (GUN[name]) {
    const [v, pan] = att(pos, name === 'sniper' ? 400 : 180); if (v < 0.01) return;
    const [f0, f1, dur, vol] = GUN[name], o = out(v * vol, pan);
    noise(o, t, dur, f0, f1, 'lowpass', 1); tone(o, t, dur * 0.6, 160, 40, 'triangle', 0.6);
    if (name === 'sniper' || name === 'shotgun') noise(o, t + 0.02, dur * 1.8, 600, 80, 'lowpass', 0.4);
    return;
  }
  const [v, pan] = att(pos, 60); if (v < 0.01) return; const o = out(v, pan);
  switch (name) {
    case 'step': noise(o, t, 0.07, 900 + extra * 600, 200, 'bandpass', 0.35); break;
    case 'jump': noise(o, t, 0.12, 700, 200, 'lowpass', 0.3); break;
    case 'land': noise(o, t, 0.18, 500, 60, 'lowpass', 0.8); break;
    case 'reload': tone(o, t, 0.05, 1800, 1200, 'square', 0.15); tone(o, t + 0.18, 0.06, 1400, 900, 'square', 0.15); noise(o, t + 0.3, 0.08, 3000, 800, 'highpass', 0.3); break;
    case 'dry': tone(o, t, 0.04, 2400, 2000, 'square', 0.12); break;
    case 'build': tone(o, t, 0.12, 220, 90, 'triangle', 0.6); noise(o, t, 0.12, 1800, 300, 'lowpass', 0.5); break;
    case 'edit': tone(o, t, 0.08, 660, 880, 'triangle', 0.3); break;
    case 'break': noise(o, t, 0.5, 2200, 100, 'lowpass', 1); tone(o, t, 0.3, 120, 40, 'sawtooth', 0.3); break;
    case 'harvest': tone(o, t, 0.08, 300 + extra * 200, 150, 'square', 0.25); noise(o, t, 0.1, 2500, 600, 'bandpass', 0.6); break;
    case 'hit': tone(o, t, 0.06, 1500, 1100, 'sine', 0.35); break;
    case 'head': tone(o, t, 0.1, 2200, 2600, 'sine', 0.4); tone(o, t + 0.05, 0.1, 3300, 3000, 'sine', 0.25); break;
    case 'shieldhit': tone(o, t, 0.08, 900, 1400, 'triangle', 0.3); break;
    case 'hurt': tone(o, t, 0.15, 220, 110, 'sawtooth', 0.25); break;
    case 'elim': [523, 659, 784].forEach((f, i) => tone(o, t + i * 0.06, 0.25, f, f, 'triangle', 0.25)); break;
    case 'pickup': tone(o, t, 0.08, 880, 1320, 'sine', 0.3); break;
    case 'chest': [784, 988, 1175, 1568].forEach((f, i) => tone(o, t + i * 0.07, 0.35, f, f, 'sine', 0.2)); break;
    case 'heal': tone(o, t, 0.4, 500, 900, 'sine', 0.25); break;
    case 'ui': tone(o, t, 0.05, 1200, 1500, 'sine', 0.2); break;
    case 'uiok': tone(o, t, 0.08, 900, 1400, 'triangle', 0.3); break;
    case 'glide': noise(o, t, 0.6, 900, 300, 'bandpass', 0.6); break;
    case 'storm': tone(o, t, 1.2, 90, 50, 'sawtooth', 0.4); noise(o, t, 1.2, 300, 80, 'lowpass', 0.6); break;
    case 'victory': [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(o, t + i * 0.14, 0.5, f, f, 'triangle', 0.35)); break;
    case 'defeat': [392, 349, 311, 262].forEach((f, i) => tone(o, t + i * 0.22, 0.6, f, f * 0.98, 'triangle', 0.3)); break;
  }
}

// Procedural music: a looping chord pad with a soft arpeggio. Two moods: menu and match.
const CH = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]];
const mtof = (m: number) => 440 * 2 ** ((m - 69) / 12);
export function startMusic(mood: 'menu' | 'match') {
  if (!ac) return; musicOn = true; step = 0; clearInterval(musicTimer);
  const bpm = mood === 'menu' ? 92 : 112, beat = 60 / bpm / 2;
  musicTimer = window.setInterval(() => {
    if (!ac || !musicOn) return; const t = ac.currentTime + 0.05, ch = CH[Math.floor(step / 8) % 4];
    if (step % 8 === 0) for (const n of ch) { const o = ac.createOscillator(), g = ac.createGain(), f = ac.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.value = mtof(n - 12); f.type = 'lowpass'; f.frequency.value = 900; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05, t + 0.3); g.gain.linearRampToValueAtTime(0, t + beat * 8); o.connect(f).connect(g).connect(music); o.start(t); o.stop(t + beat * 8 + 0.1); }
    const n = ch[[0, 1, 2, 1, 0, 2, 1, 2][step % 8]] + (mood === 'match' ? 12 : 12);
    tone(music, t, beat * 1.6, mtof(n), mtof(n), 'triangle', 0.07);
    if (mood === 'match' && step % 2 === 0) noise(music, t, 0.05, 6000, 3000, 'highpass', 0.08);
    if (step % 4 === 0) tone(music, t, 0.2, mtof(ch[0] - 24), mtof(ch[0] - 24) * 0.9, 'sine', mood === 'match' ? 0.25 : 0.12);
    step++;
  }, beat * 1000);
}
export function stopMusic() { musicOn = false; clearInterval(musicTimer); }
