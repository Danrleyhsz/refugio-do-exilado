// Maxroll planner items identify their base by GGG metadata path
// ("Metadata/Items/Armours/BodyArmours/FourBodyDexInt6Endgame") and guide authors
// usually leave example rares unnamed, so there is no display base to show. Derive a
// category label (plus the attributes encoded in the code) instead of falling back to
// a bare "rare item". Pure: tested by `npm run test:follow`.

const CATEGORY: Record<string, string> = {
  Bows: 'Bow',
  Crossbows: 'Crossbow',
  Quivers: 'Quiver',
  BodyArmours: 'Body Armour',
  Helmets: 'Helmet',
  Gloves: 'Gloves',
  Boots: 'Boots',
  Belts: 'Belt',
  Rings: 'Ring',
  Amulets: 'Amulet',
  Charms: 'Charm',
  Flasks: 'Flask',
  Jewels: 'Jewel',
  Wands: 'Wand',
  Sceptres: 'Sceptre',
  Focii: 'Focus',
  Staves: 'Staff',
  Warstaves: 'Warstaff',
  Quarterstaves: 'Quarterstaff',
  Spears: 'Spear',
  Talismans: 'Talisman',
  Daggers: 'Dagger',
  Claws: 'Claw',
  Flails: 'Flail',
  Axes: 'Axe',
  Swords: 'Sword',
  Maces: 'Mace',
  Shields: 'Shield',
  Bucklers: 'Buckler',
  Targes: 'Targe',
  CrestShields: 'Crest Shield',
  TowerShields: 'Tower Shield',
};

function camelWords(segment: string): string {
  return segment
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .trim();
}

export function baseCodeOf(path: string | null | undefined): string {
  if (!path) return '';
  const segs = path.split('/').filter(Boolean);
  return segs[segs.length - 1] ?? '';
}

export function resolveBaseName(path: string | null | undefined, codes: Readonly<Record<string, string>>): string {
  const code = baseCodeOf(path);
  return code ? codes[code] ?? '' : '';
}

export function basePathLabel(path: string | null | undefined, slot = ''): string {
  if (!path) return '';
  // Charms and flasks share the planner's Flasks folder; the slot tells them apart.
  if (slot.startsWith('charm')) return 'Charm';
  const segs = path.split('/').filter(Boolean);
  const code = segs[segs.length - 1] ?? '';
  const category = segs[segs.length - 2] ?? '';
  const label = CATEGORY[category] ?? camelWords(category);
  if (!label) return '';
  const attrs = [...code.matchAll(/(Str|Dex|Int)(?=(?:Str|Dex|Int|Endgame|\d|$))/g)].map((m) => m[1]);
  const unique = [...new Set(attrs)];
  return unique.length ? `${label} (${unique.join('/')})` : label;
}
