// Usage: npm run test:item-diff
// Comparador direto equipado × novo: mods casam pelo texto sem números, deltas numéricos à parte.
import assert from 'node:assert/strict';
import path from 'node:path';
import { registerHooks } from 'node:module';

registerHooks({
  resolve: (spec, ctx, next) => (/^\.\.?\//.test(spec) && !path.extname(spec) && ctx.parentURL?.endsWith('.ts') ? next(spec + '.ts', ctx) : next(spec, ctx)),
});
const { parseItem } = await import('../renderer/src/parser/item-parser.ts');
const { diffItems } = await import('../renderer/src/parser/item-diff.ts');

const item = (lines) => [
  'Item Class: Gloves',
  'Rarity: Rare',
  'Test Gloves',
  'Gauze Wraps',
  '--------',
  'Quality: 10 (augmented)',
  'Armour: 40',
  'Evasion: 52',
  '--------',
  'Item Level: 20',
  '--------',
  ...lines,
].join('\n');

const equipped = parseItem(item(['+65 to maximum Life', '12% increased Evasion', '+18 to Dexterity', '5% increased Attack Speed']));
const dropped = parseItem(item(['+80 to maximum Life', '12% increased Evasion', '+22 to Dexterity', '+9 to maximum Mana'])
  .replace('Armour: 40', 'Armour: 55'));
assert.ok(equipped && dropped, 'itens de teste parseiam');

const d = diffItems(equipped, dropped);
const life = d.common.find((l) => l.textB.includes('maximum Life'));
assert.deepEqual([life?.numsA, life?.numsB], [[65], [80]], 'vida casa pelo modelo e guarda os dois valores');
const evasion = d.common.find((l) => l.textB.includes('increased Evasion'));
assert.deepEqual([evasion?.numsA, evasion?.numsB], [[12], [12]], 'mod igual fica nos comuns');
assert.equal(d.onlyB.length, 1, 'mana só no novo');
assert.ok(d.onlyB[0].text.includes('maximum Mana'));
assert.equal(d.onlyA.length, 1, 'velocidade de ataque só no equipado');
assert.ok(d.onlyA[0].text.includes('Attack Speed'));

const armour = d.props.find((p) => p.label === 'Armour');
assert.deepEqual([armour?.numsA, armour?.numsB], [[40], [55]], 'propriedade comparada por nome');
assert.equal(d.props.length, 2, 'armadura e evasão comparadas');

// Formato avançado (Ctrl+Alt+C): valores com faixa casam pelo número mostrado.
const adv = (lifeLine) => [
  'Item Class: Gloves',
  'Rarity: Rare',
  'Adv Gloves',
  'Gauze Wraps',
  '--------',
  'Item Level: 30',
  '--------',
  '{ Prefix Modifier "Gale" (Tier: 2) }',
  lifeLine,
].join('\n');
const da = diffItems(parseItem(adv('+65(50-65) to maximum Life')), parseItem(adv('+79(65-79) to maximum Life')));
assert.equal(da.common.length, 1, 'mods avançados casam');
assert.deepEqual([da.common[0].numsA, da.common[0].numsB], [[65], [79]], 'valor mostrado do formato avançado');

console.log('comparar dois itens: 9 testes OK');
