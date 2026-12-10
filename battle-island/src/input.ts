// Unified input: keyboard + mouse and the browser Gamepad API (standard mapping).
// Produces analog move/look values and per-action down / pressed (edge) state each frame.
import { settings, type Action } from './settings';

export type Device = 'kbm' | 'pad';
export const input = {
  moveX: 0, moveY: 0, lookX: 0, lookY: 0,
  down: {} as Record<string, boolean>, pressed: {} as Record<string, boolean>,
  device: 'kbm' as Device, padStyle: 'xbox' as 'xbox' | 'ps', padConnected: false, padName: '',
  slotPressed: -1, wheel: 0, pointerLocked: false,
  onPadChange: (() => {}) as (connected: boolean, name: string) => void,
  capture: null as null | ((btn: number) => void), // button-remap capture
  lastPad: null as Gamepad | null,
};
const keys = new Set<string>(), keysPrev = new Set<string>();
let mouseDX = 0, mouseDY = 0, mouseL = false, mouseR = false, dragging = false;
const prevPad: boolean[] = [];
const prevAct: Record<string, boolean> = {};

const KB: Record<string, string[]> = {
  jump: ['Space'], crouch: ['ControlLeft', 'KeyC'], interact: ['KeyE'], reload: ['KeyR'], build: ['KeyQ'], edit: ['KeyG'],
  pause: ['Escape', 'KeyP'], sprint: ['ShiftLeft'], prev: ['KeyZ'], next: ['KeyT'],
  up: ['F1'], left: ['F2'], right: ['F3'], down: ['F4'], heal: ['KeyH'], drop: ['KeyX'],
};
export const KEYNAME: Record<string, string> = { jump: 'Space', crouch: 'Ctrl', interact: 'E', reload: 'R', build: 'Q', edit: 'G', pause: 'Esc', sprint: 'Shift', prev: 'Z', next: 'T', fire: 'LMB', aim: 'RMB', up: 'F1', left: 'F2', right: 'F3', down: 'F4', heal: 'H', drop: 'X' };

export function initInput(canvas: HTMLCanvasElement) {
  addEventListener('keydown', e => {
    if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
    keys.add(e.code); input.device = 'kbm';
    if (e.code.startsWith('Digit')) { const n = +e.code.slice(5); if (n >= 1 && n <= 6) input.slotPressed = n - 1; }
    if (['Space', 'Tab', 'F1', 'F2', 'F3', 'F4', 'ControlLeft'].includes(e.code) && document.body.classList.contains('ingame')) e.preventDefault();
  });
  addEventListener('keyup', e => keys.delete(e.code));
  addEventListener('blur', () => { keys.clear(); mouseL = mouseR = false; });
  canvas.addEventListener('mousedown', e => {
    input.device = 'kbm';
    if (!document.body.classList.contains('ingame')) return;
    if (!input.pointerLocked) { try { const p: any = canvas.requestPointerLock(); p?.catch?.(() => {}); } catch { /* sandboxed: fall back to drag look */ } }
    if (e.button === 0) mouseL = true; if (e.button === 2) mouseR = true; dragging = true;
  });
  addEventListener('mouseup', e => { if (e.button === 0) mouseL = false; if (e.button === 2) mouseR = false; dragging = false; });
  addEventListener('mousemove', e => { if (input.pointerLocked || dragging) { mouseDX += e.movementX; mouseDY += e.movementY; } });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('wheel', e => { if (document.body.classList.contains('ingame')) input.wheel += Math.sign(e.deltaY); }, { passive: true });
  document.addEventListener('pointerlockchange', () => { input.pointerLocked = document.pointerLockElement === canvas; });
  addEventListener('gamepadconnected', (e: any) => { setPad(e.gamepad); });
  addEventListener('gamepaddisconnected', () => { input.padConnected = false; input.onPadChange(false, ''); });
}
function setPad(gp: Gamepad) {
  input.padConnected = true; input.padName = gp.id;
  input.padStyle = /xbox|xinput|045e/i.test(gp.id) ? 'xbox' : /054c|playstation|dualsense|dualshock|wireless controller/i.test(gp.id) ? 'ps' : 'xbox';
  input.onPadChange(true, gp.id);
}
export function getPad(): Gamepad | null {
  let pads: (Gamepad | null)[] = [];
  try { pads = navigator.getGamepads ? Array.from(navigator.getGamepads()) : []; } catch { return null; }
  const gp = pads.find(p => p && p.connected) || null;
  if (gp && !input.padConnected) setPad(gp);
  if (!gp && input.padConnected) { input.padConnected = false; input.onPadChange(false, ''); }
  return gp;
}
const dz = (x: number, y: number) => { // radial dead zone with rescale
  const m = Math.hypot(x, y), d = settings.deadzone; if (m < d) return [0, 0];
  const s = Math.min(1, (m - d) / (1 - d)) / m; return [x * s, y * s];
};

export function pollInput(dt: number) {
  const gp = getPad();
  const act: Record<string, boolean> = {};
  for (const a in KB) act[a] = KB[a].some(k => keys.has(k));
  act.fire = mouseL; act.aim = mouseR;
  let mx = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0), my = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);
  let lx = mouseDX * 0.0022 * settings.mouseSens, ly = mouseDY * 0.0022 * settings.mouseSens; mouseDX = mouseDY = 0;
  if (gp) {
    const b = (i: number) => !!gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > 0.4);
    if (input.capture) { for (let i = 0; i < gp.buttons.length; i++) if (b(i) && !prevPad[i]) { const c = input.capture!; input.capture = null; c(i); } }
    const P = settings.pad;
    let any = false;
    for (const a of Object.keys(P) as Action[]) if (b(P[a])) { act[a] = true; any = true; }
    if (b(11)) { act[settings.rightStickClick] = true; any = true; }
    const [ax, ay] = dz(gp.axes[0] || 0, gp.axes[1] || 0), [rx, ry] = dz(gp.axes[2] || 0, gp.axes[3] || 0);
    if (ax || ay) { mx = ax; my = -ay; any = true; }
    if (rx || ry) {
      // response curve: precise near center, fast at the edge
      const curve = (v: number) => Math.sign(v) * Math.abs(v) ** 1.8;
      lx += curve(rx) * 3.2 * settings.padSensX * dt * (act.aim ? 0.55 : 1); ly += curve(ry) * 2.4 * settings.padSensY * dt * (act.aim ? 0.55 : 1); any = true;
    }
    for (let i = 0; i < gp.buttons.length; i++) prevPad[i] = b(i);
    if (any) input.device = 'pad';
    input.lastPad = gp;
  }
  input.moveX = mx; input.moveY = my; input.lookX = lx; input.lookY = ly * (settings.invertY ? -1 : 1);
  for (const a in act) { input.pressed[a] = act[a] && !prevAct[a]; input.down[a] = act[a]; prevAct[a] = act[a]; }
  for (const a in prevAct) if (!(a in act)) { input.down[a] = false; input.pressed[a] = false; prevAct[a] = false; }
  keysPrev.clear(); keys.forEach(k => keysPrev.add(k));
}
export function endFrame() { input.slotPressed = -1; input.wheel = 0; }

export function rumble(strong: number, weak: number, ms: number) {
  if (!settings.vibration) return;
  const gp: any = input.lastPad; const va = gp?.vibrationActuator;
  try { va?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak }); } catch { /* unsupported */ }
}

const XB = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'LS', 'RS', '↑', '↓', '←', '→', 'Home'];
const PS = ['✕', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3', '↑', '↓', '←', '→', 'PS'];
export const btnName = (i: number) => (input.padStyle === 'ps' ? PS : XB)[i] ?? 'B' + i;
/** Prompt text for an action in the current device's language. */
export function prompt(a: string) {
  if (input.device === 'pad') { const i = (settings.pad as any)[a] ?? (a === 'heal' ? settings.pad.up : a === 'drop' ? settings.pad.down : undefined); return i === undefined ? '?' : btnName(i); }
  return KEYNAME[a] || a;
}
