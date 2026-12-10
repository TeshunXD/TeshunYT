// Versioned save slots in localStorage. Writing a slot first copies the previous contents to a .bak key,
// so an existing save is never destroyed by a single bad write. Old versions are migrated on load.
export const SAVE_VERSION = 2;
const KEY = (slot: string) => `deepvesper.save.${slot}`;
export const SLOTS = ['1', '2', '3'];
export interface SaveMeta { slot: string; version: number; savedAt: number; playTime: number; depth: number; biome: string; label: string }

export function listSaves(): (SaveMeta | null)[] {
  return [...SLOTS, 'auto'].map(s => { try { const raw = localStorage.getItem(KEY(s)); if (!raw) return null; const d = JSON.parse(raw); return { slot: s, ...d.meta }; } catch { return null; } });
}
export function writeSave(slot: string, data: any, meta: Omit<SaveMeta, 'slot' | 'version' | 'savedAt'>) {
  const k = KEY(slot);
  const prev = localStorage.getItem(k);
  try {
    if (prev) localStorage.setItem(k + '.bak', prev);
    const payload = JSON.stringify({ version: SAVE_VERSION, meta: { ...meta, version: SAVE_VERSION, savedAt: Date.now() }, data });
    localStorage.setItem(k, payload);
    JSON.parse(localStorage.getItem(k)!); // verify the write round-trips
    return true;
  } catch (e) {
    if (prev) localStorage.setItem(k, prev); // restore on failure (quota, etc.)
    console.warn('save failed', e); return false;
  }
}
export function readSave(slot: string): any | null {
  for (const k of [KEY(slot), KEY(slot) + '.bak']) {
    try { const raw = localStorage.getItem(k); if (!raw) continue; const d = JSON.parse(raw); return migrate(d); } catch { /* try the backup */ }
  }
  return null;
}
export function hasAnySave() { return listSaves().some(Boolean); }
export function latestSlot() { const l = listSaves().filter(Boolean) as SaveMeta[]; l.sort((a, b) => b.savedAt - a.savedAt); return l[0]?.slot ?? null; }
function migrate(d: any) {
  let v = d.version ?? 1;
  if (v < 2) { // v1 had no vehicle storage / cradle ids
    d.data.vehicles = d.data.vehicles || { list: [], cradles: [] }; v = 2;
  }
  d.version = v; return d;
}
// settings
export const DEFAULT_SETTINGS = { master: 0.8, sfx: 0.9, amb: 0.7, sens: 1, padSens: 1, invertY: false, fov: 75, quality: 'auto' as 'low' | 'medium' | 'high' | 'auto', showFps: false, subtitles: true };
export type Settings = typeof DEFAULT_SETTINGS;
export function loadSettings(): Settings { try { return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem('deepvesper.settings') || '{}') }; } catch { return { ...DEFAULT_SETTINGS }; } }
export function saveSettings(s: Settings) { localStorage.setItem('deepvesper.settings', JSON.stringify(s)); }
