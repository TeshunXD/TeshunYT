// Keyboard, mouse and gamepad, reduced to game actions. Edges (pressed this frame) are cleared each frame.
export interface Actions { mx: number; mz: number; up: number; lookX: number; lookY: number; sprint: boolean; use: boolean; alt: boolean }
const keys = new Set<string>(), edge = new Set<string>();
let mdx = 0, mdy = 0, wheel = 0; const mouse = [false, false, false];
let padPrev: boolean[] = [];
export const input = {
  locked: false,
  sens: 1, invertY: false, padSens: 1,
  init(canvas: HTMLCanvasElement) {
    addEventListener('keydown', e => { if (e.repeat) return; if (['Tab', 'Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault(); keys.add(e.code); edge.add(e.code); });
    addEventListener('keyup', e => keys.delete(e.code));
    addEventListener('blur', () => { keys.clear(); mouse.fill(false); });
    addEventListener('mousemove', e => { if (input.locked) { mdx += e.movementX; mdy += e.movementY; } });
    canvas.addEventListener('mousedown', e => { mouse[e.button] = true; edge.add('M' + e.button); });
    addEventListener('mouseup', e => { mouse[e.button] = false; });
    addEventListener('wheel', e => { if (input.locked) wheel += Math.sign(e.deltaY); }, { passive: true });
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    document.addEventListener('pointerlockchange', () => { input.locked = document.pointerLockElement === canvas; });
  },
  lock(canvas: HTMLCanvasElement) { try { const p: any = canvas.requestPointerLock(); p?.catch?.(() => {}); } catch { /* not allowed until a user gesture */ } },
  unlock() { if (document.pointerLockElement) document.exitPointerLock(); },
  pad(): Gamepad | null { const ps = navigator.getGamepads ? navigator.getGamepads() : []; for (const p of ps) if (p && p.connected) return p; return null; },
  /** Pressed this frame (keyboard code, 'M0'/'M2' for mouse, 'P<n>' for gamepad buttons). */
  hit(...codes: string[]) { return codes.some(c => edge.has(c)); },
  down(code: string) { return keys.has(code); },
  actions(dt: number): Actions {
    const k = (c: string) => (keys.has(c) ? 1 : 0);
    const a: Actions = {
      mx: k('KeyD') - k('KeyA'), mz: k('KeyW') - k('KeyS'), up: k('Space') - k('KeyC') - k('ControlLeft'),
      lookX: mdx * 0.0022 * input.sens, lookY: mdy * 0.0022 * input.sens * (input.invertY ? -1 : 1),
      sprint: keys.has('ShiftLeft') || keys.has('ShiftRight'), use: mouse[0], alt: mouse[2],
    };
    mdx = mdy = 0;
    const p = input.pad();
    if (p) {
      const dz = (v: number) => (Math.abs(v) < 0.15 ? 0 : (v - Math.sign(v) * 0.15) / 0.85);
      a.mx += dz(p.axes[0]); a.mz -= dz(p.axes[1]);
      a.lookX += dz(p.axes[2]) * 2.6 * dt * input.padSens; a.lookY += dz(p.axes[3]) * 2.0 * dt * input.padSens * (input.invertY ? -1 : 1);
      const b = (i: number) => !!p.buttons[i]?.pressed;
      a.up += (b(0) ? 1 : 0) - (b(1) ? 1 : 0); a.sprint ||= b(10); a.use ||= (p.buttons[7]?.value ?? 0) > 0.4; a.alt ||= (p.buttons[6]?.value ?? 0) > 0.4;
    }
    a.mx = Math.max(-1, Math.min(1, a.mx)); a.mz = Math.max(-1, Math.min(1, a.mz)); a.up = Math.max(-1, Math.min(1, a.up));
    return a;
  },
  wheel() { const w = wheel; wheel = 0; return w; },
  /** Call once per frame after reading. Also maps gamepad buttons to edges. */
  endFrame() {
    edge.clear();
    const p = input.pad(); if (!p) return;
    const cur = p.buttons.map(b => b.pressed);
    // gamepad -> keyboard aliases: X=E interact, Y=Tab PDA, Start=Esc, Back=Map, LB/RB cycle quick slots, d-pad up = flashlight, RS click = deconstruct, d-pad down = rotate
    const map: Record<number, string> = { 2: 'KeyE', 3: 'Tab', 9: 'Escape', 4: 'PadPrev', 5: 'PadNext', 12: 'KeyF', 11: 'KeyQ', 13: 'KeyR', 8: 'KeyB', 14: 'KeyV', 15: 'KeyG' };
    cur.forEach((v, i) => { if (v && !padPrev[i]) { edge.add('P' + i); if (map[i]) edge.add(map[i]); if (i === 7) edge.add('M0'); if (i === 6) edge.add('M2'); } });
    padPrev = cur;
  },
};
