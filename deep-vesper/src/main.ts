// Deep Vesper — entry point and game loop.
import * as THREE from 'three';
import { G, DAY_LEN } from './ctx';
import { bake, biomeAt, floorAt } from './world';
import { initScene, updateScene, env } from './scene';
import { input } from './input';
import { audio } from './audio';
import { Inventory, icon } from './inventory';
import { Player } from './player';
import * as Ents from './entities';
import * as Crit from './creatures';
import * as Base from './base';
import * as Veh from './vehicles';
import { story } from './story';
import { ui, initUI } from './ui';
import { ITEMS, STARTING_UNLOCKS } from './data';
import { writeSave, readSave, latestSlot, loadSettings, saveSettings, hasAnySave } from './save';

const canvas = document.getElementById('c') as HTMLCanvasElement;
G.settings = loadSettings(); G.audio = audio; G.ui = ui; G.input = input; G.story = story; G.toast = (m: string, k?: string) => ui.toast(m, k);
G.itemsRef = ITEMS;
let state: 'boot' | 'menu' | 'play' = 'boot', paused = false, saveSlot = '1', autosaveT = 0;
let scanTarget: any = null, scanP = 0, toolCool = 0, frameAvg = 16, prAdjustT = 0;

function setLoad(k: number) { (document.getElementById('load-bar') as HTMLElement).style.width = Math.round(k * 100) + '%'; }
async function boot() {
  ui.show('loading'); setLoad(0.05); await frame();
  bake(); setLoad(0.5); await frame();
  initScene(canvas); setLoad(0.7); await frame();
  input.init(canvas); initUI(); story.init();
  G.inv = new Inventory(); G.player = new Player(); G.base = Base; G.veh = Veh; G.ents = Ents; G.crit = Crit;
  G.inv.onChange = () => ui.refreshGrids();
  Ents.buildEntities(); setLoad(0.9); await frame();
  applySettings();
  (window as any).__dv = { G, Ents, Crit, Base, Veh, story, ui, input, newGame, loadGame, saveGame, THREE };
  const pending = sessionStorage.getItem('dv.pending'); sessionStorage.removeItem('dv.pending');
  if (pending) { const [act, slot] = pending.split(':'); if (act === 'new') newGame(slot); else if (act === 'load') loadGame(slot); else toMenu(); }
  else toMenu();
  requestAnimationFrame(loop);
}
const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));

function toMenu() {
  state = 'menu'; paused = false; ui.closeAll(); ui.show('menu');
  (document.getElementById('btn-continue') as HTMLButtonElement).disabled = !hasAnySave();
  document.getElementById('hud')!.classList.add('hidden'); input.unlock();
}
function resetWorld() { // used only on a fresh boot; switching games mid-session reloads the page for a clean world
  G.time = 0; G.day = 0.3; G.flags = {}; story.reset();
}
function newGame(slot: string) {
  if (state === 'play') { sessionStorage.setItem('dv.pending', 'new:' + slot); location.reload(); return; }
  resetWorld(); saveSlot = slot;
  G.inv.loadData({ slots: [], unlocked: STARTING_UNLOCKS });
  G.inv.add('water', 2); G.inv.add('kelp_bar', 2);
  const P = G.player as Player; P.hp = 100; P.o2 = 45; P.food = 80; P.water = 80; P.yaw = Math.PI * 0.5; P.pitch = 0;
  Crit.spawnFixed();
  P.enterInterior(Ents.interiors.find(i => i.id === 'pod')!, new THREE.Vector3(0, -2.6, 0.6));
  startPlay(); ui.banner('Escape Pod 7');
  setTimeout(() => { ui.toast('Your pod is intact. The fabricator works. Gather materials outside.', 'story'); ui.toast('Tip: Tab opens your PDA. E interacts. Exit through the hatch.', 'info'); }, 1500);
  saveGame(slot, true);
}
function loadGame(slot: string) {
  if (state === 'play') { sessionStorage.setItem('dv.pending', 'load:' + slot); location.reload(); return; }
  const s = readSave(slot); if (!s) { ui.toast('Save could not be read', 'warn'); return; }
  const d = s.data; resetWorld(); saveSlot = slot === 'auto' ? '1' : slot;
  G.time = d.time; G.day = d.day; G.flags = d.flags || {};
  G.inv.loadData(d.inv); story.load(d.story);
  Ents.loadEntities(d.ents); Base.loadBases(d.bases); Veh.loadVehicles(d.vehicles); Crit.spawnFixed();
  if (G.flags.gotFork) Ents.ent('t_lantern2'); // flags carry the rest
  for (const [k] of Object.entries(G.flags)) if (k.startsWith('crate_')) { const e = Ents.ent(k.slice(6)); if (e) { e.alive = false; if (e.mesh) e.mesh.visible = false; } }
  Base.updateBases(1); G.player.load(d.player);
  startPlay(); ui.toast(`Loaded ${slot === 'auto' ? 'autosave' : 'slot ' + slot}`, 'info');
}
function saveGame(slot: string, quiet = false) {
  const P = G.player as Player;
  const flags: Record<string, any> = {}; for (const [k, v] of Object.entries(G.flags)) if (!k.startsWith('_')) flags[k] = v;
  const data = { time: G.time, day: G.day, flags, inv: G.inv.saveData(), player: P.save(), story: story.save(), ents: Ents.saveEntities(), bases: Base.saveBases(), vehicles: Veh.saveVehicles() };
  const b = biomeAt(P.pos.x, P.pos.y, P.pos.z);
  const ok = writeSave(slot, data, { playTime: G.time, depth: P.depth, biome: b.name, label: b.name });
  if (!quiet) ui.toast(ok ? `Saved to ${slot === 'auto' ? 'autosave' : 'slot ' + slot}` : 'Save failed (storage full?)', ok ? 'info' : 'warn');
  return ok;
}
function startPlay() { state = 'play'; paused = false; ui.closeAll(); document.getElementById('hud')!.classList.remove('hidden'); audio.start(); input.lock(canvas); }

// ---------- menu actions ----------
G.onAct = (a: string) => {
  audio.start();
  switch (a) {
    case 'continue': { const s = latestSlot(); if (s) loadGame(s); break; }
    case 'new': ui.slots('new'); break;
    case 'load': ui.slots('load'); break;
    case 'save': ui.slots('save'); break;
    case 'settings': ui.settings(); break;
    case 'credits': ui.push('credits'); break;
    case 'back': ui.back(); if (state === 'menu' && !ui.open) ui.show('menu'); break;
    case 'resume': ui.closeAll(); paused = false; input.lock(canvas); break;
    case 'quit': if (state === 'play') { saveGame('auto', true); sessionStorage.setItem('dv.pending', 'menu'); location.reload(); } break;
    case 'respawn': { const lost = G.player.respawn(); ui.closeAll(); input.lock(canvas); if (lost.length) ui.toast(`Lost: ${lost.join(', ')}`, 'warn'); break; }
    case 'close': ui.back(); if (!ui.open && state === 'play') input.lock(canvas); break;
    case 'craft': ui.doCraft(); break;
    case 'vcell': { const v = (ui as any)._veh; if (G.inv.remove('powercell', 1)) { v.battery = v.spec.bat; ui.renderVehicle(); ui.toast('Power cell swapped', 'info'); } break; }
  }
};
G.onSlot = (mode: string, slot: string) => { if (mode === 'new') newGame(slot); else if (mode === 'load') loadGame(slot); else { saveSlot = slot; saveGame(slot); ui.back(); } };
G.onOverlay = (id: string | null) => { if (id && state === 'play') input.unlock(); };
G.deploy = (id: string) => {
  const P = G.player as Player; if (id !== 'baykit') return false;
  if (P.interior || P.vehicle || P.pos.y < -12) { ui.toast('Deploy the cradle near the surface, in open water', 'warn'); return false; }
  const f = new THREE.Vector3(-Math.sin(P.yaw), 0, -Math.cos(P.yaw)); const at = P.pos.clone().addScaledVector(f, 12);
  if (floorAt(at.x, at.z) > -14) { ui.toast('Water too shallow for the cradle here', 'warn'); return false; }
  G.inv.remove('baykit', 1); Veh.deployCradle(at); ui.toast('Vehicle Cradle deployed', 'story'); audio.splash(); return true;
};
function applySettings() {
  const s = G.settings; saveSettings(s); audio.setVolumes(s.master, s.sfx, s.amb); input.sens = s.sens; input.padSens = s.padSens; input.invertY = s.invertY;
  if (G.camera) { G.camera.fov = s.fov; G.camera.updateProjectionMatrix(); }
  if (G.renderer) { const pr = s.quality === 'low' ? 0.6 : s.quality === 'medium' ? 0.9 : s.quality === 'high' ? Math.min(devicePixelRatio, 2) : Math.min(devicePixelRatio, 1.25); G.renderer.setPixelRatio(pr); G.renderer.setSize(innerWidth, innerHeight, false); }
}
G.applySettings = applySettings;
canvas.addEventListener('click', () => { if (state === 'play' && !ui.open && !paused) { audio.start(); input.lock(canvas); } });

// ---------- gameplay input ----------
const camO = new THREE.Vector3(), camD = new THREE.Vector3();
function handleTools(dt: number, a: ReturnType<typeof input.actions>) {
  const P = G.player as Player, inv = G.inv as Inventory; const held = inv.heldStack(); const id = held?.id;
  const cam = G.camera as THREE.PerspectiveCamera; camO.copy(cam.position); cam.getWorldDirection(camD);
  toolCool -= dt;
  // quick slot select
  for (let i = 0; i < 5; i++) if (input.hit('Digit' + (i + 1))) { inv.held = inv.held === i ? -1 : i; audio.click(); }
  const w = input.wheel() + (input.hit('PadNext') ? 1 : 0) - (input.hit('PadPrev') ? 1 : 0);
  if (w) { const filled = inv.quick.map((q, i) => (q != null ? i : -1)).filter(i => i >= 0); if (filled.length) { const cur = filled.indexOf(inv.held); inv.held = filled[(cur + (w > 0 ? 1 : -1) + filled.length) % filled.length]; } }
  if (P.vehicle) { Base.updateBuild(dt, false); ui.progress(null); return; }
  if (input.hit('KeyF')) { G.flags.flashOn = !G.flags.flashOn; audio.click(); if (G.flags.flashOn && id !== 'torch') ui.toast('Hold the Dive Light to use it', 'info'); }
  const charged = held && (held.charge === undefined || held.charge > 0);
  if (held && held.charge !== undefined && held.charge <= 0 && input.hit('M0', 'KeyR') && id !== 'builder') { if (inv.remove('battery', 1)) { held.charge = 100; ui.toast('Battery replaced', 'info'); } else ui.toast('Tool battery empty — craft a Battery', 'warn'); }
  // builder
  const building = id === 'builder' && !!charged; Base.updateBuild(dt, building);
  let prog: number | null = null;
  if (building) {
    if (input.hit('KeyB')) ui.openBuild();
    if (input.hit('KeyR')) Base.build.rot = (Base.build.rot + 1) % 4;
    if (input.hit('M0')) { if (Base.place()) held!.charge = Math.max(0, held!.charge! - 1.5); }
    const q = Base.doDeconstruct(dt, input.down('KeyQ') || !!input.pad()?.buttons[11]?.pressed); if (q > 0) prog = q;
    const tgt = Base.build.target ? '' : ''; void tgt;
    if (Base.build.why && !Base.build.valid) ui.prompt(Base.build.why + (Base.build.why === 'Missing materials' ? ` (${G.inv.missing(Base.PIECE_LIST.find(p => p.id === Base.build.sel)!.cost).map((m: any) => `${m.need - m.have} ${ITEMS[m.id].name}`).join(', ')})` : ''));
  } else if (input.hit('KeyB')) ui.toast('Hold the Habitat Builder to open the build menu', 'info');
  if (id === 'knife' && input.hit('M0') && toolCool <= 0) { toolCool = 0.45; audio.knife(); const hit = Crit.hitAgent(camO, camD, 2.8, 25); if (hit) ui.toast(`Hit ${hit.sp.name}`, 'info'); }
  if (id === 'torch' && input.hit('M0')) { G.flags.flashOn = !G.flags.flashOn; audio.click(); }
  if (id === 'stasis' && input.hit('M0') && charged && toolCool <= 0) { toolCool = 4; held!.charge = Math.max(0, held!.charge! - 15); const n = Crit.scare(P.pos, 30); audio.tone(200, 0.6, 'sawtooth', 0.3, 4); audio.burst(0.5, 3000, 1, 0.3); ui.toast(n ? `Pulse! ${n} creatures startled` : 'Pulse emitted', 'info'); }
  if (id === 'repair' && a.use && charged) {
    const v = Veh.vehicles.find(v => v.pos.distanceTo(P.pos) < v.spec.r + 4 && v.hp < v.spec.hp);
    if (v) { v.hp = Math.min(v.spec.hp, v.hp + dt * 25); v.flooded = v.hp > 0 ? false : v.flooded; held!.charge = Math.max(0, held!.charge! - dt * 2); prog = v.hp / v.spec.hp; if (Math.random() < dt * 10) audio.burst(0.05, 4000, 4, 0.1); }
    else if (Base.repairAt(camO, camD, dt)) { held!.charge = Math.max(0, held!.charge! - dt * 2); }
  }
  // scanner: hold on a target
  if (id === 'scanner' && a.use && charged && !P.interior) {
    const e = Ents.pick(camO, camD, 18, x => !!(x.scan || x.frag)); const ag = Crit.pickAgent(camO, camD, 22);
    const t: any = ag && (!e || ag.pos.distanceTo(camO) < e.pos.distanceTo(camO)) ? { key: 'a' + ag.id, ag, name: ag.sp.name, db: 'sp_' + ag.sp.id, time: ag.sp.size === 'large' ? 4 : 2 } : e ? { key: e.id, e, name: e.frag ? 'Fragment' : e.label(), db: e.scan, frag: e.frag, time: e.frag ? 2.5 : 1.5 } : null;
    if (t && (!t.db || !story.db.has(t.db) || t.frag)) {
      if (!scanTarget || scanTarget.key !== t.key) { scanTarget = t; scanP = 0; }
      scanP += dt / t.time; held!.charge = Math.max(0, held!.charge! - dt * 0.6); if (Math.random() < dt * 8) audio.scanTick(); prog = scanP; ui.prompt(`Scanning ${t.name}…`);
      if (scanP >= 1) { audio.scanDone(); scanP = 0; scanTarget = null;
        if (t.frag) { story.scanFragment(t.frag); Ents.harvest(t.e, 0); t.e.regrow = undefined; }
        if (t.db) story.addDB(t.db); }
    } else { scanTarget = null; scanP = 0; if (t) ui.prompt(`${t.name}: already in databank`); }
  } else { scanTarget = null; scanP = 0; }
  if (prog == null && building && Base.build.holdQ > 0) prog = Base.build.holdQ / 0.8;
  ui.progress(prog);
}
function interact() {
  const P = G.player as Player; const cam = G.camera as THREE.PerspectiveCamera; camO.copy(cam.position); cam.getWorldDirection(camD);
  if (P.vehicle) {
    if (input.hit('KeyU')) ui.openVehicle(P.vehicle);
    if (input.hit('KeyE')) P.vehicle.exit();
    ui.prompt(''); return;
  }
  const reach = 3.4;
  const e = Ents.pick(camO, camD, reach, x => !!x.label());
  const b = Base.pickInteract(camO, camD, reach);
  const ag = P.interior ? null : Crit.pickAgent(camO, camD, 2.6);
  const cands: { d: number; label: string; act: () => void }[] = [];
  if (e) cands.push({ d: e.pos.distanceTo(camO) - e.r, label: e.label(), act: () => e.act?.() });
  if (b) cands.push({ d: b.dist, label: b.label, act: b.act });
  if (ag && ag.sp.food && ag.sp.size === 'small') cands.push({ d: ag.pos.distanceTo(camO), label: `Catch ${ag.sp.name}`, act: () => Crit.catchAgent(ag) });
  cands.sort((x, y) => x.d - y.d); const c = cands[0];
  if (!scanTarget && !(G.inv.heldId() === 'builder' && Base.build.why)) ui.prompt(c ? `${input.pad() ? 'X' : 'E'} — ${c.label}` : '');
  if (c && input.hit('KeyE')) c.act();
}

// ---------- loop ----------
let last = performance.now(), menuT = 0;
function loop(now: number) {
  requestAnimationFrame(loop);
  const rdt = Math.min(0.1, (now - last) / 1000); last = now; const dt = Math.min(rdt, 0.05);
  frameAvg = frameAvg * 0.95 + rdt * 1000 * 0.05;
  if (state === 'menu') {
    menuT += dt; const cam = G.camera as THREE.PerspectiveCamera; cam.position.set(14 + Math.cos(menuT * 0.05) * 26, -9 + Math.sin(menuT * 0.1) * 2, 10 + Math.sin(menuT * 0.05) * 26); cam.lookAt(14, -4, 10);
    G.time += dt; Ents.updateEntities(dt); updateScene(dt); G.renderer.render(G.scene, G.camera); menuNav(); input.endFrame(); return;
  }
  if (state !== 'play') { input.endFrame(); return; }
  const P = G.player as Player;
  if (input.hit('Escape')) { if (ui.open && !['death', 'ending'].includes(ui.open)) { if (ui.open === 'pause') { ui.closeAll(); paused = false; input.lock(canvas); } else { ui.back(); if (!ui.open) input.lock(canvas); } } else if (!ui.open) { paused = true; ui.show('pause'); input.unlock(); } }
  if (input.hit('Tab') && !P.dead) { if (ui.open === 'pda') { ui.closeAll(); input.lock(canvas); } else if (!ui.open) ui.openPDA('inv'); }
  const playing = !ui.open && !paused;
  const a = input.actions(dt);
  if (playing) {
    G.time += dt; G.day = (G.day + dt / DAY_LEN) % 1; G.flags.sunK = env.sunI;
    P.update(dt, a);
    handleTools(dt, a); interact();
    Crit.updateCreatures(dt); Ents.updateEntities(dt); Veh.updateVehicles(dt); Base.updateBases(dt); story.update(dt);
    autosaveT += dt; if (autosaveT > 240 && !P.dead) { autosaveT = 0; saveGame('auto', true); }
  } else { if (ui.open) menuNav(); Base.updateBuild(dt, false); }
  updateScene(dt);
  audio.update(G.camera, P.depth, biomeAt(P.pos.x, P.pos.y, P.pos.z).id, env.underwater && !P.interior);
  if (!P.vehicle) audio.hum(0);
  // adaptive resolution in auto quality
  prAdjustT -= rdt; if (G.settings.quality === 'auto' && prAdjustT < 0) { prAdjustT = 2; const r = G.renderer as THREE.WebGLRenderer; let pr = r.getPixelRatio(); if (frameAvg > 24 && pr > 0.55) pr -= 0.1; else if (frameAvg < 14 && pr < Math.min(devicePixelRatio, 1.25)) pr += 0.05; if (pr !== r.getPixelRatio()) { r.setPixelRatio(pr); r.setSize(innerWidth, innerHeight, false); } }
  G.renderer.render(G.scene, G.camera);
  ui.hud(rdt);
  input.endFrame();
}
// gamepad navigation for menus: d-pad / stick moves focus, A activates, B backs out
let navHeld = 0, focusEl: HTMLElement | null = null;
function menuNav() {
  const p = input.pad(); if (!p) return;
  const vis = [...document.querySelectorAll('.screen:not(.hidden) button:not(:disabled), .screen:not(.hidden) .item-row, .screen:not(.hidden) .slot')] as HTMLElement[];
  if (!vis.length) return; if (!focusEl || !vis.includes(focusEl)) { focusEl = vis[0]; focusEl.classList.add('focus'); }
  const ax = (p.buttons[15]?.pressed ? 1 : 0) - (p.buttons[14]?.pressed ? 1 : 0) + (Math.abs(p.axes[0]) > 0.5 ? Math.sign(p.axes[0]) : 0);
  const ay = (p.buttons[13]?.pressed ? 1 : 0) - (p.buttons[12]?.pressed ? 1 : 0) + (Math.abs(p.axes[1]) > 0.5 ? Math.sign(p.axes[1]) : 0);
  navHeld -= 1 / 60;
  if ((ax || ay) && navHeld <= 0) {
    navHeld = 0.2; const r0 = focusEl.getBoundingClientRect(); let best: HTMLElement | null = null, bs = 1e9;
    for (const el of vis) { if (el === focusEl) continue; const r = el.getBoundingClientRect(); const dx = r.x + r.width / 2 - (r0.x + r0.width / 2), dy = r.y + r.height / 2 - (r0.y + r0.height / 2); if ((ax && Math.sign(dx) !== Math.sign(ax)) || (ay && Math.sign(dy) !== Math.sign(ay)) || (ax && Math.abs(dx) < 4) || (ay && Math.abs(dy) < 4)) continue; const s = (ax ? Math.abs(dx) + Math.abs(dy) * 3 : Math.abs(dy) + Math.abs(dx) * 3); if (s < bs) { bs = s; best = el; } }
    if (best) { focusEl.classList.remove('focus'); focusEl = best; focusEl.classList.add('focus'); focusEl.scrollIntoView({ block: 'nearest' }); }
  } else if (!ax && !ay) navHeld = 0;
  if (input.hit('P0')) focusEl.click();
  if (input.hit('P1')) { if (ui.open && ui.open !== 'menu') { G.onAct('close'); } }
  if (input.hit('P3') && focusEl.classList.contains('slot')) focusEl.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }));
}
boot();
export { icon };
