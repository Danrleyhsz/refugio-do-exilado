// Usage: node scripts/gen-flask-charm-icons.mjs
// Downloads flask/charm base art from PoE2DB (og:image of each base page) into
// renderer/public/icons/bases/ and registers them in equipment-icons.json, whose
// ExileUI-sourced map covers weapons/armour only. Re-runnable; existing files are kept.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(root, 'renderer', 'public', 'data');
const iconsDir = path.join(root, 'renderer', 'public', 'icons', 'bases');
fs.mkdirSync(iconsDir, { recursive: true });

const codes = JSON.parse(fs.readFileSync(path.join(dataDir, 'base-codes.json'), 'utf8'));
const catalog = JSON.parse(fs.readFileSync(path.join(dataDir, 'item-catalog.json'), 'utf8'));
const iconsFile = path.join(dataDir, 'equipment-icons.json');
const icons = JSON.parse(fs.readFileSync(iconsFile, 'utf8'));
icons.names ??= {};

const wanted = new Map(); // display name -> true
for (const [code, name] of Object.entries(codes)) {
  if (/Flask|Charm/.test(code)) wanted.set(name, true);
}
for (const [code, entry] of Object.entries(catalog.uniques ?? {})) {
  if (/Flask|Charm/.test(code) && entry?.name) wanted.set(entry.name, true);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ok = 0;
const failed = [];
for (const name of wanted.keys()) {
  const key = name.toLowerCase();
  if (icons.names[key]) continue;
  try {
    let img = '';
    for (const slug of [name.replace(/\s+/g, '_'), name.replace(/[^A-Za-z0-9]+/g, '_')]) {
      const html = await (await fetch('https://poe2db.tw/us/' + slug, { headers: { 'User-Agent': 'Mozilla/5.0' } })).text();
      img = /property="og:image" content="([^"]+)"/.exec(html)?.[1] ?? '';
      if (img) break;
    }
    if (!img) throw new Error('sem og:image');
    const file = img.split('/').pop();
    const dest = path.join(iconsDir, file);
    if (!fs.existsSync(dest)) {
      const buf = Buffer.from(await (await fetch(img, { headers: { 'User-Agent': 'Mozilla/5.0' } })).arrayBuffer());
      if (!buf.length) throw new Error('imagem vazia');
      fs.writeFileSync(dest, buf);
    }
    icons.names[key] = `icons/bases/${file}`;
    ok++;
  } catch (err) {
    failed.push(`${name}: ${err.message}`);
  }
  await sleep(120);
}

fs.writeFileSync(iconsFile, JSON.stringify(icons, null, 1) + '\n', 'utf8');
console.log(`ícones novos: ${ok} | falhas: ${failed.length}`);
for (const f of failed.slice(0, 10)) console.log('  FALHOU:', f);
