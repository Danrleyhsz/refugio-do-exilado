// Usage: npm run test:buildfilter
// Blocos de filtro gerados da build seguida: uniques primeiro, sem duplicar, e o texto
// mesclado continua válido no parser real do app.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire, registerHooks } from 'node:module';

registerHooks({
  resolve: (spec, ctx, next) => (/^\.\.?\//.test(spec) && !path.extname(spec) && ctx.parentURL?.endsWith('.ts') ? next(spec + '.ts', ctx) : next(spec, ctx)),
});
const { buildBlocksText, BUILD_BLOCKS_START, BUILD_BLOCKS_END } = await import('../renderer/src/web/lootfilter/build-blocks.ts');
const require = createRequire(import.meta.url);
const { applyBuildBlocks } = require('../main/src/lootfilter/build-blocks.cjs');
const { parseFilter, serializeFilter } = require('../main/src/lootfilter/filter-parser.cjs');

const stage = {
  id: '1', title: 'Maps', level: 65, levelFrom: 'source', act: null, userLevel: null, skipped: false,
  groups: [], tree: null, notes: '',
  items: [
    { slot: 'gloves', name: '', base: 'Shagreen Gloves', rarity: 'rare', mods: ['+65 to maximum Life'], implicitCount: 0 },
    { slot: 'weapon', name: 'Slivertongue', base: 'Zealot Bow', rarity: 'unique', mods: ['Arrows Fork'], implicitCount: 0 },
    { slot: 'gloves', name: '', base: 'Shagreen Gloves', rarity: 'rare', mods: ['+65 to maximum Life'], implicitCount: 0 },
    { slot: 'belt', name: '', base: '', rarity: 'rare', mods: ['+40 to maximum Life'], implicitCount: 0 },
  ],
};

const blocks = buildBlocksText(stage);
assert.ok(blocks.startsWith(BUILD_BLOCKS_START), 'bloco começa com o marcador');
assert.ok(blocks.includes(BUILD_BLOCKS_END), 'bloco termina com o marcador');
assert.ok(blocks.indexOf('Zealot Bow') < blocks.indexOf('Shagreen Gloves'), 'único vem antes dos raros');
assert.equal(blocks.split('BaseType == "Shagreen Gloves"').length - 1, 1, 'base duplicada gera um bloco só');
assert.ok(blocks.includes('\tRarity Unique'), 'único exige a raridade');
assert.ok(!blocks.includes('BaseType == ""'), 'item sem base não gera bloco');

const sample = fs.readFileSync(path.join(import.meta.dirname, 'fixtures', 'lootfilter-sample.filter'), 'utf8');
const sampleBlocks = parseFilter(sample).blocks.length;
const merged = applyBuildBlocks(sample, blocks);
const parsed = parseFilter(merged);
assert.equal(parsed.blocks.length, sampleBlocks + 2, 'dois blocos novos sobre o filtro de teste');
assert.equal(parsed.blocks[0].lines[0].text, 'Show', 'primeiro bloco é o gerado');
assert.ok(parsed.blocks[0].lines.some((l) => l.text.includes('BaseType == "Zealot Bow"')), 'primeiro bloco é o único da build');
assert.ok(merged.indexOf(BUILD_BLOCKS_START) < merged.indexOf('Show # %D7'), 'blocos gerados antes das regras do filtro');
assert.equal(serializeFilter(parseFilter(merged)), merged, 'texto mesclado sobrevive ao parse/serialize');

const regenerated = applyBuildBlocks(merged, buildBlocksText({ ...stage, title: 'Hybrid Phys' }));
assert.equal(regenerated.split(BUILD_BLOCKS_START).length - 1, 1, 'regenerar substitui em vez de empilhar');

const removed = applyBuildBlocks(merged, null);
assert.ok(!removed.includes(BUILD_BLOCKS_START), 'remover tira o segmento gerado');
assert.ok(removed.includes('Show # %D7'), 'filtro original continua intacto');

console.log('filtro da build: 12 testes OK');
