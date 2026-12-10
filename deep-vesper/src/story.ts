// Story & progression: radio events, discovered logs, scanning/fragment unlocks, databank, sleeping, ending.
import * as THREE from 'three';
import { G } from './ctx';
import { DATABANK, FRAGMENTS, BIOME_DB, SPECIES } from './data';
import { biomeAt, BIOMES, CAVERNS, RIM } from './world';

export const story = {
  logs: new Set<string>(),
  db: new Set<string>(),
  frags: {} as Record<string, number>,
  unread: 0,
  t: 0,
  init() {
    // biome databank entries are generated from world data
    for (const b of [...BIOMES, CAVERNS, RIM]) DATABANK[BIOME_DB[b.id]] = { id: BIOME_DB[b.id], cat: 'Biomes', title: b.name, text: b.blurb };
  },
  unlockLog(id: string) { if (story.logs.has(id)) return; story.logs.add(id); story.db.add('log_' + id); story.unread++; G.toast(`Log added: ${DATABANK['log_' + id]?.title}`, 'story'); G.audio.ping(); },
  addDB(id: string) { if (!DATABANK[id] || story.db.has(id)) return false; story.db.add(id); story.unread++; G.toast(`Databank: ${DATABANK[id].title}`, 'info'); return true; },
  /** Called when a fragment scan completes. Returns true if a blueprint was unlocked. */
  scanFragment(fid: string) {
    const f = FRAGMENTS.find(x => x.id === fid)!; story.frags[fid] = (story.frags[fid] || 0) + 1;
    if (story.frags[fid] >= f.need) { story.unlock(f); return true; }
    G.toast(`${f.name}: ${story.frags[fid]}/${f.need} scanned`, 'info'); return false;
  },
  unlock(f: typeof FRAGMENTS[0]) {
    if (f.unlocks.every(u => G.inv.unlocked.has(u))) return;
    f.unlocks.forEach(u => G.inv.unlocked.add(u)); story.frags[f.id] = f.need;
    G.toast(`Blueprint acquired: ${f.unlocks.map(nameOf).join(', ')}`, 'story'); G.audio.chord([523, 659, 784], 1.5);
  },
  completePartial() { const f = FRAGMENTS.find(x => (story.frags[x.id] || 0) > 0 && (story.frags[x.id] || 0) < x.need); if (!f) return false; story.unlock(f); return true; },
  sleep() { G.ui.fade(() => { G.day = 0.27; G.player.food -= 8; G.player.water -= 10; G.toast('You sleep until morning. Respawn point set.', 'info'); }); },
  update(dt: number) {
    story.t += dt; const P = G.player, F = G.flags;
    const pos: THREE.Vector3 = P.vehicle ? P.vehicle.pos : P.pos;
    if (!F.intro) { F.intro = true; story.unlockLog('pod'); }
    if (!F.r1 && (story.t > 150 || (F.crafted || 0) >= 2)) { F.r1 = true; story.unlockLog('radio1'); }
    if (!F.showCamp && (story.t > 420 || P.depth > 45 || (F.crafted || 0) >= 6)) { F.showCamp = true; story.unlockLog('radio2'); }
    // biome discovery adds databank entries
    const b = biomeAt(pos.x, pos.y, pos.z); if (!story.db.has(BIOME_DB[b.id])) { story.addDB(BIOME_DB[b.id]); G.ui.banner(b.name); }
    if (!F.campVisit && F.showCamp && pos.distanceTo(new THREE.Vector3(445, pos.y, 30)) < 40) { F.campVisit = true; story.addDB('site_camp'); }
    if (!F.lanternVisit && pos.distanceTo(new THREE.Vector3(350, pos.y, 395)) < 45) { F.lanternVisit = true; F.showLantern = true; story.addDB('site_lantern'); }
    if (!F.arrayVisit && pos.distanceTo(new THREE.Vector3(-232, pos.y, 560)) < 60 && pos.y < -300) { F.arrayVisit = true; F.showArray = true; story.addDB('site_array'); G.audio.chord([196, 247, 294, 392], 5); }
  },
  ending() {
    G.flags.ended = true; story.unlockLog('ending'); G.audio.chord([262, 330, 392, 523, 659], 6);
    G.ui.ending();
  },
  save() { return { logs: [...story.logs], db: [...story.db], frags: story.frags, t: story.t }; },
  load(d: any) { story.logs = new Set(d?.logs || []); story.db = new Set(d?.db || []); story.frags = d?.frags || {}; story.t = d?.t || 0; story.unread = 0; },
  reset() { story.logs.clear(); story.db.clear(); story.frags = {}; story.t = 0; story.unread = 0; },
};
function nameOf(id: string) { if (id.startsWith('p_')) return id.slice(2).replace(/^\w/, c => c.toUpperCase()); const r = (G.itemsRef || {})[id]; return r?.name || ({ skipper: 'Skipper', ardent: 'Ardent', wayfarer: 'Wayfarer', driftjet_v: 'Driftjet' } as any)[id] || id; }
export const _sp = SPECIES;
