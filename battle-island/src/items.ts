// Original weapon archetypes, rarities, consumables and the loot table.
export type AmmoType = 'light' | 'medium' | 'heavy' | 'shells';
export interface WeaponDef {
  id: string; name: string; cls: 'AR' | 'Shotgun' | 'SMG' | 'Sniper' | 'Pistol'; dmg: number; pellets: number; rate: number; auto: boolean;
  mag: number; reload: number; spreadHip: number; spreadAds: number; bloom: number; recoil: number; range: number; ammo: AmmoType;
  falloff: number; zoom: number; projectile?: { speed: number; gravity: number }; headMult: number; sound: string;
}
export const WEAPONS: Record<string, WeaponDef> = {
  ar: { id: 'ar', name: 'Vanguard AR', cls: 'AR', dmg: 31, pellets: 1, rate: 5.5, auto: true, mag: 30, reload: 2.2, spreadHip: 0.03, spreadAds: 0.006, bloom: 0.004, recoil: 0.011, range: 320, ammo: 'medium', falloff: 0.7, zoom: 1.35, headMult: 1.5, sound: 'ar' },
  shotgun: { id: 'shotgun', name: 'Breacher Pump', cls: 'Shotgun', dmg: 11, pellets: 10, rate: 0.9, auto: false, mag: 5, reload: 4.2, spreadHip: 0.085, spreadAds: 0.065, bloom: 0, recoil: 0.06, range: 60, ammo: 'shells', falloff: 0.25, zoom: 1.15, headMult: 1.8, sound: 'shotgun' },
  smg: { id: 'smg', name: 'Hornet SMG', cls: 'SMG', dmg: 17, pellets: 1, rate: 12, auto: true, mag: 30, reload: 2.0, spreadHip: 0.045, spreadAds: 0.025, bloom: 0.003, recoil: 0.006, range: 160, ammo: 'light', falloff: 0.55, zoom: 1.2, headMult: 1.75, sound: 'smg' },
  sniper: { id: 'sniper', name: 'Longwatch Bolt', cls: 'Sniper', dmg: 105, pellets: 1, rate: 0.75, auto: false, mag: 1, reload: 2.8, spreadHip: 0.09, spreadAds: 0, bloom: 0, recoil: 0.09, range: 900, ammo: 'heavy', falloff: 1, zoom: 4.5, headMult: 2.5, projectile: { speed: 420, gravity: 9.8 }, sound: 'sniper' },
  pistol: { id: 'pistol', name: 'Stinger Sidearm', cls: 'Pistol', dmg: 25, pellets: 1, rate: 6.5, auto: false, mag: 16, reload: 1.4, spreadHip: 0.025, spreadAds: 0.01, bloom: 0.008, recoil: 0.02, range: 180, ammo: 'light', falloff: 0.6, zoom: 1.25, headMult: 2, sound: 'pistol' },
};
export const RARITY = [
  { name: 'Common', color: '#b9c0c9', mult: 1, reload: 1 }, { name: 'Uncommon', color: '#5ad16b', mult: 1.05, reload: 0.95 },
  { name: 'Rare', color: '#3ea0ff', mult: 1.1, reload: 0.9 }, { name: 'Epic', color: '#b86bff', mult: 1.16, reload: 0.85 },
  { name: 'Legendary', color: '#ffb52e', mult: 1.22, reload: 0.8 },
];
export interface Consumable { id: string; name: string; heal: number; healCap: number; shield: number; shieldCap: number; time: number; stack: number; color: string }
export const CONSUMABLES: Record<string, Consumable> = {
  patch: { id: 'patch', name: 'Patch Kit', heal: 15, healCap: 75, shield: 0, shieldCap: 0, time: 3.2, stack: 15, color: '#ff6b6b' },
  medkit: { id: 'medkit', name: 'Field Medkit', heal: 100, healCap: 100, shield: 0, shieldCap: 0, time: 7, stack: 3, color: '#ff4d6d' },
  cell: { id: 'cell', name: 'Shield Cell', heal: 0, healCap: 0, shield: 25, shieldCap: 50, time: 2, stack: 6, color: '#5ad1ff' },
  flask: { id: 'flask', name: 'Shield Flask', heal: 0, healCap: 0, shield: 50, shieldCap: 100, time: 4.5, stack: 3, color: '#3a8bff' },
};
export type Item =
  | { kind: 'weapon'; def: WeaponDef; rarity: number; mag: number }
  | { kind: 'consumable'; c: Consumable; count: number }
  | { kind: 'ammo'; ammo: AmmoType; count: number }
  | { kind: 'mat'; mat: 'wood' | 'stone' | 'metal'; count: number };

const pick = <T,>(a: T[], r: () => number) => a[Math.floor(r() * a.length)];
export function rollRarity(r: () => number, bonus = 0) { const x = r() + bonus; return x > 0.97 ? 4 : x > 0.88 ? 3 : x > 0.7 ? 2 : x > 0.42 ? 1 : 0; }
export function weaponItem(id: string, rarity: number): Item { const def = WEAPONS[id]; return { kind: 'weapon', def, rarity, mag: def.mag }; }
export function ammoFor(a: AmmoType, n = 1): Item { return { kind: 'ammo', ammo: a, count: { light: 36, medium: 30, heavy: 6, shells: 8 }[a] * n }; }
export function randomWeapon(r: () => number, bonus = 0): Item { return weaponItem(pick(['ar', 'ar', 'shotgun', 'shotgun', 'smg', 'pistol', 'pistol', 'sniper'], r), rollRarity(r, bonus)); }
export function randomConsumable(r: () => number): Item { const c = CONSUMABLES[pick(['patch', 'patch', 'cell', 'cell', 'medkit', 'flask'], r)]; return { kind: 'consumable', c, count: c.id === 'patch' ? 5 : c.id === 'cell' ? 3 : 1 }; }
/** Chest contents: a weapon with ammo, a consumable, materials. */
export function chestLoot(r: () => number): Item[] {
  const w = randomWeapon(r, 0.12) as Extract<Item, { kind: 'weapon' }>;
  return [w, ammoFor(w.def.ammo, 2), randomConsumable(r), { kind: 'mat', mat: pick(['wood', 'stone', 'metal'] as const, r), count: 30 }];
}
export function floorLoot(r: () => number): Item[] {
  const x = r();
  if (x < 0.5) { const w = randomWeapon(r) as Extract<Item, { kind: 'weapon' }>; return [w, ammoFor(w.def.ammo)]; }
  if (x < 0.8) return [randomConsumable(r)];
  return [ammoFor(pick(['light', 'medium', 'heavy', 'shells'] as const, r))];
}
export function itemLabel(it: Item) {
  if (it.kind === 'weapon') return `${RARITY[it.rarity].name} ${it.def.name}`;
  if (it.kind === 'consumable') return `${it.c.name} ×${it.count}`;
  if (it.kind === 'ammo') return `${it.ammo[0].toUpperCase() + it.ammo.slice(1)} ammo ×${it.count}`;
  return `${it.mat[0].toUpperCase() + it.mat.slice(1)} ×${it.count}`;
}
export function itemColor(it: Item) {
  if (it.kind === 'weapon') return RARITY[it.rarity].color;
  if (it.kind === 'consumable') return it.c.color;
  if (it.kind === 'ammo') return '#e0d39a';
  return it.mat === 'wood' ? '#c08a52' : it.mat === 'stone' ? '#a9abb0' : '#9fc0dc';
}
