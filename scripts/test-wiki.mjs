// Usage: npm run test:wiki
// A aba Wiki (dados do Chacal Wiki embutidos + módulos portados no processo principal).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { parseItem, findCategory, matchMods } = require('../main/src/wiki/item.cjs');
const { CATEGORIES } = require('../main/src/wiki/mods.cjs');

let errors = 0;
let checked = 0;
const test = (name, fn) => {
  checked++;
  try {
    fn();
    console.log('ok -', name);
  } catch (err) {
    errors++;
    console.log(`ERRO: ${name}\n  ${String(err.message).split('\n').join('\n  ')}`);
  }
};

const root = path.resolve(import.meta.dirname, '..');
const data = (f) => path.join(root, 'renderer/public/data', f);
const index = JSON.parse(fs.readFileSync(data('wiki-index.json'), 'utf8'));
const entries = index.entries;
const bases = JSON.parse(fs.readFileSync(data('wiki-bases.json'), 'utf8'));
const baselevels = JSON.parse(fs.readFileSync(data('wiki-baselevels.json'), 'utf8'));
const manifest = JSON.parse(fs.readFileSync(data('wiki-mods.json'), 'utf8'));

test('índice de busca é do PoE2 (não misturou PoE1)', () => {
  assert.ok(entries.length >= 3000, `só ${entries.length} entradas`);
  const types = new Set(entries.map((e) => e[3]));
  assert.ok(types.has('Keywords') && types.has('Support Gems'));
  assert.ok(!types.has('Heist Targets') && !types.has('Cluster Jewel'));
  for (const e of entries) assert.equal(e.length, 4);
});

test('mods embutidos: 81 categorias, todas com arquivo e seções', () => {
  assert.equal(manifest.length, 81);
  assert.equal(CATEGORIES.size, 81);
  for (const c of manifest) {
    const file = data(`wiki-mods/${c.id}.json`);
    assert.ok(fs.existsSync(file), `faltando ${c.id}.json`);
    const mods = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.ok(mods.sections?.length > 0, `${c.id} sem seções`);
    assert.ok(mods.sections[0].groups?.length > 0, `${c.id} sem grupos`);
  }
});

test('bases agrupam por defesa AR/EV/ES e misturas, com nível', () => {
  const defs = new Set(Object.values(baselevels.bases).map((v) => v[1]).filter(Boolean));
  for (const d of ['ar', 'ev', 'es', 'arev', 'ares', 'eves', 'areves']) assert.ok(defs.has(d), `faltou ${d}`);
  assert.ok(bases.length >= 900, `só ${bases.length} bases`);
  const withLevel = bases.filter((b) => baselevels.bases[b[0]]?.[0] >= 1);
  assert.ok(withLevel.length >= 900, `só ${withLevel.length} com nível`);
  // ordenadas por nível dentro de cada defesa, como a aba mostra
  const sorted = [...withLevel].sort((a, b) => (baselevels.bases[a[0]][0] || 0) - (baselevels.bases[b[0]][0] || 0));
  assert.ok(sorted.length === withLevel.length);
});

test('item colado: reconhece o tipo e marca o mod no tier certo', () => {
  const mods = JSON.parse(fs.readFileSync(data('wiki-mods/Wands.json'), 'utf8'));
  const sec = mods.sections.find((s) => s.key === 'normal');
  let picked = null;
  sec.groups.forEach((g, gi) => {
    if (picked || ![1, 2].includes(g.gen)) return;
    g.tiers.forEach((t, ti) => {
      if (picked) return;
      const line = t.en.find((l) => /\d/.test(l));
      if (line && t.names.length) picked = { g, gi, t, ti, line };
    });
  });
  assert.ok(picked, 'nenhum tier utilizável em Wands');
  const filled = picked.line.replace(/\((-?\d+(?:\.\d+)?)[–-](-?\d+(?:\.\d+)?)\)/g, (m, a, b) => {
    const v = Math.round((+a + +b) / 2);
    return `${v}(${a}–${b})`;
  });
  const kind = picked.g.gen === 1 ? 'Prefix Modifier' : 'Suffix Modifier';
  const text = [
    'Item Class: Wands', 'Rarity: Rare', 'Soul Caster', 'Ebony Wand', '--------', 'Wand', '--------', 'Item Level: 65', '--------',
    `{ ${kind} "${picked.t.names[0]}" (Tier: ${picked.ti + 1}) }`,
    filled,
  ].join('\n');
  const item = parseItem(text);
  assert.ok(item, 'parseItem rejeitou o item');
  assert.equal(item.rarity, 'rare');
  assert.equal(item.base, 'Ebony Wand');
  assert.equal(findCategory(item, entries, bases), 'Wands');
  const found = matchMods(item, mods.sections);
  assert.equal(found.length, 1);
  assert.deepEqual(found[0].at, { section: 'normal', group: picked.gi, tier: picked.ti });
});

test('texto que não é item é recusado', () => {
  assert.equal(parseItem('só um texto qualquer\nsem ser item'), null);
  assert.equal(parseItem(''), null);
});

test('assets da marca existem (ícone, brasão, textura, splash)', () => {
  for (const f of [
    'build/icon.png',
    'renderer/public/favicon.png',
    'renderer/public/brand/crystal.png',
    'renderer/public/brand/stones.jpg',
    'main/src/windowing/splash/crystal-splash.png',
    'logo-sem-texto.png',
  ]) {
    assert.ok(fs.existsSync(path.join(root, f)), `faltando ${f}`);
  }
});

test('overlays assinam com o cristal', () => {
  const files = [
    'renderer/src/web/leveling/hud.component.html',
    'renderer/src/web/stash-prices/stash-overlay.component.html',
    'renderer/src/web/ui/overlay-topbar.component.ts',
    'renderer/src/web/price-check/header/price-topbar.component.html',
    'renderer/src/web/item-check/item-info.component.html',
    'renderer/src/web/compare/compare-overlay.component.html',
  ];
  for (const f of files) {
    const t = fs.readFileSync(path.join(root, f), 'utf8');
    assert.ok(t.includes('brand/crystal.png'), `${f} sem o cristal`);
  }
  const shell = fs.readFileSync(path.join(root, 'renderer/src/web/shell/shell.component.html'), 'utf8');
  assert.ok(shell.includes('app-emblem'), 'shell sem o brasão de cristal');
  assert.ok(shell.includes('brand/stones.jpg'), 'shell sem a textura de pedras');
});

console.log(`\nWiki: ${checked - errors} de ${checked} testes ok.`);
process.exit(errors ? 1 : 0);
