// Usage: node scripts/gen-base-codes.mjs [caminho-do-app.asar-do-EE2]
// Regenerates renderer/public/data/base-codes.json (planner base code -> display name)
// from the installed Exiled Exchange 2 bundle (MIT — see CREDITOS.txt). The planner
// identifies bases by internal codes ("FourBow7"); this table names them for display.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const asarPath =
  process.argv[2] ||
  process.env.EE2_ASAR ||
  'C:\\Users\\Administrator\\AppData\\Local\\Programs\\exiled-exchange-2\\resources\\app.asar';
const text = fs.readFileSync(asarPath).toString('utf8');

const CATS = ['Bow', 'Crossbow', 'Quiver', 'Body', 'Helmet', 'Gloves', 'Boots', 'Belt', 'Ring', 'Amulet',
  'Charm', 'Flask', 'Jewel', 'Wand', 'Sceptre', 'Focus', 'Focii', 'Staff', 'Warstaff', 'Quarterstaff',
  'Spear', 'Talisman', 'Dagger', 'Claw', 'Flail', 'Axe', 'Sword', 'Mace', 'Shield', 'Buckler',
  'Targe', 'SoulCore', 'Tablet', 'Trap'];
const looksLikeName = (name) => name.length <= 48 && name.split(/\s+/).length <= 5 && /^[A-Za-z0-9'’ .-]+$/.test(name);

const pairs = new Map();
for (const m of text.matchAll(/"?\b(Four[A-Za-z0-9]{2,40})"?\s*:\s*"([^"]{1,48})"/g)) {
  const [, code, name] = m;
  if (!CATS.some((c) => code.includes(c)) || !looksLikeName(name)) continue;
  if (!pairs.has(code)) pairs.set(code, name);
}

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'renderer', 'public', 'data', 'base-codes.json');
const sorted = Object.fromEntries([...pairs].sort(([a], [b]) => a.localeCompare(b)));
fs.writeFileSync(out, JSON.stringify(sorted, null, 1) + '\n', 'utf8');
console.log(`${pairs.size} bases gravadas em ${out}`);
