// Shared runtime context so systems can reach each other without import cycles.
import type * as THREE from 'three';
import type { Fighter } from './fighter';
export const ctx = {
  scene: null as unknown as THREE.Scene,
  camera: null as unknown as THREE.PerspectiveCamera,
  fighters: [] as Fighter[],
  player: null as Fighter | null,
  time: 0,
  feed: (_t: string, _cls?: string) => {},
  toast: (_t: string) => {},
  onElim: (_victim: Fighter, _killer: Fighter | null) => {},
  hitMarker: (_head: boolean, _kill: boolean) => {},
  playerHurt: (_fromX: number, _fromZ: number) => {},
};
