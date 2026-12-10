// Game orchestration: renderer, menus, match flow, player camera/intent, HUD, gamepad menu navigation.
import * as THREE from 'three';
import { createStore } from 'zustand/vanilla';
import { ctx } from './ctx';
import { buildWorld, POIS, height, poiAt, SIZE } from './world';
import { initPieces, pieces, destroyPiece, G, type PType } from './pieces';
import { fx } from './fx';
import { storm } from './storm';
import { Fighter, emptyIntent, updateBullets, bullets, giveStarter } from './fighter';
import { addBot, botThink, clearBots, BOT_NAMES } from './ai';
import { populateLoot, updateLoot, nearestChest, nearestItem } from './loot';
import { initInput, pollInput, endFrame, input, prompt, btnName, rumble, getPad } from './input';
import { settings, career, save, ACTIONS, DEFAULT_PAD, type Action } from './settings';
import { OUTFITS, Rig } from './character';
import { RARITY, itemLabel, itemColor } from './items';
import { initAudio, play, setListener, ambience, startMusic, stopMusic, applyVolumes } from './audio';
import { raycast, query } from './collision';
import { clamp, damp } from './util';

const $ = (id: string) => document.getElementById(id)!;
const BOTS = 24;

// ---------- store (UI-facing match state) ----------
type Screen = 'menu' | 'locker' | 'career' | 'settings' | 'controller' | 'loading' | 'match' | 'pause' | 'end';
const store = createStore<{ screen: Screen; prev: Screen[]; alive: number }>(() => ({ screen: 'menu', prev: [], alive: BOTS + 1 }));

// ---------- renderer ----------
const canvas = $('c') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: settings.quality > 0, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.9; renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = settings.quality > 0; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
let pixelRatio = Math.min(devicePixelRatio, settings.quality > 1 ? 2 : 1.5); renderer.setPixelRatio(pixelRatio);
const scene = new THREE.Scene(); ctx.scene = scene;
const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 1600); ctx.camera = camera;
const resize = () => { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); };
addEventListener('resize', resize); resize();

initPieces(scene); fx.init(scene, camera);
const world = buildWorld(scene, settings.quality);
storm.init(); initInput(canvas);
camera.far = (scene.fog as THREE.Fog).far + 80; camera.updateProjectionMatrix();

// build preview ghosts
const ghostMat = new THREE.MeshBasicMaterial({ color: 0x58c4ff, transparent: true, opacity: 0.35, depthWrite: false });
const ghosts: Record<PType, THREE.Mesh> = {
  wall: new THREE.Mesh(new THREE.BoxGeometry(G, G, 0.3), ghostMat), floor: new THREE.Mesh(new THREE.BoxGeometry(G, 0.25, G), ghostMat),
  ramp: new THREE.Mesh(new THREE.BoxGeometry(G, 0.25, Math.hypot(G, G)), ghostMat), roof: new THREE.Mesh(new THREE.ConeGeometry(G / Math.SQRT2, 1.6, 4), ghostMat),
};
for (const g of Object.values(ghosts)) { g.visible = false; g.renderOrder = 3; scene.add(g); }
const editBox = new THREE.Box3Helper(new THREE.Box3(), 0xffd23f); editBox.visible = false; scene.add(editBox);

// sky barge (drop ship) — original design: a striped blimp
const barge = new THREE.Group();
{ const body = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.MeshStandardMaterial({ color: 0xff8a2a, roughness: 0.5 })); body.scale.set(9, 6, 26);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(6.2, 6.2, 3, 24, 1, true), new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide })); band.rotation.x = Math.PI / 2;
  const gond = new THREE.Mesh(new THREE.BoxGeometry(5, 3, 10), new THREE.MeshStandardMaterial({ color: 0x0e5a6e })); gond.position.y = -7.5;
  for (const s of [-1, 1]) { const fin = new THREE.Mesh(new THREE.BoxGeometry(0.4, 7, 6), new THREE.MeshStandardMaterial({ color: 0x0e5a6e })); fin.position.set(s * 4, 0, -22); fin.rotation.z = s * 0.6; barge.add(fin); }
  barge.add(body, band, gond); barge.visible = false; scene.add(barge); }

// menu showcase
let showcase = new Rig(settings.outfit);
// pick an open, dry spot with a view over the lake for the menu showcase
const showPos = (() => {
  for (let a = 0; a < Math.PI * 2; a += 0.2) for (const d of [95, 110, 130]) {
    const x = -180 + Math.cos(a) * d, z = 190 + Math.sin(a) * d, y = height(x, z);
    if (y > 2 && y < 20 && query(x - 14, z - 14, x + 14, z + 14).length === 0) return new THREE.Vector3(x, y, z);
  }
  return new THREE.Vector3(-60, height(-60, 190), 190);
})();
const lakeDir = Math.atan2(-180 - showPos.x, 190 - showPos.z);
showcase.root.position.copy(showPos); scene.add(showcase.root); showcase.setWeapon('AR', '#3ea0ff');
const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.6, 0.3, 32), new THREE.MeshStandardMaterial({ color: 0xffd23f, emissive: 0x6a4a00, emissiveIntensity: 0.4 }));
pedestal.position.copy(showPos).add(new THREE.Vector3(0, -0.14, 0)); scene.add(pedestal);
function setOutfit(i: number) { settings.outfit = i; save(); scene.remove(showcase.root); showcase = new Rig(i); showcase.root.position.copy(showPos); showcase.setWeapon('AR', '#3ea0ff'); scene.add(showcase.root); $('outfitName').textContent = OUTFITS[i].name; }
$('outfitName').textContent = OUTFITS[settings.outfit].name;

// ---------- match state ----------
let state: 'menu' | 'match' | 'end' = 'menu', paused = false;
let player: Fighter | null = null;
let camYaw = 0, camPitch = -0.15, camDist = 3.4, matchT = 0, bargeT = 0, endT = -1, bargeFrom = new THREE.Vector3(), bargeTo = new THREE.Vector3();
let adsBlend = 0, shake = 0;
const camPos = new THREE.Vector3();

function clearMatch() {
  for (const f of ctx.fighters) scene.remove(f.rig.root);
  ctx.fighters = []; clearBots(); bullets.length = 0; fx.clear();
  for (const p of [...pieces.values()]) if (p.owner !== 'world') destroyPiece(p);
}
async function startMatch() {
  initAudio(); show('loading'); stopMusic();
  const steps = ['Connecting to the island', 'Finding opponents · 24 AI bots (no online players)', 'Rolling loot in chests and buildings', 'Charting the storm', 'Fueling the sky barge'];
  const box = $('loadSteps'); box.innerHTML = steps.map(s => `<div>${s}</div>`).join('');
  const tips = ['Build a wall the moment you are shot: it absorbs damage.', 'Shields absorb damage before health.', 'Ramps climb a whole storey: hold fire while running to build stairs.', 'Head shots deal extra damage with every weapon.', 'The white ring on the map shows where the storm will close next.'];
  $('loadTip').textContent = 'Tip: ' + tips[Math.floor(Math.random() * tips.length)];
  const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
  for (let i = 0; i < steps.length; i++) {
    if (i === 0) clearMatch();
    if (i === 2) populateLoot((Math.random() * 1e9) | 0);
    if (i === 3) storm.reset();
    (box.children[i] as HTMLElement).className = 'done'; ($('loadBar') as HTMLElement).style.width = ((i + 1) / steps.length) * 100 + '%';
    await wait(380);
  }
  // fighters
  player = new Fighter('You', settings.outfit, false); ctx.player = player; ctx.fighters.push(player); giveStarter(player); player.select(-1);
  (player as any).onRecoil = (k: number, cls: string) => { camPitch += k * 0.55; camYaw += (Math.random() - 0.5) * k * 0.3; shake = Math.min(1, shake + k * 4); rumble(cls === 'Sniper' || cls === 'Shotgun' ? 0.8 : 0.3, 0.4, cls === 'Sniper' || cls === 'Shotgun' ? 140 : 60); };
  (player as any).onBuild = () => rumble(0.1, 0.3, 40);
  (player as any).onHarvest = () => rumble(0.15, 0.2, 40);
  const names = [...BOT_NAMES].sort(() => Math.random() - 0.5);
  for (let i = 0; i < BOTS; i++) { const b = new Fighter(names[i] + ' [bot]', (i + 1) % OUTFITS.length, true); giveStarter(b); b.select(-1); ctx.fighters.push(b); addBot(b, 0.25 + Math.random() * 0.6); (b as any).dropAt = 0.1 + Math.random() * 0.8; }
  // sky barge path across the island
  const a = Math.random() * Math.PI * 2; bargeFrom.set(Math.cos(a) * 600, 190, Math.sin(a) * 600); bargeTo.set(-Math.cos(a + 0.4) * 600, 190, -Math.sin(a + 0.4) * 600);
  for (const f of ctx.fighters) { f.phase = 'sky'; f.pos.copy(bargeFrom); f.rig.root.visible = false; }
  barge.visible = true; bargeT = 0; matchT = 0; endT = -1; state = 'match'; paused = false; camYaw = Math.atan2(bargeTo.x - bargeFrom.x, bargeTo.z - bargeFrom.z); camPitch = -0.35;
  store.setState({ alive: ctx.fighters.length });
  $('feed').innerHTML = ''; show('match'); startMusic('match');
  career.matches++; save();
}

ctx.feed = (t, cls = '') => { const d = document.createElement('div'); d.textContent = t; if (cls) d.className = cls; const f = $('feed'); f.prepend(d); while (f.children.length > 6) f.lastChild!.remove(); };
let toastT = 0; ctx.toast = t => { $('toast').textContent = t; $('toast').classList.add('on'); toastT = 1.6; };
ctx.hitMarker = (head, kill) => { const h = $('hitm'); h.className = 'hitm'; void h.offsetWidth; h.className = 'hitm on' + (head ? ' head' : '') + (kill ? ' kill' : ''); };
ctx.playerHurt = (x, z) => {
  if (!player) return; const ang = Math.atan2(x - player.pos.x, z - player.pos.z) - camYaw;
  const el = $('hurt'); el.style.background = `radial-gradient(ellipse at ${50 - Math.sin(ang) * 40}% ${50 - Math.cos(ang) * 40}%,rgba(255,40,40,.55),transparent 45%)`; el.style.opacity = '1'; setTimeout(() => (el.style.opacity = '0'), 250);
  rumble(0.5, 0.6, 120);
};
ctx.onElim = (v, k) => {
  const alive = ctx.fighters.filter(f => f.alive).length; store.setState({ alive }); v.placement = alive + 1;
  const how = k ? `${k === player ? 'You' : k.name} eliminated ${v === player ? 'you' : v.name}` : `${v === player ? 'You' : v.name} lost to the storm`;
  ctx.feed(how, k === player || v === player ? 'me' : ''); play('elim', v.pos);
  if (k === player) { ctx.toast('Elimination!'); rumble(0.6, 0.8, 200); }
  if (v === player) endMatch(false);
  else if (alive === 1 && player?.alive) endMatch(true);
};
function endMatch(win: boolean) {
  if (endT >= 0 || !player) return; endT = win ? 1.2 : 2.5; player.placement = win ? 1 : player.placement;
  career.elims += player.elims; career.damage += Math.round(player.dmgDone); career.timeAlive += Math.round(matchT); if (win) career.wins++; career.bestPlace = Math.min(career.bestPlace, player.placement); save();
  setTimeout(() => {
    state = 'end'; stopMusic(); play(win ? 'victory' : 'defeat'); try { document.exitPointerLock(); } catch { /* ignore */ }
    const e = $('end'); e.className = 'screen ' + (win ? 'win' : 'lose');
    $('endPlace').textContent = '#' + player!.placement; $('endTitle').textContent = win ? 'Last one standing!' : player!.placement <= 5 ? 'So close. Top 5 finish.' : 'Eliminated';
    $('endStats').innerHTML = [['Eliminations', player!.elims], ['Damage dealt', Math.round(player!.dmgDone)], ['Time survived', fmtT(matchT)], ['Placement', `${player!.placement} of ${BOTS + 1}`]].map(([a, b]) => `<div class="stat"><b>${b}</b><span>${a}</span></div>`).join('');
    show('end');
  }, endT * 1000);
}
const fmtT = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// ---------- screens & menus ----------
const screens: Screen[] = ['menu', 'locker', 'career', 'settings', 'controller', 'loading', 'pause', 'end'];
function show(s: Screen, push = false) {
  const st = store.getState(); store.setState({ screen: s, prev: push ? [...st.prev, st.screen] : st.screen === 'match' || s === 'menu' ? [] : st.prev });
  for (const id of screens) ($(id) as HTMLElement).hidden = id !== s;
  ($('hud') as HTMLElement).hidden = !(s === 'match' || s === 'pause');
  document.body.classList.toggle('ingame', s === 'match');
  if (s === 'locker') renderLocker(); if (s === 'career') renderCareer(); if (s === 'controller') renderRemap(); if (s === 'settings' || s === 'controller') syncSettingsUI();
  if (s === 'menu') { $('btnPlay').focus(); }
  else if (s !== 'match' && s !== 'loading') { const f = ($(s).querySelector('button,input,select') as HTMLElement); f?.focus(); }
  if (s !== 'match') { try { document.exitPointerLock(); } catch { /* ignore */ } }
}
function back() {
  const st = store.getState(); if (st.screen === 'match' || st.screen === 'loading' || st.screen === 'end') return;
  const prev = st.prev[st.prev.length - 1];
  if (prev) { store.setState({ prev: st.prev.slice(0, -1) }); show(prev); } else if (st.screen === 'pause') resume(); else show('menu');
  play('ui');
}
function resume() { paused = false; show('match'); }
document.addEventListener('click', e => {
  const t = (e.target as HTMLElement).closest('button'); if (!t) return; initAudio(); play('uiok');
  const go = t.getAttribute('data-go'); if (go === 'play') startMatch(); else if (go) show(go as Screen, true);
  if (t.hasAttribute('data-back')) back();
});
$('resume').onclick = resume;
$('quit').onclick = () => { if (player?.alive) { player.placement = ctx.fighters.filter(f => f.alive).length; player.die(null); } };
$('again').onclick = () => startMatch();
$('toMenu').onclick = () => { clearMatch(); state = 'menu'; barge.visible = false; show('menu'); startMusic('menu'); };
addEventListener('keydown', e => {
  const s = store.getState().screen;
  if (e.code === 'Escape' || e.code === 'KeyP') { if (s === 'match' && state === 'match') { paused = true; show('pause'); } else back(); }
});
function renderLocker() {
  $('outfits').innerHTML = OUTFITS.map((o, i) => `<button data-o="${i}" class="${i === settings.outfit ? 'sel' : ''}"><span class="sw" style="background:#${o.body.toString(16).padStart(6, '0')};--b2:#${o.accent.toString(16).padStart(6, '0')};--b3:#${o.skin.toString(16).padStart(6, '0')}"></span>${o.name}</button>`).join('');
  $('outfits').querySelectorAll('button').forEach(b => b.addEventListener('click', () => { setOutfit(+b.getAttribute('data-o')!); renderLocker(); (($('outfits').children[settings.outfit]) as HTMLElement).focus(); }));
}
function renderCareer() {
  const c = career; $('careerStats').innerHTML = [['Matches', c.matches], ['Victories', c.wins], ['Win rate', c.matches ? Math.round((c.wins / c.matches) * 100) + '%' : '–'], ['Eliminations', c.elims], ['Damage dealt', c.damage], ['Best placement', c.bestPlace < 99 ? '#' + c.bestPlace : '–'], ['Time survived', fmtT(c.timeAlive)]].map(([a, b]) => `<div class="stat"><b>${b}</b><span>${a}</span></div>`).join('');
}
function syncSettingsUI() {
  document.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-set]').forEach(el => {
    const k = el.getAttribute('data-set')! as keyof typeof settings; const v = settings[k] as any;
    if (el instanceof HTMLInputElement && el.type === 'checkbox') el.checked = !!v; else el.value = String(v);
  });
}
document.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-set]').forEach(el => el.addEventListener('input', () => {
  const k = el.getAttribute('data-set')!; const cur = (settings as any)[k];
  (settings as any)[k] = el instanceof HTMLInputElement && el.type === 'checkbox' ? el.checked : typeof cur === 'number' ? +el.value : el.value;
  save(); applyVolumes();
}));
function renderRemap() {
  $('remap').innerHTML = ACTIONS.map(a => `<button data-rm="${a.id}"><span>${a.label}</span><b>${btnName(settings.pad[a.id])}</b></button>`).join('');
  $('remap').querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
    const a = b.getAttribute('data-rm') as Action; b.querySelector('b')!.textContent = 'Press a button…';
    input.capture = (btn: number) => { settings.pad[a] = btn; save(); renderRemap(); setTimeout(() => (($('remap').querySelector(`[data-rm="${a}"]`)) as HTMLElement)?.focus(), 0); menuLock = 0.3; };
    if (!input.padConnected) { b.querySelector('b')!.textContent = 'Connect a controller first'; input.capture = null; }
  }));
}
$('remapReset').onclick = () => { settings.pad = { ...DEFAULT_PAD }; save(); renderRemap(); };
$('rumbleTest').onclick = () => rumble(1, 1, 400);
input.onPadChange = (on, name) => {
  const style = input.padStyle === 'ps' ? 'PlayStation-style' : 'Xbox-style';
  const txt = on ? `Controller connected: ${style} (${name.slice(0, 48)})` : 'No controller connected';
  $('ctlStatus').textContent = txt; $('padStat').textContent = on ? txt : 'Controller disconnected · reconnect to keep playing';
  ctx.toast(on ? 'Controller connected' : 'Controller disconnected');
  if (!on && state === 'match' && !paused && store.getState().screen === 'match') { paused = true; show('pause'); }
  refreshPrompts();
};
let lastDevice = '';
function refreshPrompts() {
  document.querySelectorAll('[data-act]').forEach(el => { const a = el.getAttribute('data-act')!; el.textContent = a === 'confirm' ? (input.device === 'pad' ? btnName(0) : 'Enter') : a === 'back' ? (input.device === 'pad' ? btnName(1) : 'Esc') : prompt(a); });
}

// ---------- gamepad menu navigation (spatial focus) ----------
let menuLock = 0, navPrev = { a: false, b: false, start: false, dir: '' };
function focusables() {
  const s = store.getState().screen; const root = $(s); if (!root || root.hidden) return [];
  return Array.from(root.querySelectorAll<HTMLElement>('button,input,select')).filter(e => e.offsetParent !== null);
}
function moveFocus(dir: string) {
  const list = focusables(); if (!list.length) return;
  const cur = document.activeElement as HTMLElement; if (!list.includes(cur)) { list[0].focus(); return; }
  if ((dir === 'left' || dir === 'right') && cur instanceof HTMLInputElement && cur.type === 'range') { const st = +cur.step || 0.05; cur.value = String(clamp(+cur.value + (dir === 'right' ? st : -st), +cur.min, +cur.max)); cur.dispatchEvent(new Event('input')); return; }
  if ((dir === 'left' || dir === 'right') && cur instanceof HTMLSelectElement) { const n = cur.options.length; cur.selectedIndex = (cur.selectedIndex + (dir === 'right' ? 1 : n - 1)) % n; cur.dispatchEvent(new Event('input')); return; }
  const r = cur.getBoundingClientRect(), cx = r.x + r.width / 2, cy = r.y + r.height / 2;
  let best: HTMLElement | null = null, bs = 1e9;
  for (const e of list) {
    if (e === cur) continue; const q = e.getBoundingClientRect(), dx = q.x + q.width / 2 - cx, dy = q.y + q.height / 2 - cy;
    const ok = dir === 'up' ? dy < -4 : dir === 'down' ? dy > 4 : dir === 'left' ? dx < -4 : dx > 4; if (!ok) continue;
    const main = dir === 'up' || dir === 'down' ? Math.abs(dy) : Math.abs(dx), off = dir === 'up' || dir === 'down' ? Math.abs(dx) : Math.abs(dy);
    const s = main + off * 2.5; if (s < bs) { bs = s; best = e; }
  }
  if (best) { best.focus(); best.scrollIntoView({ block: 'nearest' }); play('ui'); }
}
function menuPad(dt: number) {
  const gp = getPad(); if (!gp || input.capture) return;
  const b = (i: number) => !!gp.buttons[i]?.pressed;
  const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
  const dir = b(12) || ay < -0.6 ? 'up' : b(13) || ay > 0.6 ? 'down' : b(14) || ax < -0.6 ? 'left' : b(15) || ax > 0.6 ? 'right' : '';
  menuLock -= dt;
  if (dir && (dir !== navPrev.dir || menuLock <= 0)) { input.device = 'pad'; moveFocus(dir); menuLock = dir === navPrev.dir ? 0.12 : 0.35; }
  navPrev.dir = dir;
  if (b(0) && !navPrev.a) { input.device = 'pad'; const el = document.activeElement as HTMLElement; if (el && focusables().includes(el)) { if (el instanceof HTMLInputElement && el.type === 'checkbox') { el.checked = !el.checked; el.dispatchEvent(new Event('input')); } else el.click(); } else focusables()[0]?.focus(); }
  if (b(1) && !navPrev.b) back();
  if (b(9) && !navPrev.start && store.getState().screen === 'pause') resume();
  navPrev.a = b(0); navPrev.b = b(1); navPrev.start = b(9);
}

// ---------- player intent & camera ----------
const raycaster = new THREE.Vector3();
function playerIntent(dt: number) {
  const p = player!; const I = emptyIntent();
  let lx = input.lookX, ly = input.lookY;
  // aim slowdown for controllers when the crosshair is over an opponent
  if (input.device === 'pad' && settings.aimAssist && p.weapon) {
    const f = new THREE.Vector3(); camera.getWorldDirection(f);
    for (const o of ctx.fighters) { if (o === p || !o.alive) continue; const to = new THREE.Vector3(o.pos.x, o.pos.y + 1.2, o.pos.z).sub(camera.position); const d = to.length(); if (d > 120) continue; if (to.normalize().dot(f) > Math.cos(Math.atan(1.2 / d) * 1.6)) { lx *= 0.55; ly *= 0.55; break; } }
  }
  const zoom = adsBlend * ((p.weapon?.def.zoom || 1) - 1) + 1;
  camYaw -= lx / zoom; camPitch = clamp(camPitch - ly / zoom, -1.35, 1.25);
  I.mx = input.moveX; I.my = input.moveY; I.yaw = camYaw; I.pitch = camPitch;
  I.sprint = !!input.down.sprint || (input.device === 'pad' && Math.hypot(input.moveX, input.moveY) > 0.95 && !!input.down.sprint);
  I.jump = !!input.pressed.jump; I.crouch = !!input.down.crouch; I.crouchPressed = !!input.pressed.crouch;
  I.fire = !!input.down.fire; I.firePressed = !!input.pressed.fire; I.aim = !!input.down.aim;
  I.reload = !!input.pressed.reload; I.interact = !!input.pressed.interact; I.deploy = !!input.pressed.jump;
  if (input.device === 'pad' && input.pressed.interact) { const near = nearestChest(p.pos.x, p.pos.y, p.pos.z) || nearestItem(p.pos.x, p.pos.y, p.pos.z); if (!near) { I.interact = false; I.reload = true; } }
  I.buildToggle = !!input.pressed.build; I.edit = !!input.pressed.edit;
  // bumpers / Z,T: weapon cycle in combat; rotate / material in build; reset in edit
  I.next = !!input.pressed.next; I.prev = !!input.pressed.prev; I.resetEdit = p.mode === 'edit' && !!input.pressed.next;
  if (input.wheel) { if (p.mode === 'combat') { if (input.wheel > 0) I.next = true; else I.prev = true; } }
  if (input.slotPressed >= 0) I.slot = input.slotPressed - 1; // key 1 = harvesting tool, 2-6 = slots
  // d-pad / F-keys: building pieces in build mode, heal & drop otherwise
  const pk: [string, PType][] = [['up', 'wall'], ['left', 'floor'], ['right', 'ramp'], ['down', 'roof']];
  if (p.mode === 'build') { for (const [a, t] of pk) if (input.pressed[a]) I.piece = t; }
  else { if (input.pressed.up || input.pressed.heal) I.heal = true; if (input.pressed.down || input.pressed.drop) I.drop = true; }
  if (p.mode !== 'build' && !input.pressed.up && (input.pressed.left || input.pressed.right) && input.device === 'pad') { if (input.pressed.left) I.prev = true; else I.next = true; }
  // keyboard quick-build keys
  if (input.down.sprint === undefined) void 0;
  // camera ray for accurate shots
  const f = new THREE.Vector3(); camera.getWorldDirection(f);
  I.aimFrom = camera.position.clone().addScaledVector(f, camDist * 0.9); I.aimDir = f;
  p.intent = I; void raycaster; void dt;
}
addEventListener('keydown', e => { // keyboard build shortcuts: in build mode 1-4 pick pieces
  if (!player || state !== 'match') return;
  const map: Record<string, PType> = { KeyF: 'wall', KeyV: 'floor', KeyB: 'ramp', KeyN: 'roof' };
  if (map[e.code]) { if (player.mode !== 'build') player.intent.buildToggle = false, player.mode = 'build'; player.piece = map[e.code]; }
});
function updateCamera(dt: number) {
  const p = player!; if (!p) return;
  if (p.phase === 'sky' && bargeT < 1 && !(p as any).dropped) { // riding the barge
    const target = barge.position.clone(); const d = 60; camera.position.set(target.x - Math.sin(camYaw) * d * Math.cos(camPitch), target.y + 18 - Math.sin(camPitch) * d, target.z - Math.cos(camYaw) * d * Math.cos(camPitch)); camera.lookAt(target); return;
  }
  const aiming = p.aiming; adsBlend = damp(adsBlend, aiming ? 1 : 0, 14, dt);
  const sniper = p.weapon?.def.cls === 'Sniper' && adsBlend > 0.85;
  const sky = p.phase !== 'ground';
  const dist = sky ? 7 : (p.mode === 'build' ? 4 : 3.4) * (1 - adsBlend * 0.55) * (sniper ? 0 : 1);
  camDist = damp(camDist, dist, 10, dt);
  const pivot = new THREE.Vector3(p.pos.x, p.pos.y + p.height - 0.15, p.pos.z);
  const cp = Math.cos(camPitch), fwd = new THREE.Vector3(Math.sin(camYaw) * cp, Math.sin(camPitch), Math.cos(camYaw) * cp);
  const right = new THREE.Vector3(-Math.cos(camYaw), 0, Math.sin(camYaw));
  const shoulder = sky ? 0 : 0.62 * (1 - (sniper ? 1 : 0));
  const want = pivot.clone().addScaledVector(fwd, -camDist).addScaledVector(right, shoulder).add(new THREE.Vector3(0, sky ? 1.5 : 0.25, 0));
  // camera collision: pull in toward the pivot if geometry is in the way
  const dir = want.clone().sub(pivot), len = dir.length();
  if (len > 0.01) { dir.divideScalar(len); const h = raycast(pivot.x, pivot.y, pivot.z, dir.x, dir.y, dir.z, len + 0.3); if (h && h.t < len + 0.3) want.copy(pivot).addScaledVector(dir, Math.max(0.2, h.t - 0.3)); }
  camPos.copy(want);
  if (shake > 0) { camPos.x += (Math.random() - 0.5) * shake * 0.05; camPos.y += (Math.random() - 0.5) * shake * 0.05; shake = Math.max(0, shake - dt * 5); }
  camera.position.copy(camPos);
  camera.lookAt(camPos.clone().add(fwd));
  const zoom = 1 + adsBlend * ((p.weapon?.def.zoom || 1) - 1);
  camera.fov = (sky ? 80 : 72) / zoom; camera.updateProjectionMatrix();
  p.rig.root.visible = p.alive && !sniper;
  ($('scope') as HTMLElement).classList.toggle('on', sniper);
}

// ---------- HUD ----------
const mini = $('mini') as HTMLCanvasElement, mg = mini.getContext('2d')!;
const mapImg = document.createElement('canvas'); mapImg.width = mapImg.height = 200;
{ const g = mapImg.getContext('2d')!, img = g.createImageData(200, 200);
  for (let y = 0; y < 200; y++) for (let x = 0; x < 200; x++) { const wx = (x / 200 - 0.5) * SIZE, wz = (y / 200 - 0.5) * SIZE, h = height(wx, wz), i = (y * 200 + x) * 4;
    const c = h < 0 ? [40, 110, 160] : h < 1.6 ? [220, 200, 150] : h > 50 ? [150, 150, 150] : [70 + h, 140 + h * 0.5, 70]; img.data.set([...c, 255], i); }
  g.putImageData(img, 0, 0); g.font = '700 9px Barlow'; g.fillStyle = '#fff'; g.textAlign = 'center';
  for (const p of POIS) { const x = (p.x / SIZE + 0.5) * 200, y = (p.z / SIZE + 0.5) * 200; g.fillStyle = 'rgba(0,0,0,.6)'; g.fillText(p.name, x + 1, y + 1); g.fillStyle = '#fff'; g.fillText(p.name, x, y); } }
let hudT = 0;
function updateHUD(dt: number) {
  const p = player!; hudT -= dt; toastT -= dt; if (toastT <= 0) $('toast').classList.remove('on');
  if (input.device !== lastDevice) { lastDevice = input.device; refreshPrompts(); }
  // minimap every frame (cheap)
  const S = 200, zoomM = 2.2, cx = p.pos.x, cz = p.pos.z;
  mg.save(); mg.clearRect(0, 0, S, S); mg.translate(S / 2, S / 2); mg.scale(zoomM, zoomM);
  mg.drawImage(mapImg, -(cx / SIZE + 0.5) * S, -(cz / SIZE + 0.5) * S);
  const toM = (x: number, z: number) => [((x - cx) / SIZE) * S, ((z - cz) / SIZE) * S];
  const [sx, sz] = toM(storm.cx, storm.cz); mg.strokeStyle = '#b36bff'; mg.lineWidth = 2 / zoomM; mg.beginPath(); mg.arc(sx, sz, (storm.r / SIZE) * S, 0, 7); mg.stroke();
  const [tx, tz] = toM(storm.toX, storm.toZ); mg.strokeStyle = '#fff'; mg.beginPath(); mg.arc(tx, tz, (storm.toR / SIZE) * S, 0, 7); mg.stroke();
  if (barge.visible) { const [bx, bz] = toM(barge.position.x, barge.position.z); mg.fillStyle = '#ff8a2a'; mg.beginPath(); mg.arc(bx, bz, 2, 0, 7); mg.fill(); }
  mg.restore();
  mg.save(); mg.translate(S / 2, S / 2); mg.rotate(-camYaw + Math.PI); mg.fillStyle = '#ffd23f'; mg.beginPath(); mg.moveTo(0, -8); mg.lineTo(5, 6); mg.lineTo(-5, 6); mg.fill(); mg.restore();
  if (hudT > 0) return; hudT = 0.1;
  $('loc').textContent = poiAt(p.pos.x, p.pos.z) || 'The wilds';
  $('stormT').textContent = storm.state === 'done' ? 'Final storm' : `${storm.state === 'wait' ? 'Storm moves in' : 'Storm shrinking'} ${fmtT(storm.timeLeft())}`;
  $('alive').textContent = String(store.getState().alive); $('kills').textContent = String(p.elims);
  ($('hpBar') as HTMLElement).style.transform = `scaleX(${p.hp / 100})`; $('hpTxt').textContent = String(Math.ceil(p.hp));
  ($('shBar') as HTMLElement).style.transform = `scaleX(${p.shield / 100})`; $('shTxt').textContent = String(Math.ceil(p.shield));
  $('healing').textContent = p.healT > 0 && p.healItem ? `Using ${p.healItem.name}… ${p.healT.toFixed(1)}s` : '';
  const w = p.weapon;
  $('ammo').innerHTML = p.reloadT > 0 ? `Reloading… <small>${p.reloadT.toFixed(1)}s</small>` : w ? `${w.mag}<small> / ${p.ammo[w.def.ammo]} ${w.def.ammo}</small>` : p.cur === -1 ? `<small>Harvesting tool</small>` : '';
  $('slots').innerHTML = `<div class="slot ${p.cur === -1 ? 'cur' : ''}"><em>1</em><b>Tool</b></div>` + p.slots.map((it, i) => it ? `<div class="slot ${p.cur === i ? 'cur' : ''}" style="--rc:${itemColor(it)}"><em>${i + 2}</em><b>${it.kind === 'weapon' ? it.def.cls : it.kind === 'consumable' ? it.c.name : ''}</b>${it.kind === 'weapon' ? it.mag : it.kind === 'consumable' ? '×' + it.count : ''}</div>` : `<div class="slot ${p.cur === i ? 'cur' : ''}"><em>${i + 2}</em></div>`).join('');
  $('mats').innerHTML = (['wood', 'stone', 'metal'] as const).map(m => `<span class="${p.mode === 'build' && p.buildMat === m ? 'sel' : ''}">${m[0].toUpperCase() + m.slice(1)} ${p.mats[m]}</span>`).join('');
  const pad = input.device === 'pad';
  $('buildbar').innerHTML = p.mode === 'build' ? (['wall', 'floor', 'ramp', 'roof'] as PType[]).map((t, i) => `<div class="bp ${p.piece === t ? 'sel' : ''}"><b>${pad ? ['↑', '←', '→', '↓'][i] : ['F', 'V', 'B', 'N'][i]}</b>${t[0].toUpperCase() + t.slice(1)}</div>`).join('') + `<div class="bp"><b>${prompt('next')}</b>Material</div><div class="bp"><b>${prompt('prev')}</b>Rotate</div>`
    : p.mode === 'edit' ? `<div class="bp sel"><b>${prompt('fire')}</b>Cycle edit</div><div class="bp"><b>${prompt('next')}</b>Reset</div><div class="bp"><b>${prompt('edit')}</b>Done</div>` : '';
  // contextual prompt
  let pr = '';
  if (p.phase === 'ground') {
    const c = nearestChest(p.pos.x, p.pos.y, p.pos.z), it = c ? null : nearestItem(p.pos.x, p.pos.y, p.pos.z);
    if (c) pr = `<span class="kb">${prompt('interact')}</span> Open ${c.ammo ? 'ammo box' : 'chest'}`;
    else if (it) pr = `<span class="kb">${prompt('interact')}</span> Pick up <span style="color:${itemColor(it.item)}">${itemLabel(it.item)}</span>`;
    else if (p.mode === 'combat' && (p.hp < 100 || p.shield < 100) && p.slots.some(s => s?.kind === 'consumable')) pr = `<span class="kb">${prompt('heal')}</span> Heal`;
  }
  $('prompt').innerHTML = pr;
  const onBarge = p.phase === 'sky' && !(p as any).dropped;
  $('dropHint').innerHTML = onBarge ? `Press <span class="kb">${prompt('jump')}</span> to jump from the sky barge` : p.phase === 'sky' ? `Press <span class="kb">${prompt('jump')}</span> to open your glider` : '';
  const sprd = w ? ((p.aiming ? w.def.spreadAds : w.def.spreadHip) + p.bloom) * 260 + 6 : 8;
  const cr = $('cross'); cr.className = 'cross' + (!w || w.def.cls === 'Sniper' && p.aiming ? ' dot' : ''); cr.querySelectorAll('i').forEach(i => (i as HTMLElement).style.setProperty('--g', sprd + 'px'));
  ($('stormOv') as HTMLElement).style.opacity = p.outsideStorm ? '1' : '0';
}

// ---------- main loop ----------
function clearEdges() { for (const k in input.pressed) input.pressed[k] = false; input.slotPressed = -1; input.wheel = 0; input.lookX = input.lookY = 0; }
function simStep(dt: number) {
  matchT += dt; const p = player!;
    // barge flight and drops
    if (barge.visible) {
      bargeT += dt / 45; barge.position.lerpVectors(bargeFrom, bargeTo, Math.min(1, bargeT)); barge.lookAt(bargeTo);
      for (const f of ctx.fighters) if (f.phase === 'sky' && !(f as any).dropped) {
        f.pos.copy(barge.position).add(new THREE.Vector3(0, -10, 0));
        const go = f === p ? input.pressed.jump || bargeT >= 0.98 : bargeT >= (f as any).dropAt || bargeT >= 0.98;
        if (go) { (f as any).dropped = true; f.rig.root.visible = true; f.vel.set(0, -5, 0); if (f === p) { play('jump'); input.pressed.jump = false; } }
      }
      if (bargeT >= 1) barge.visible = false;
    }
    if (p.alive) playerIntent(dt);
    for (const f of ctx.fighters) {
      if (f.phase === 'sky' && !(f as any).dropped) continue;
      if (f.isBot && !(f as any).frozen) botThink(f, dt); else if ((f as any).frozen) f.intent = emptyIntent();
      f.update(dt);
      if (f.alive && f.phase === 'ground') f.autoPickup();
      // distance culling of character rigs
      if (f !== p) f.rig.root.visible = f.alive || f.deadT < 2.5 ? f.pos.distanceTo(camera.position) < 260 : false;
    }
    updateBullets(dt); updateLoot(dt); storm.update(dt);
    stormTick -= dt;
    if (stormTick <= 0) { stormTick = 1; for (const f of ctx.fighters) { if (!f.alive || (f.phase === 'sky' && !(f as any).dropped)) continue; f.outsideStorm = storm.outside(f.pos.x, f.pos.z); if (f.outsideStorm && f.phase === 'ground') { f.hp -= storm.dmg; if (f === p) { play('storm'); rumble(0.2, 0.2, 100); } if (f.hp <= 0) f.die(f.lastAttacker && f.lastAttacker.alive ? null : null); } } }
}

let last = performance.now(), menuAng = 0, stormTick = 0, frameAvg = 16, adaptT = 0;
function frame(now: number) {
  requestAnimationFrame(frame);
  const rawDt = Math.min(0.25, (now - last) / 1000); last = now; const steps = Math.max(1, Math.ceil(rawDt / 0.05)); const dt = rawDt / steps; ctx.time += rawDt;
  pollInput(dt);
  const scr = store.getState().screen;
  if (scr !== 'match') menuPad(dt);
  else if (input.pressed.pause) { paused = true; show('pause'); navPrev = { a: true, b: true, start: true, dir: 'hold' }; }
  // adaptive resolution to hold frame rate
  frameAvg = frameAvg * 0.95 + dt * 1000 * 0.05; adaptT += dt;
  if (adaptT > 2) { adaptT = 0; const cap = Math.min(devicePixelRatio, settings.quality > 1 ? 2 : 1.5); if (frameAvg > 24 && pixelRatio > 0.6) { pixelRatio = Math.max(0.6, pixelRatio - 0.15); renderer.setPixelRatio(pixelRatio); resize(); } else if (frameAvg < 13 && pixelRatio < cap) { pixelRatio = Math.min(cap, pixelRatio + 0.1); renderer.setPixelRatio(pixelRatio); resize(); } }

  if (state === 'menu' || (scr !== 'match' && scr !== 'pause' && state !== 'match')) {
    menuAng += dt * 0.08;
    // camera in front of the character, lake behind it; slow sway
    const ca = lakeDir + Math.PI + Math.sin(menuAng) * 0.35, r = 6.5;
    camera.position.set(showPos.x + Math.sin(ca) * r, showPos.y + 2.1, showPos.z + Math.cos(ca) * r);
    const side = new THREE.Vector3(Math.cos(ca), 0, -Math.sin(ca)).multiplyScalar(-1.6);
    camera.lookAt(showPos.x + side.x, showPos.y + 1.4, showPos.z + side.z); camera.fov = 45; camera.updateProjectionMatrix();
    showcase.root.rotation.y = ca + Math.sin(menuAng * 3) * 0.5; showcase.update(dt, 'idle', 'none', 0, 0, 0);
    world.sun.position.set(showPos.x + 120, showPos.y + 160, showPos.z + 80); world.sun.target.position.copy(showPos);
  } else if (state === 'match' && !paused) {
    const p = player!;
    for (let si = 0; si < steps; si++) { if (si > 0) clearEdges(); simStep(dt); }
    // build preview & edit highlight
    for (const g of Object.values(ghosts)) g.visible = false; editBox.visible = false;
    if (p.alive && p.mode === 'build' && p.target) {
      const t = p.target, g = ghosts[t.type]; g.visible = true; (g.material as THREE.MeshBasicMaterial).color.set(t.valid && p.mats[p.buildMat] >= 10 ? 0x58c4ff : 0xff4d4d);
      const ox = t.i * G, oy = t.k * G, oz = t.j * G; g.rotation.set(0, 0, 0);
      if (t.type === 'wall') { g.position.set(t.axis === 'x' ? ox + G / 2 : ox, oy + G / 2, t.axis === 'x' ? oz : oz + G / 2); g.rotation.y = t.axis === 'x' ? 0 : Math.PI / 2; }
      else if (t.type === 'floor') g.position.set(ox + G / 2, oy, oz + G / 2);
      else if (t.type === 'ramp') { g.position.set(ox + G / 2, oy + G / 2, oz + G / 2); g.rotation.order = 'YXZ'; g.rotation.y = [0, Math.PI / 2, Math.PI, -Math.PI / 2][t.dir]; g.rotation.x = -Math.PI / 4; }
      else { g.position.set(ox + G / 2, oy + 0.8, oz + G / 2); g.rotation.y = Math.PI / 4; }
    }
    if (p.alive && p.mode === 'edit' && p.editTarget) { const b = new THREE.Box3(); b.setFromObject(p.editTarget.group); editBox.box.copy(b).expandByScalar(0.05); editBox.visible = true; }
    updateCamera(dt);
    setListener(camera.position.x, camera.position.y, camera.position.z);
    ambience(clamp((p.pos.y - 10) / 80, 0.2, 1), p.outsideStorm ? 1 : clamp(1 - (storm.r - Math.hypot(p.pos.x - storm.cx, p.pos.z - storm.cz)) / 40, 0, 0.6));
    world.sun.position.set(p.pos.x + 120, p.pos.y + 160, p.pos.z + 80); world.sun.target.position.copy(p.pos);
    updateHUD(dt);
    if (!p.alive && endT < 0) endMatch(false);
  }
  storm.render(ctx.time);
  world.waterTex.offset.set(ctx.time * 0.004, ctx.time * 0.002);
  fx.update(rawDt);
  renderer.render(scene, camera);
  endFrame();
}
show('menu'); refreshPrompts(); requestAnimationFrame(frame);
addEventListener('pointerdown', () => { initAudio(); if (state === 'menu') startMusic('menu'); }, { once: true });

// debug / test handle (used by automated tests)
(window as any).__game = { ctx, input, settings, store, get player() { return player; }, get state() { return state; }, get paused() { return paused; }, storm, pieces, startMatch, show, camYaw: () => camYaw, setPitch: (v: number) => { camPitch = v; }, setLook: (y: number, p: number) => { camYaw = y; camPitch = p; }, RARITY };
