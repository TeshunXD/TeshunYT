// All HTML UI: HUD, PDA (inventory with drag & drop, databank, logs, blueprints, status/map), crafting,
// containers, vehicle upgrades, build menu, menus, settings, save slots, death and ending screens.
import * as THREE from 'three';
import { G } from './ctx';
import { ITEMS, RECIPES, Recipe, DATABANK, PIECES, FRAGMENTS, VEHICLE_NAMES } from './data';
import { Container, Inventory, icon, recipeUnlocked } from './inventory';
import { listSaves, SaveMeta } from './save';
import { biomeAt } from './world';
import { markers } from './entities';

const $ = (id: string) => document.getElementById(id)!;
const esc = (s: string) => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' } as any)[c]);
let open: string | null = null; // currently open overlay id
const stack: string[] = [];

export const ui = {
  get open() { return open; },
  show(id: string | null) {
    for (const s of ['menu', 'slots', 'settings', 'credits', 'loading', 'pause', 'death', 'ending', 'pda', 'craft', 'container', 'vehui', 'buildmenu']) $(s).classList.toggle('hidden', s !== id);
    open = id; G.onOverlay?.(id);
  },
  push(id: string) { if (open) stack.push(open); ui.show(id); },
  back() { ui.show(stack.pop() || null); },
  closeAll() { stack.length = 0; ui.show(null); },
  toast(msg: string, kind = 'info') {
    const t = document.createElement('div'); t.className = 'toast ' + kind; t.textContent = msg; const box = $('toasts'); box.prepend(t);
    while (box.children.length > 6) box.lastChild!.remove(); setTimeout(() => t.remove(), kind === 'story' ? 7000 : 4200);
  },
  flash(_k: string) { const h = $('hurt'); h.style.opacity = '1'; setTimeout(() => (h.style.opacity = '0'), 160); },
  banner(text: string) { const b = $('banner'); b.textContent = text; b.classList.add('on'); clearTimeout((b as any)._t); (b as any)._t = setTimeout(() => b.classList.remove('on'), 3500); },
  fade(mid: () => void) { const f = $('fade'); f.style.opacity = '1'; setTimeout(() => { mid(); f.style.opacity = '0'; }, 900); },
  prompt(t: string) { const p = $('prompt'); if (p.textContent !== t) p.textContent = t; },
  progress(v: number | null) { const p = $('progress'); p.style.display = v == null ? 'none' : 'block'; if (v != null) (p.firstElementChild as HTMLElement).style.width = Math.round(v * 100) + '%'; },

  // ---------- HUD ----------
  hud(dt: number) {
    const P = G.player; const set = (id: string, v: number, max: number) => { const el = $(id); el.style.setProperty('--v', (100 * Math.max(0, v) / max) + '%'); (el.querySelector('b') as HTMLElement).textContent = String(Math.ceil(Math.max(0, v))); el.classList.toggle('low', v / max < 0.2); };
    set('st-hp', P.hp, 100); set('st-o2', P.o2, P.maxO2); set('st-food', P.food, 100); set('st-water', P.water, 100);
    const depth = Math.round(P.depth); const dEl = $('depth'); dEl.textContent = (P.interior ? '' : '') + depth + ' m';
    const lim = P.vehicle ? P.vehicle.crush : P.crush; dEl.classList.toggle('warn', depth > lim - 15 && !P.interior);
    $('temp').textContent = `${Math.round(P.temp)} °C · limit ${lim} m`;
    const h = Math.floor(G.day * 24), m = Math.floor((G.day * 24 - h) * 60); $('clock').textContent = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')} · ${biomeAt(P.pos.x, P.pos.y, P.pos.z).name}`;
    // quick slots
    const q = $('quick'); const inv: Inventory = G.inv; let html = '';
    inv.quick.forEach((si, i) => { const s = si != null ? inv.slots[si] : null; html += `<div class="qs ${inv.held === i ? 'on' : ''}"><span class="k">${i + 1}</span>${s ? `<img src="${icon(s.id)}">` : ''}${s?.charge !== undefined ? `<div class="ch"><div style="width:${s.charge}%"></div></div>` : ''}</div>`; });
    if ((q as any)._h !== html) { q.innerHTML = html; (q as any)._h = html; }
    // vehicle HUD
    const vh = $('vhud'); const v = P.vehicle;
    if (v) { vh.classList.remove('hidden'); const d = -v.pos.y; vh.innerHTML = `<b>${v.spec.name}</b><br>Hull <span class="${v.hp / v.spec.hp < .3 ? 'warn' : ''}">${Math.round(v.hp / v.spec.hp * 100)}%</span> · Power ${Math.round(v.battery / v.spec.bat * 100)}%<br>Depth <span class="${d > v.crush - 25 ? 'warn' : ''}">${Math.round(d)} / ${v.crush} m</span><br>Speed ${v.vel.length().toFixed(1)} m/s · Lights ${v.lights ? 'on' : 'off'}<br><small>E exit · F lights · U upgrades · Shift boost</small>`; }
    else vh.classList.add('hidden');
    const bh = $('bhud'); const b = G.base.currentBase();
    if (b && !v) { bh.classList.remove('hidden'); bh.innerHTML = `<b>Habitat</b> · ${b.mods.length} modules<br>Power ${Math.round(b.energy)}/${b.cap} (${b.power >= 0 ? '+' : ''}${b.power.toFixed(1)}/s)<br>Integrity <span class="${b.integrity < 0 ? 'warn' : ''}">${b.integrity}</span> · Air <span class="${b.air ? '' : 'warn'}">${b.air ? 'OK' : b.integrity < 0 ? 'BREACH' : 'NO POWER'}</span>`; }
    else bh.classList.add('hidden');
    ui.compass();
    const fps = $('fps'); if (G.settings.showFps) { fps.classList.remove('hidden'); fps.textContent = `${Math.round(1 / Math.max(dt, 1e-3))} fps · pr ${G.renderer.getPixelRatio().toFixed(2)}`; } else fps.classList.add('hidden');
  },
  compass() {
    const yaw = G.player.vehicle && G.player.vehicle.type !== 'wayfarer' ? G.player.vehicle.yaw : G.player.yaw; const W = 520, span = Math.PI * 0.9;
    const heading = ((-yaw % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const rel = (ang: number) => { let d = ang - heading; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
    let s = ''; const L = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    for (let i = 0; i < 8; i++) { const d = rel(i * Math.PI / 4); if (Math.abs(d) < span / 2) s += `<div class="cl ${i % 2 ? '' : 'big'}" style="left:${W / 2 + d / span * W}px">${L[i]}</div>`; }
    const P = G.player.vehicle ? G.player.vehicle.pos : G.player.pos; let mk = '';
    for (const m of markers) { if (!m.visible()) continue; const dx = m.pos.x - P.x, dz = m.pos.z - P.z; const ang = Math.atan2(dx, -dz); const d = rel(((ang % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)); if (Math.abs(d) < span / 2) mk += `<div class="cm" style="left:${W / 2 + d / span * W}px;color:${m.color}">${esc(m.name)} ${Math.round(Math.hypot(dx, dz, m.pos.y - P.y))}m</div>`; }
    const st = $('compass-strip'); if ((st as any)._h !== s) { st.innerHTML = s; (st as any)._h = s; } const cm = $('compass-marks'); if ((cm as any)._h !== mk) { cm.innerHTML = mk; (cm as any)._h = mk; }
  },

  // ---------- inventory grids with drag & drop ----------
  grid(c: Container, opts: { cols?: number; quickMarks?: boolean } = {}) {
    const inv: Inventory = G.inv; let h = `<div class="grid" style="grid-template-columns:repeat(${opts.cols || 8},58px)">`;
    c.slots.forEach((s, i) => { const qk = opts.quickMarks ? inv.quick.indexOf(i) : -1; h += `<div class="slot" data-c="${cid(c)}" data-i="${i}">${s ? `<img src="${icon(s.id)}">${s.n > 1 ? `<span class="n">${s.n}</span>` : ''}${s.charge !== undefined ? `<div class="ch"><div style="width:${s.charge}%"></div></div>` : ''}` : ''}${qk >= 0 ? `<span class="qk">${qk + 1}</span>` : ''}</div>`; });
    return h + '</div>';
  },
  openPDA(tab = 'inv') { ui.push('pda'); ui.pdaTab(tab); },
  pdaTab(tab: string) {
    document.querySelectorAll('#pda .tabs button[data-tab]').forEach(b => b.classList.toggle('on', (b as HTMLElement).dataset.tab === tab));
    const body = $('pda-body'); (body as any)._tab = tab; const inv: Inventory = G.inv; const st = G.story;
    if (tab === 'inv') {
      const eq = (slot: string, label: string) => { const s = inv.equip[slot]; return `<div class="slot eq" data-c="equip" data-i="${slot}" data-label="${label}">${s ? `<img src="${icon(s.id)}">` : ''}</div>`; };
      body.innerHTML = `<div class="row"><div class="col"><h3 style="margin:0">Inventory <small>(${inv.free()} free)</small></h3>${ui.grid(inv, { quickMarks: true })}
        <small>Drag to move · drag a tool onto a quick slot · right-click to eat, drink or equip · Shift+click to quick-assign a tool</small></div>
        <div class="col"><h3 style="margin:0">Equipment</h3><div class="row">${eq('head', 'Head')}${eq('body', 'Body')}${eq('tank', 'Tank')}${eq('feet', 'Feet')}</div>
        <h3 style="margin:8px 0 0">Quick slots</h3><div class="row">${inv.quick.map((si, i) => `<div class="slot" data-c="quick" data-i="${i}"><span class="qk">${i + 1}</span>${si != null && inv.slots[si] ? `<img src="${icon(inv.slots[si]!.id)}">` : ''}</div>`).join('')}</div>
        <div id="inv-detail" class="dbtext" style="max-width:300px;margin-top:10px;opacity:.85">Hover an item for details.</div></div></div>`;
    } else if (tab === 'db' || tab === 'logs') {
      const ids = [...st.db].filter((id: string) => DATABANK[id] && (tab === 'logs' ? DATABANK[id].cat === 'Logs' : DATABANK[id].cat !== 'Logs'));
      const cats: Record<string, string[]> = {}; ids.forEach((id: string) => (cats[DATABANK[id].cat] ||= []).push(id));
      let list = ''; for (const [c, a] of Object.entries(cats)) { list += `<h4 style="margin:6px 0 2px;opacity:.7">${c}</h4>`; a.forEach(id => (list += `<div class="item-row" data-db="${id}">${esc(DATABANK[id].title)}</div>`)); }
      body.innerHTML = `<div class="row" style="width:100%"><div class="list scroll" style="width:300px">${list || '<i>Nothing here yet. Scan things with the Hand Scanner and explore.</i>'}</div><div class="detail scroll dbtext" id="db-text">${ids.length ? 'Select an entry.' : ''}</div></div>`;
      st.unread = 0;
    } else if (tab === 'bp') {
      let h = '<div class="scroll" style="width:100%"><h3>Fragment progress</h3>';
      for (const f of FRAGMENTS) { const n = Math.min(st.frags[f.id] || 0, f.need); h += `<div class="slotrow"><span>${f.name}</span><span>${n >= f.need ? '✓ decoded' : `${n}/${f.need}`}</span></div>`; }
      h += '<h3>Habitat pieces</h3>' + PIECES.map(p => `<div class="slotrow"><span>${p.name}</span><span>${!p.locked || inv.unlocked.has('p_' + p.id) ? '✓' : 'locked'}</span></div>`).join('') + '</div>';
      body.innerHTML = h;
    } else {
      const P = G.player; const mp = (x: number, z: number) => `left:${220 + x / 1100 * 220}px;top:${220 + z / 1100 * 220}px`;
      let map = `<div class="map"><span style="${mp(P.pos.x, P.pos.z)};color:#fff">▲ you</span>`;
      for (const m of markers) if (m.visible()) map += `<span style="${mp(m.pos.x, m.pos.z)};color:${m.color}">◆ ${esc(m.name)}</span>`;
      for (const v of G.veh.vehicles) map += `<span style="${mp(v.pos.x, v.pos.z)};color:#ffd040">■ ${v.spec.name}</span>`;
      map += '</div>';
      body.innerHTML = `<div class="row"><div class="col">${map}<small>Explored sites and your vehicles. The ring is the edge of the shelf.</small></div><div class="col dbtext">
        <b>Vitals</b>\nHealth ${Math.round(P.hp)} · Oxygen ${Math.round(P.o2)}/${P.maxO2} s\nFood ${Math.round(P.food)} · Water ${Math.round(P.water)}\nSuit depth limit: ${P.crush} m\nBody heat: ${Math.round(P.temp)} °C\n\n<b>Progress</b>\nDatabank entries: ${st.db.size}\nBlueprints known: ${inv.unlocked.size}\nModules built: ${G.base.moduleCount()}\nVehicles: ${G.veh.vehicles.length}\nPlay time: ${Math.floor(G.time / 60)} min</div></div>`;
    }
  },
  openContainer(c: Container) {
    ui.push('container'); (ui as any)._cont = c; ui.renderContainer();
  },
  renderContainer() { const c: Container = (ui as any)._cont; $('cont-body').innerHTML = `<div class="row"><div class="col"><h3 style="margin:0">Inventory</h3>${ui.grid(G.inv)}</div><div class="col"><h3 style="margin:0">${esc(c.name)}</h3>${ui.grid(c, { cols: 4 })}<small>Shift+click to transfer</small></div></div>`; },
  refreshGrids() { if (open === 'pda' && ($('pda-body') as any)._tab === 'inv') ui.pdaTab('inv'); if (open === 'container') ui.renderContainer(); if (open === 'craft') ui.renderCraft(); if (open === 'vehui') ui.renderVehicle(); },

  // ---------- crafting ----------
  craftState: { station: 'fab', cat: 'Materials', sel: null as Recipe | null, busy: 0, cradle: null as any },
  openCraft(station: string, cradle?: any) { const cs = ui.craftState; cs.station = station; cs.cradle = cradle || null; cs.cat = station === 'bay' ? 'Vehicles' : cs.cat === 'Vehicles' ? 'Materials' : cs.cat; cs.sel = null; ui.push('craft'); ui.renderCraft(); },
  renderCraft() {
    const cs = ui.craftState; const inv: Inventory = G.inv;
    const rs = RECIPES.filter(r => r.station === cs.station); const cats = [...new Set(rs.map(r => r.cat))]; if (!cats.includes(cs.cat)) cs.cat = cats[0];
    $('craft-tabs').innerHTML = `<b style="margin-right:12px;align-self:center">${cs.station === 'bay' ? 'Vehicle Cradle' : 'Fabricator'}</b>` + cats.map(c => `<button data-cat="${c}" class="${c === cs.cat ? 'on' : ''}">${c}</button>`).join('');
    const list = rs.filter(r => r.cat === cs.cat).map(r => { const ok = recipeUnlocked(inv, r); const name = r.vehicle ? VEHICLE_NAMES[r.vehicle] : ITEMS[r.out].name; return `<div class="item-row ${ok ? '' : 'locked'} ${cs.sel === r ? 'sel' : ''}" data-rec="${r.id}">${r.vehicle ? `<span style="font-size:26px;width:36px;text-align:center">⛴</span>` : `<img src="${icon(r.out)}">`}<span>${ok ? name : '??? (blueprint locked)'}</span><span style="margin-left:auto">${ok && inv.has(r.cost) ? '✓' : ''}</span></div>`; }).join('');
    let det = '<i>Select a recipe.</i>'; const r = cs.sel;
    if (r) { const ok = recipeUnlocked(inv, r); const name = r.vehicle ? VEHICLE_NAMES[r.vehicle] : ITEMS[r.out].name;
      det = ok ? `<h2>${name}</h2><p>${r.vehicle ? DATABANK['eq_' + r.vehicle]?.text || 'A spare hand propulsor.' : ITEMS[r.out].desc}</p><h4>Requires</h4><div class="cost">${Object.entries(r.cost).map(([k, v]) => { const have = inv.count(k); return `<div class="${have < v ? 'miss' : ''}"><img src="${icon(k)}">${ITEMS[k].name} ${have}/${v}</div>`; }).join('')}</div>
        ${inv.missing(r.cost).length ? `<p class="miss" style="color:var(--bad)">Missing: ${inv.missing(r.cost).map(m => `${m.need - m.have}× ${ITEMS[m.id].name}`).join(', ')}</p>` : ''}
        <div class="pb" style="margin:10px 0"><div id="craft-pb" style="width:0"></div></div><button data-act="craft" ${inv.has(r.cost) && !cs.busy ? '' : 'disabled'}>${r.vehicle ? 'Fabricate vehicle' : `Craft ${r.n > 1 ? r.n + '× ' : ''}${name}`}</button>`
        : `<h2>Locked blueprint</h2><p>Scan fragments of this technology in the world, or recover data logs, to learn how to build it.</p>`; }
    $('craft-body').innerHTML = `<div class="row" style="width:100%"><div class="list scroll" style="width:340px">${list}</div><div class="detail">${det}</div></div>`;
  },
  doCraft() {
    const cs = ui.craftState; const r = cs.sel; const inv: Inventory = G.inv; if (!r || cs.busy || !recipeUnlocked(inv, r)) return;
    if (!r.vehicle && !inv.canAdd(r.out, r.n) && !Object.keys(r.cost).some(k => inv.count(k) <= r.cost[k])) { G.toast('Inventory full', 'warn'); return; }
    if (!inv.pay(r.cost)) { G.toast('Missing materials', 'warn'); return; }
    cs.busy = r.time; G.audio.craft(); const t0 = performance.now();
    const tick = () => { const k = (performance.now() - t0) / 1000 / r.time; const pb = document.getElementById('craft-pb'); if (pb) pb.style.width = Math.min(100, k * 100) + '%'; if (k < 1) requestAnimationFrame(tick); else finish(); };
    const finish = () => { cs.busy = 0; G.flags.crafted = (G.flags.crafted || 0) + 1;
      if (r.vehicle) G.veh.buildVehicle(r.vehicle, cs.cradle);
      else { const left = inv.add(r.out, r.n); if (left) G.toast('Inventory full — item dropped', 'warn'); else { inv.autoQuick(r.out); G.toast(`Crafted ${ITEMS[r.out].name}`, 'item'); } }
      if (open === 'craft') ui.renderCraft(); };
    tick();
  },

  // ---------- vehicle upgrades ----------
  openVehicle(v: any) { (ui as any)._veh = v; ui.push('vehui'); ui.renderVehicle(); },
  renderVehicle() {
    const v = (ui as any)._veh; const inv: Inventory = G.inv;
    const mods = Object.values(ITEMS).filter(i => i.kind === 'module' && inv.count(i.id));
    $('veh-body').innerHTML = `<h2>${v.spec.name} — Upgrade Console</h2><div>Hull ${Math.round(v.hp)}/${v.spec.hp} · Power ${Math.round(v.battery)}/${v.spec.bat} · Crush depth ${v.crush} m</div>
      <h4>Module slots</h4>${v.modules.map((m: string | null, i: number) => `<div class="slotrow"><span>Slot ${i + 1}: ${m ? ITEMS[m].name : '<i>empty</i>'}</span>${m ? `<button data-vrem="${i}">Remove</button>` : ''}</div>`).join('')}
      <h4>Install from inventory</h4>${mods.length ? mods.map(m => `<div class="slotrow"><span><img src="${icon(m.id)}" style="width:28px;vertical-align:middle"> ${m.name} — ${m.desc}</span><button data-vadd="${m.id}">Install</button></div>`).join('') : '<i>No vehicle modules in inventory.</i>'}
      <h4>Power</h4><div class="slotrow"><span>Swap in a fresh Power Cell (${inv.count('powercell')} carried)</span><button data-act="vcell" ${inv.count('powercell') ? '' : 'disabled'}>Swap cell</button></div>
      <small>Repair hull damage from outside with the Weld Tool. Dock in a moonpool to recharge.</small>`;
  },

  // ---------- build menu ----------
  openBuild() {
    ui.push('buildmenu'); const inv: Inventory = G.inv;
    $('build-body').innerHTML = `<div class="list scroll">${PIECES.map(p => { const ok = !p.locked || inv.unlocked.has('p_' + p.id); return `<div class="item-row ${ok ? '' : 'locked'} ${G.base.build.sel === p.id ? 'sel' : ''}" data-piece="${p.id}"><b style="width:150px">${ok ? p.name : '??? (locked)'}</b><span style="width:330px;font-size:13px;opacity:.8">${ok ? p.desc : 'Scan habitat fragments to unlock.'}</span><div class="cost">${Object.entries(p.cost).map(([k, n]) => `<div class="${inv.count(k) < n ? 'miss' : ''}"><img src="${icon(k)}">${inv.count(k)}/${n}</div>`).join('')}</div></div>`; }).join('')}</div><small>LMB place · R rotate · hold Q to deconstruct (full refund)</small>`;
  },

  // ---------- menus ----------
  slots(mode: 'new' | 'load' | 'save') {
    (ui as any)._slotMode = mode; $('slots-title').textContent = mode === 'new' ? 'New game — choose a slot' : mode === 'load' ? 'Load game' : 'Save game';
    const saves = listSaves(); const fmt = (m: SaveMeta | null, s: string) => m ? `<b>${s === 'auto' ? 'Autosave' : 'Slot ' + s}</b> — ${new Date(m.savedAt).toLocaleString()} · ${Math.floor(m.playTime / 60)} min · ${esc(m.biome)} ${Math.round(m.depth)} m` : `<b>${s === 'auto' ? 'Autosave' : 'Slot ' + s}</b> — empty`;
    $('slot-list').innerHTML = ['1', '2', '3', 'auto'].map((s, i) => { const m = saves[i]; const dis = (mode === 'load' && !m) || (mode !== 'load' && s === 'auto'); return `<button data-slot="${s}" ${dis ? 'disabled' : ''} style="text-align:left">${fmt(m, s)}${mode !== 'load' && m && s !== 'auto' ? ' · <i>overwrite (previous kept as backup)</i>' : ''}</button>`; }).join('');
    ui.push('slots');
  },
  settings() {
    const s = G.settings; const row = (k: string, label: string, min: number, max: number, step: number) => `<div class="slotrow"><span>${label}</span><input type="range" data-set="${k}" min="${min}" max="${max}" step="${step}" value="${s[k]}"></div>`;
    $('set-list').innerHTML = row('master', 'Master volume', 0, 1, 0.05) + row('sfx', 'Effects volume', 0, 1, 0.05) + row('amb', 'Ambience volume', 0, 1, 0.05) + row('sens', 'Mouse sensitivity', 0.2, 3, 0.1) + row('padSens', 'Controller look speed', 0.3, 3, 0.1) + row('fov', 'Field of view', 60, 100, 1)
      + `<div class="slotrow"><span>Graphics quality</span><span>${['auto', 'low', 'medium', 'high'].map(q => `<button data-q="${q}" class="${s.quality === q ? 'focus' : ''}">${q}</button>`).join(' ')}</span></div>`
      + `<div class="slotrow"><span>Invert look Y</span><button data-tog="invertY">${s.invertY ? 'On' : 'Off'}</button></div><div class="slotrow"><span>Show FPS</span><button data-tog="showFps">${s.showFps ? 'On' : 'Off'}</button></div>`;
    ui.push('settings');
  },
  death(src: string) { $('death-why').textContent = `Cause: ${src}`; $('death-lost').textContent = ''; G.input.unlock(); ui.closeAll(); ui.show('death'); },
  ending() { $('ending-text').textContent = DATABANK['log_ending'].text; G.input.unlock(); ui.closeAll(); ui.show('ending'); },
  openLog(id: string) { ui.openPDA('logs'); const t = document.getElementById('db-text'); if (t && DATABANK[id]) t.textContent = `${DATABANK[id].title}\n\n${DATABANK[id].text}`; },
};
// container ids for drag & drop
const cmap = new Map<Container, string>(); let cn = 0; const rev = new Map<string, Container>();
function cid(c: Container) { let id = cmap.get(c); if (!id) { id = 'c' + cn++; cmap.set(c, id); rev.set(id, c); } return id; }

// ---------- drag & drop / clicks ----------
let drag: { c: string; i: string } | null = null;
export function initUI() {
  const dragEl = $('drag'), tip = $('tip');
  document.addEventListener('mousedown', e => {
    const s = (e.target as HTMLElement).closest('.slot') as HTMLElement | null; if (!s || e.button !== 0) return;
    const c = s.dataset.c!, i = s.dataset.i!; const st = slotGet(c, i); if (!st) return;
    if (e.shiftKey) { shiftClick(c, i); return; }
    drag = { c, i }; dragEl.innerHTML = `<img src="${icon(st.id)}">`; dragEl.style.display = 'block'; moveDrag(e);
  });
  const moveDrag = (e: MouseEvent) => { dragEl.style.left = e.clientX - 25 + 'px'; dragEl.style.top = e.clientY - 25 + 'px'; };
  document.addEventListener('mousemove', e => {
    if (drag) moveDrag(e);
    const s = (e.target as HTMLElement).closest?.('.slot') as HTMLElement | null; const st = s ? slotGet(s.dataset.c!, s.dataset.i!) : null;
    if (st) { const d = ITEMS[st.id]; tip.style.display = 'block'; tip.style.left = e.clientX + 16 + 'px'; tip.style.top = e.clientY + 12 + 'px'; tip.innerHTML = `<b>${d.name}</b><br>${d.desc}${d.food ? `<br>Food +${d.food}` : ''}${d.water ? ` Water ${d.water > 0 ? '+' : ''}${d.water}` : ''}${st.charge !== undefined ? `<br>Charge ${Math.round(st.charge)}%` : ''}<br><small>${hintFor(st.id)}</small>`; }
    else tip.style.display = 'none';
  });
  document.addEventListener('mouseup', e => {
    if (!drag) return; dragEl.style.display = 'none'; const from = drag; drag = null;
    const s = (e.target as HTMLElement).closest('.slot') as HTMLElement | null; if (!s) return; dropOn(from, s.dataset.c!, s.dataset.i!);
  });
  document.addEventListener('contextmenu', e => { const s = (e.target as HTMLElement).closest('.slot') as HTMLElement | null; if (!s) return; e.preventDefault(); useSlot(s.dataset.c!, s.dataset.i!); });
  document.addEventListener('click', e => {
    const el = e.target as HTMLElement;
    const tab = el.closest('[data-tab]') as HTMLElement; if (tab) { G.audio.click(); ui.pdaTab(tab.dataset.tab!); return; }
    const db = el.closest('[data-db]') as HTMLElement; if (db) { const d = DATABANK[db.dataset.db!]; $('db-text').textContent = `${d.title}\n\n${d.text}`; document.querySelectorAll('[data-db]').forEach(x => x.classList.toggle('sel', x === db)); return; }
    const cat = el.closest('[data-cat]') as HTMLElement; if (cat) { ui.craftState.cat = cat.dataset.cat!; ui.craftState.sel = null; ui.renderCraft(); return; }
    const rec = el.closest('[data-rec]') as HTMLElement; if (rec) { ui.craftState.sel = RECIPES.find(r => r.id === rec.dataset.rec && r.station === ui.craftState.station) || null; ui.renderCraft(); return; }
    const pc = el.closest('[data-piece]') as HTMLElement; if (pc) { G.base.build.sel = pc.dataset.piece; G.base.build.rot = 0; ui.back(); G.toast(`Selected: ${PIECES.find(p => p.id === pc.dataset.piece)!.name}`, 'info'); return; }
    const va = el.closest('[data-vadd]') as HTMLElement; if (va) { const v = (ui as any)._veh; const id = va.dataset.vadd!; let i = v.modules.indexOf(null); if (id === 'mod_depth2' && v.modules.includes('mod_depth1')) i = v.modules.indexOf('mod_depth1'); if (i < 0) { G.toast('No free module slot', 'warn'); return; } if (v.modules[i]) G.inv.add(v.modules[i]); v.modules[i] = id; G.inv.remove(id, 1); ui.renderVehicle(); return; }
    const vr = el.closest('[data-vrem]') as HTMLElement; if (vr) { const v = (ui as any)._veh; const i = +vr.dataset.vrem!; if (G.inv.add(v.modules[i]) === 0) v.modules[i] = null; ui.renderVehicle(); return; }
    const sl = el.closest('[data-slot]') as HTMLElement; if (sl) { G.onSlot?.((ui as any)._slotMode, sl.dataset.slot); return; }
    const q = el.closest('[data-q]') as HTMLElement; if (q) { G.settings.quality = q.dataset.q; G.applySettings(); ui.back(); ui.settings(); return; }
    const tg = el.closest('[data-tog]') as HTMLElement; if (tg) { const k = tg.dataset.tog!; G.settings[k] = !G.settings[k]; G.applySettings(); tg.textContent = G.settings[k] ? 'On' : 'Off'; return; }
    const act = el.closest('[data-act]') as HTMLElement; if (act) { G.audio.click(); G.onAct?.(act.dataset.act); }
  });
  document.addEventListener('input', e => { const r = e.target as HTMLInputElement; if (r.dataset.set) { G.settings[r.dataset.set] = +r.value; G.applySettings(); } });
}
function hintFor(id: string) { const k = ITEMS[id].kind; return k === 'food' || k === 'drink' ? 'Right-click to consume' : k === 'equip' ? 'Right-click to equip' : k === 'tool' ? 'Drag to a quick slot, or Shift+click' : k === 'deploy' ? 'Right-click at the surface to deploy' : ''; }
function slotGet(c: string, i: string) {
  const inv: Inventory = G.inv; if (c === 'equip') return inv.equip[i]; if (c === 'quick') { const si = inv.quick[+i]; return si != null ? inv.slots[si] : null; }
  const cont = rev.get(c); return cont ? cont.slots[+i] : null;
}
function dropOn(from: { c: string; i: string }, c: string, i: string) {
  const inv: Inventory = G.inv; const src = slotGet(from.c, from.i); if (!src) return;
  if (c === 'quick') { if (from.c === cid(inv) && ITEMS[src.id].kind === 'tool') { const idx = +from.i; inv.quick = inv.quick.map(q => (q === idx ? null : q)); inv.quick[+i] = idx; } else G.toast('Only tools go in quick slots', 'warn'); ui.refreshGrids(); return; }
  if (c === 'equip') { if (ITEMS[src.id].slot !== i) { G.toast(`That doesn't go in the ${i} slot`, 'warn'); return; } const fromC = rev.get(from.c); if (!fromC) return; const old = inv.equip[i]; inv.equip[i] = src; fromC.slots[+from.i] = old; fromC.onChange?.(); ui.refreshGrids(); return; }
  if (from.c === 'equip') { const to = rev.get(c)!; if (to.slots[+i]) { G.toast('Drop on an empty slot', 'warn'); return; } to.slots[+i] = inv.equip[from.i]; inv.equip[from.i] = null; to.onChange?.(); ui.refreshGrids(); return; }
  if (from.c === 'quick') { inv.quick[+from.i] = null; ui.refreshGrids(); return; }
  const a = rev.get(from.c)!, b = rev.get(c)!; const quickIdx = a === inv ? inv.quick.indexOf(+from.i) : -1;
  Inventory.move(a, +from.i, b, +i);
  if (a === inv && b === inv && quickIdx >= 0) inv.quick[quickIdx] = +i; inv.fixQuick(); ui.refreshGrids();
}
function shiftClick(c: string, i: string) {
  const inv: Inventory = G.inv; const st = slotGet(c, i); if (!st) return;
  if (open === 'container') { const other: Container = (ui as any)._cont; const from = rev.get(c)!, to = from === inv ? other : inv; const left = to.add(st.id, st.n, st.charge); if (left < st.n) { if (left) st.n = left; else from.slots[+i] = null; from.onChange?.(); } inv.fixQuick(); ui.refreshGrids(); return; }
  if (c === cid(inv) && ITEMS[st.id].kind === 'tool') { const idx = +i; if (!inv.quick.includes(idx)) { const q = inv.quick.indexOf(null); if (q >= 0) inv.quick[q] = idx; else G.toast('Quick slots full', 'warn'); } ui.refreshGrids(); }
}
function useSlot(c: string, i: string) {
  const inv: Inventory = G.inv; const st = slotGet(c, i); if (!st) return; const d = ITEMS[st.id];
  if (c === 'equip') { const left = inv.add(st.id, 1, st.charge); if (!left) inv.equip[i] = null; ui.refreshGrids(); return; }
  if (d.kind === 'food' || d.kind === 'drink') { G.player.consume(st.id); ui.refreshGrids(); return; }
  if (d.kind === 'deploy') { if (G.deploy?.(st.id)) ui.closeAll(); return; }
  if (d.kind === 'equip' && d.slot) { const cont = rev.get(c); if (!cont) return; const old = inv.equip[d.slot]; inv.equip[d.slot] = st; cont.slots[+i] = old; G.toast(`Equipped ${d.name}`, 'info'); ui.refreshGrids(); }
}
export const _three = THREE;
