// Slot inventory with stacks, equipment slots, quick slots, containers, and generated item icons.
import { ITEMS, RECIPES, Recipe } from './data';

export interface Stack { id: string; n: number; charge?: number }
export class Container {
  slots: (Stack | null)[];
  constructor(public size: number, public name = 'Container') { this.slots = new Array(size).fill(null); }
  count(id: string) { let c = 0; for (const s of this.slots) if (s && s.id === id) c += s.n; return c; }
  /** Adds items; returns how many did not fit. */
  add(id: string, n = 1, charge?: number) {
    const max = ITEMS[id]?.stack ?? 1;
    for (const s of this.slots) if (s && s.id === id && s.n < max && charge === undefined) { const k = Math.min(max - s.n, n); s.n += k; n -= k; if (!n) return 0; }
    for (let i = 0; i < this.size && n > 0; i++) if (!this.slots[i]) { const k = Math.min(max, n); this.slots[i] = { id, n: k, ...(charge !== undefined ? { charge } : ITEMS[id]?.kind === 'tool' ? { charge: 100 } : {}) }; n -= k; }
    this.onChange?.(); return n;
  }
  canAdd(id: string, n = 1) { const max = ITEMS[id]?.stack ?? 1; let room = 0; for (const s of this.slots) { if (!s) room += max; else if (s.id === id) room += max - s.n; } return room >= n; }
  remove(id: string, n = 1) {
    if (this.count(id) < n) return false;
    for (let i = this.size - 1; i >= 0 && n > 0; i--) { const s = this.slots[i]; if (s && s.id === id) { const k = Math.min(s.n, n); s.n -= k; n -= k; if (!s.n) this.slots[i] = null; } }
    this.onChange?.(); return true;
  }
  free() { return this.slots.filter(s => !s).length; }
  onChange?: () => void;
  toJSON() { return this.slots; }
  load(a: (Stack | null)[]) { this.slots = new Array(this.size).fill(null); a?.forEach((s, i) => { if (i < this.size && s && ITEMS[s.id]) this.slots[i] = { ...s }; }); }
}

export class Inventory extends Container {
  equip: Record<string, Stack | null> = { head: null, body: null, tank: null, feet: null };
  quick: (number | null)[] = [null, null, null, null, null]; // indices into slots
  held = -1; // which quick slot is active
  unlocked = new Set<string>();
  constructor() { super(40, 'Inventory'); }
  has(cost: Record<string, number>) { return Object.entries(cost).every(([k, v]) => this.count(k) >= v); }
  missing(cost: Record<string, number>) { return Object.entries(cost).filter(([k, v]) => this.count(k) < v).map(([k, v]) => ({ id: k, need: v, have: this.count(k) })); }
  pay(cost: Record<string, number>) { if (!this.has(cost)) return false; for (const [k, v] of Object.entries(cost)) this.remove(k, v); return true; }
  heldStack() { const q = this.held >= 0 ? this.quick[this.held] : null; return q != null ? this.slots[q] : null; }
  heldId() { return this.heldStack()?.id || null; }
  equipped(id: string) { return Object.values(this.equip).some(s => s?.id === id); }
  /** Puts a tool in the first free quick slot automatically when picked up / crafted. */
  autoQuick(id: string) {
    if (ITEMS[id]?.kind !== 'tool') return;
    const idx = this.slots.findIndex(s => s?.id === id); if (idx < 0 || this.quick.includes(idx)) return;
    const q = this.quick.indexOf(null); if (q >= 0) this.quick[q] = idx;
  }
  fixQuick() { this.quick = this.quick.map(i => (i != null && this.slots[i] && ITEMS[this.slots[i]!.id].kind === 'tool' ? i : null)); }
  /** Move/merge/swap between two slots possibly across containers. */
  static move(a: Container, ai: number, b: Container, bi: number) {
    const s = a.slots[ai]; if (!s) return; const t = b.slots[bi];
    if (a === b && ai === bi) return;
    if (t && t.id === s.id && s.charge === undefined && t.charge === undefined) { const max = ITEMS[s.id].stack; const k = Math.min(max - t.n, s.n); t.n += k; s.n -= k; if (!s.n) a.slots[ai] = null; }
    else { b.slots[bi] = s; a.slots[ai] = t; }
    a.onChange?.(); if (b !== a) b.onChange?.();
  }
  saveData() { return { slots: this.slots, equip: this.equip, quick: this.quick, held: this.held, unlocked: [...this.unlocked] }; }
  loadData(d: any) { this.load(d.slots); this.equip = { head: null, body: null, tank: null, feet: null, ...(d.equip || {}) }; this.quick = d.quick || [null, null, null, null, null]; this.held = d.held ?? -1; this.unlocked = new Set(d.unlocked || []); this.fixQuick(); }
}
export const recipeUnlocked = (inv: Inventory, r: Recipe) => !r.locked || inv.unlocked.has(r.id);
export const recipesFor = (station: string) => RECIPES.filter(r => r.station === station);

// ---------- icons: generated once per item as SVG data URIs ----------
const iconCache: Record<string, string> = {};
export function icon(id: string) {
  if (iconCache[id]) return iconCache[id];
  const d = ITEMS[id]; if (!d) return '';
  const shapes: Record<string, string> = {
    resource: `<polygon points="32,6 54,20 50,48 26,58 10,40 14,16" fill="${d.color}" stroke="#0008" stroke-width="2"/><polygon points="32,6 54,20 34,28 14,16" fill="#fff4"/>`,
    material: `<rect x="10" y="16" width="44" height="32" rx="6" fill="${d.color}" stroke="#0008" stroke-width="2"/><rect x="10" y="16" width="44" height="10" rx="5" fill="#fff4"/>`,
    food: `<ellipse cx="32" cy="34" rx="24" ry="16" fill="${d.color}" stroke="#0008" stroke-width="2"/><polygon points="52,34 62,22 62,46" fill="${d.color}" stroke="#0008" stroke-width="2"/><circle cx="18" cy="30" r="3" fill="#0009"/>`,
    drink: `<path d="M22 8h20v8l6 8v32a4 4 0 0 1-4 4H20a4 4 0 0 1-4-4V24l6-8z" fill="${d.color}" stroke="#0008" stroke-width="2"/><rect x="18" y="30" width="28" height="12" fill="#fff5"/>`,
    tool: `<rect x="8" y="26" width="38" height="14" rx="4" fill="${d.color}" stroke="#0008" stroke-width="2"/><rect x="44" y="20" width="12" height="26" rx="3" fill="#334" stroke="#0008" stroke-width="2"/><rect x="14" y="38" width="10" height="16" rx="2" fill="#445"/>`,
    equip: `<path d="M16 10h32l6 14-6 30H16l-6-30z" fill="${d.color}" stroke="#0008" stroke-width="2"/><path d="M22 18h20l-2 10H24z" fill="#fff4"/>`,
    deploy: `<rect x="10" y="10" width="44" height="44" rx="4" fill="${d.color}" stroke="#0008" stroke-width="2"/><path d="M10 32h44M32 10v44" stroke="#0006" stroke-width="3"/>`,
    module: `<circle cx="32" cy="32" r="22" fill="${d.color}" stroke="#0008" stroke-width="2"/><circle cx="32" cy="32" r="10" fill="#0004"/>`,
    story: `<polygon points="32,4 58,32 32,60 6,32" fill="${d.color}" stroke="#0008" stroke-width="2"/><polygon points="32,14 48,32 32,50 16,32" fill="#fff6"/>`,
  };
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${shapes[d.kind]}<text x="32" y="40" font-family="Arial,sans-serif" font-weight="700" font-size="${d.glyph.length > 2 ? 13 : 17}" text-anchor="middle" fill="#fff" stroke="#000" stroke-width="3" paint-order="stroke">${d.glyph}</text></svg>`;
  return (iconCache[id] = 'data:image/svg+xml;utf8,' + encodeURIComponent(svg));
}
