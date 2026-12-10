// Shared game context. Systems register themselves here so they can reach each other without import cycles.
import * as THREE from 'three';

export const U = { time: { value: 0 }, caus: { value: 1 }, sunDir: { value: new THREE.Vector3(0.3, 1, 0.2).normalize() } };

export const G: any = {
  scene: null as THREE.Scene | null,
  camera: null as THREE.PerspectiveCamera | null,
  renderer: null as THREE.WebGLRenderer | null,
  time: 0, // seconds since game start (sim time)
  day: 0.3, // 0..1 time of day; 0.25 = sunrise, 0.5 = noon
  player: null, inv: null, base: null, veh: null, ents: null, crit: null, audio: null, ui: null, story: null, input: null, settings: null,
  flags: {} as Record<string, any>,
  toast: (_msg: string, _kind?: string) => {},
};
export const DAY_LEN = 20 * 60; // seconds per full day
