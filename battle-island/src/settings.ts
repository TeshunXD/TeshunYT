// Persistent settings (localStorage, fails soft) and career stats.
export type Action = 'jump' | 'crouch' | 'interact' | 'reload' | 'build' | 'prev' | 'next' | 'aim' | 'fire' | 'edit' | 'pause' | 'sprint' | 'up' | 'down' | 'left' | 'right';
export const ACTIONS: { id: Action; label: string }[] = [
  { id: 'jump', label: 'Jump' }, { id: 'crouch', label: 'Crouch / slide' }, { id: 'interact', label: 'Interact / reload' },
  { id: 'build', label: 'Build mode' }, { id: 'prev', label: 'Previous slot / rotate piece' }, { id: 'next', label: 'Next slot / reset edit' },
  { id: 'aim', label: 'Aim' }, { id: 'fire', label: 'Fire / place' }, { id: 'edit', label: 'Edit piece' }, { id: 'pause', label: 'Pause' },
  { id: 'sprint', label: 'Sprint' }, { id: 'up', label: 'Wall / use heal' }, { id: 'down', label: 'Roof / drop item' },
  { id: 'left', label: 'Floor' }, { id: 'right', label: 'Ramp' },
];
export const DEFAULT_PAD: Record<Action, number> = {
  jump: 0, crouch: 1, interact: 2, reload: 2, build: 3, prev: 4, next: 5, aim: 6, fire: 7, edit: 8, pause: 9, sprint: 10, up: 12, down: 13, left: 14, right: 15,
};
export const settings = {
  mouseSens: 1, padSensX: 1, padSensY: 0.75, deadzone: 0.15, invertY: false, vibration: true, aimAssist: true,
  rightStickClick: 'crouch' as 'crouch' | 'sprint' | 'edit',
  master: 0.8, music: 0.45, sfx: 0.9, quality: 1, outfit: 0,
  pad: { ...DEFAULT_PAD } as Record<Action, number>,
};
export const career = { matches: 0, wins: 0, elims: 0, damage: 0, bestPlace: 99, timeAlive: 0 };
try {
  const s = JSON.parse(localStorage.getItem('obi.settings') || 'null'); if (s) Object.assign(settings, s, { pad: { ...DEFAULT_PAD, ...(s.pad || {}) } });
  const c = JSON.parse(localStorage.getItem('obi.career') || 'null'); if (c) Object.assign(career, c);
} catch { /* storage unavailable */ }
export function save() { try { localStorage.setItem('obi.settings', JSON.stringify(settings)); localStorage.setItem('obi.career', JSON.stringify(career)); } catch { /* ignore */ } }
