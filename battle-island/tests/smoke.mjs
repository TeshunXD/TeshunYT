// Browser smoke + simulated-gamepad test. Runs against `vite preview` of dist/.
// A fake standard-mapping gamepad replaces navigator.getGamepads (no physical controller is used).
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';

const PORT = 4173, URL = `http://localhost:${PORT}/`;
mkdirSync('tests/out', { recursive: true });
const srv = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
const wait = ms => new Promise(r => setTimeout(r, ms));
const results = []; let failed = 0;
const check = (name, ok, info = '') => { results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  (' + info + ')' : ''}`); if (!ok) failed++; };

try {
  await wait(2500);
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript(() => {
    try { localStorage.setItem('obi.settings', JSON.stringify({ quality: 0 })); } catch {}
    const pad = { id: 'Simulated Xbox Wireless Controller (STANDARD GAMEPAD)', index: 0, connected: true, mapping: 'standard', timestamp: 0,
      axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })), vibrationActuator: { playEffect: () => Promise.resolve('complete') } };
    window.__pad = pad;
    window.__press = (i, v = true) => { pad.buttons[i] = { pressed: v, touched: v, value: v ? 1 : 0 }; };
    navigator.getGamepads = () => [pad, null, null, null];
  });
  await page.goto(URL); await page.waitForFunction(() => window.__game, null, { timeout: 30000 });
  await wait(1500);
  check('menu renders', await page.isVisible('#menu'));
  await page.screenshot({ path: 'tests/out/01-menu.png' });

  const tap = async (i, ms = 120) => { await page.evaluate(i => window.__press(i, true), i); await wait(ms); await page.evaluate(i => window.__press(i, false), i); await wait(120); };
  // controller menu navigation: D-pad down then up to Play, A to start
  await tap(13); await tap(12);
  const focused = await page.evaluate(() => document.activeElement?.id);
  check('gamepad focus navigation', focused === 'btnPlay', 'focused=' + focused);
  await tap(0);
  await page.waitForFunction(() => window.__game.state === 'match', null, { timeout: 15000 });
  check('A button starts a match', true);
  await wait(800);
  await tap(0); // jump from barge
  check('A drops from the sky barge', await page.evaluate(() => !!window.__game.player.dropped));
  await page.screenshot({ path: 'tests/out/02-drop.png' });

  // teleport the player to the ground at Mossgate to keep the test short
  await page.evaluate(() => { const g = window.__game, p = g.player; p.pos.set(-100, 30, -60); p.vel.set(0, 0, 0); p.phase = 'ground'; p.mats.wood = 100; for (const f of g.ctx.fighters) if (f !== p) { f.pos.x += 3000; } });
  await page.waitForFunction(() => window.__game.player.grounded, null, { timeout: 20000 }).catch(() => {});
  const y0 = await page.evaluate(() => window.__game.player.pos.y);
  check('player lands on ground', await page.evaluate(() => window.__game.player.grounded), 'y=' + y0.toFixed(2));

  // left stick move
  const p0 = await page.evaluate(() => ({ x: window.__game.player.pos.x, z: window.__game.player.pos.z }));
  await page.evaluate(() => { window.__pad.axes[1] = -1; }); await wait(1200); await page.evaluate(() => { window.__pad.axes[1] = 0; });
  const p1 = await page.evaluate(() => ({ x: window.__game.player.pos.x, z: window.__game.player.pos.z }));
  const moved = Math.hypot(p1.x - p0.x, p1.z - p0.z);
  check('left stick moves player', moved > 2, moved.toFixed(2) + ' m');
  // right stick look
  const yaw0 = await page.evaluate(() => window.__game.camYaw());
  await page.evaluate(() => { window.__pad.axes[2] = 1; }); await wait(500); await page.evaluate(() => { window.__pad.axes[2] = 0; });
  const yaw1 = await page.evaluate(() => window.__game.camYaw());
  check('right stick turns camera', Math.abs(yaw1 - yaw0) > 0.3, (yaw1 - yaw0).toFixed(2) + ' rad');
  // jump
  await page.evaluate(() => window.__press(0, true)); await wait(150);
  const yj = await page.evaluate(() => window.__game.player.pos.y - window.__game.player.ctxGroundY || window.__game.player.vel.y);
  await page.evaluate(() => window.__press(0, false));
  const air = await page.evaluate(() => !window.__game.player.grounded);
  check('A jumps', air, 'vy=' + Number(yj).toFixed(2)); await page.waitForFunction(() => window.__game.player.grounded, null, { timeout: 10000 }).catch(() => {});
  check('player lands after jump', await page.evaluate(() => window.__game.player.grounded));
  // crouch toggle and slide
  await tap(1); check('B crouches', await page.evaluate(() => window.__game.player.crouching)); await tap(1);
  // RB to pistol, RT fires
  await tap(5);
  const cur = await page.evaluate(() => window.__game.player.cur);
  check('RB switches to next slot', cur === 0, 'slot=' + cur);
  await wait(400);
  const mag0 = await page.evaluate(() => window.__game.player.weapon?.mag);
  await page.evaluate(() => window.__press(7, true)); await wait(150); await page.evaluate(() => window.__press(7, false)); await wait(300);
  const mag1 = await page.evaluate(() => window.__game.player.weapon?.mag);
  check('RT fires weapon (ammo used)', mag1 === mag0 - 1, `${mag0} -> ${mag1}`);
  // LT aims
  await page.evaluate(() => window.__press(6, true)); await wait(300);
  check('LT aims down sights', await page.evaluate(() => window.__game.player.aiming));
  await page.evaluate(() => window.__press(6, false));
  // reload with X
  await tap(2); await wait(100);
  check('X reloads', await page.evaluate(() => window.__game.player.reloadT > 0 || window.__game.player.weapon.mag === window.__game.player.weapon.def.mag));
  await wait(1800);
  // hit a bot placed in front of the crosshair
  const hit = await page.evaluate(async () => {
    const g = window.__game, p = g.player, b = g.ctx.fighters.find(f => f.isBot && f.alive); g.setPitch(-0.02);
    const cam = g.ctx.camera, f = cam.getWorldDirection(new cam.position.constructor());
    b.frozen = true; b.dropped = true; b.phase = 'ground'; b.rig.root.visible = true; b.pos.set(p.pos.x + f.x * 8, p.pos.y, p.pos.z + f.z * 8); b.vel.set(0, 0, 0); b.intent = { ...b.intent, mx: 0, my: 0, fire: false };
    const cp = cam.position, hd = Math.hypot(b.pos.x - cp.x, b.pos.z - cp.z); g.setLook(Math.atan2(b.pos.x - cp.x, b.pos.z - cp.z), Math.atan2(b.pos.y + 1.1 - cp.y, hd));
    const hp0 = b.hp + b.shield; return { hp0, id: b.id };
  });
  await wait(400);
  for (let n = 0; n < 4; n++) { await page.evaluate(() => { const g = window.__game, p = g.player, b = g.ctx.fighters.find(f => f.isBot && f.alive && Math.hypot(f.pos.x - p.pos.x, f.pos.z - p.pos.z) < 10); if (b) { const dx = b.pos.x - p.pos.x, dz = b.pos.z - p.pos.z; } }); await tap(7, 60); await wait(200); }
  const hp1 = await page.evaluate(id => { const b = window.__game.ctx.fighters.find(f => f.id === id); return b.alive ? b.hp + b.shield : 0; }, hit.id);
  check('shots damage an opponent', hp1 < hit.hp0, `${hit.hp0} -> ${hp1}`);
  await page.evaluate(id => { const b = window.__game.ctx.fighters.find(f => f.id === id); b.pos.x += 3000; }, hit.id);
  results.push('INFO  player alive=' + await page.evaluate(() => window.__game.player.alive) + ' state=' + await page.evaluate(() => window.__game.state));
  await page.screenshot({ path: 'tests/out/03-combat.png' });
  // Y build mode, D-pad up = wall, RT places
  const n0 = await page.evaluate(() => window.__game.pieces.size);
  await tap(3); check('Y enters build mode', await page.evaluate(() => window.__game.player.mode === 'build'));
  await tap(12); await page.evaluate(() => window.__press(7, true)); await wait(150); await page.evaluate(() => window.__press(7, false)); await wait(200);
  const n1 = await page.evaluate(() => window.__game.pieces.size);
  check('RT places a wall in the world', n1 === n0 + 1, `${n0} -> ${n1}`);
  const wallBlocks = await page.evaluate(() => { const g = window.__game; const last = [...g.pieces.values()].pop(); return last.colliders.length > 0 && last.type; });
  check('placed piece has colliders', !!wallBlocks, String(wallBlocks));
  // ramp
  await tap(15); await page.evaluate(() => window.__press(7, true)); await wait(150); await page.evaluate(() => window.__press(7, false)); await wait(200);
  check('D-pad right + RT places a ramp', await page.evaluate(() => [...window.__game.pieces.values()].some(p => p.type === 'ramp' && p.owner === window.__game.player)));
  await page.screenshot({ path: 'tests/out/04-build.png' });
  // edit the wall: back to combat, look at wall, View = edit, RT cycles
  await tap(3);
  const edited = await page.evaluate(() => { const g = window.__game, w = [...g.pieces.values()].find(p => p.type === 'wall' && p.owner === g.player); return w ? w.edit : null; });
  const sig = () => page.evaluate(() => { const t = window.__game.player.editTarget; return t ? t.type + ':' + t.edit + ':' + t.dir : null; });
  await tap(8); const inEdit = await page.evaluate(() => window.__game.player.mode);
  const before = await sig();
  if (inEdit === 'edit') { await tap(7); }
  const edited2 = await sig();
  check('View enters edit mode and RT edits', inEdit === 'edit' && edited2 !== before, `mode=${inEdit} ${before} -> ${edited2}`);
  if (inEdit === 'edit') await tap(8);
  // pause with Menu, resume with B
  await tap(9); check('Menu button pauses', await page.evaluate(() => window.__game.paused));
  await page.screenshot({ path: 'tests/out/05-pause.png' });
  await tap(1); check('B resumes', await page.evaluate(() => !window.__game.paused));
  // storm progresses
  const st0 = await page.evaluate(() => window.__game.storm.t); await wait(1000);
  check('storm timer advances', (await page.evaluate(() => window.__game.storm.t)) > st0);
  // bots simulate: let world run for a while, count eliminations by sim speedup
  await page.evaluate(() => { for (const f of window.__game.ctx.fighters) if (f.isBot) f.pos.x -= 3000; });
  await page.waitForFunction(() => window.__game.ctx.fighters.filter(f => f.isBot && f.phase === 'ground').length > 10, null, { timeout: 90000 }).catch(() => {});
  const bots = await page.evaluate(() => window.__game.ctx.fighters.filter(f => f.isBot).map(f => ({ phase: f.phase, st: f.alive, slots: f.slots.filter(Boolean).length })));
  check('bots reach the ground', bots.filter(b => b.phase === 'ground').length > 10, bots.filter(b => b.phase === 'ground').length + '/24 grounded');
  const fps = await page.evaluate(() => new Promise(r => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(f); else r(n / 2); }; requestAnimationFrame(f); }));
  results.push(`INFO  headless software-rendered FPS: ${fps.toFixed(1)} (GPU browsers are much faster)`);
  await page.screenshot({ path: 'tests/out/06-match.png' });
  check('no console/page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
} catch (e) { results.push('FAIL  exception: ' + e.message); failed++; }
srv.kill();
console.log(results.join('\n'));
console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
process.exit(failed ? 1 : 0);
