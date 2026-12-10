// Usage: npm run test:item-diff
// Comparador direto equipado × novo: mods casam pelo texto sem números, deltas numéricos à parte.
import assert from 'node:assert/strict';
import path from 'node:path';
import { registerHooks } from 'node:module';

registerHooks({
  resolve: (spec, ctx, next) => (/^\.\.?\//.test(spec) && !path.extname(spec) && ctx.parentURL?.endsWith('.ts') ? next(spec + '.ts', ctx) : next(spec, ctx)),
});
const { parseItem } = await import('../renderer/src/parser/item-parser.ts');
const { diffItems, itemScore, resistTotals, verdictOf } = await import('../renderer/src/parser/item-diff.ts');
const { buildFit, buildGemFit, slotCandidates } = await import('../renderer/src/parser/build-fit.ts');
const { createRequire } = await import('node:module');
const { itemClassOf, itemNameOf } = createRequire(import.meta.url)('../main/src/app/item-text.cjs');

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

// Pontuação ponderada + veredito (limiar: 10% do equipado ou 5 pontos).
assert.deepEqual([itemScore(equipped), itemScore(dropped)], [70, 75], 'pontuação ponderada dos dois itens');
assert.equal(verdictOf(itemScore(dropped), itemScore(equipped)), 'same', 'diferença dentro da faixa é parecido');
assert.equal(verdictOf(100, 70), 'better', 'bem acima é melhor');
assert.equal(verdictOf(50, 70), 'worse', 'bem abaixo é pior');
assert.equal(verdictOf(0, 0), 'same', 'sem pontos dos dois lados é parecido');

const strong = parseItem(item(['+200 to maximum Life', '+40% to Fire Resistance', '+40% to Cold Resistance', '+30% à Resistência ao Gelo']));
assert.equal(resistTotals(strong).fire, 40, 'resistência de fogo em inglês');
assert.equal(resistTotals(strong).cold, 70, 'resistências somam em inglês e português');
assert.equal(verdictOf(itemScore(strong), itemScore(equipped)), 'better', 'item bem mais forte vence o veredito');

// Classe e nome do texto copiado (inglês avançado e português simples).
assert.equal(itemClassOf('Item Class: Gloves\nRarity: Rare\n'), 'Gloves', 'classe em inglês');
assert.equal(itemClassOf('Classe do Item: Peitorais\nRaridade: Raro\n'), 'Peitorais', 'classe em português');
assert.equal(itemNameOf('Item Class: Gloves\nRarity: Rare\nOld Gloves\nGauze Wraps\n'), 'Old Gloves', 'nome é a primeira linha útil');

// É da build? (item planejado da etapa × item conferido)
const mk = (cls, name, base, mods) => ({ itemClass: cls, name, base, rarity: 'Rare', mods: mods.map((t) => ({ kind: 'explicit', lines: [[{ text: t }]] })) });
const planned = (slot, name, base, rarity, mods) => ({ slot, name, base, rarity, implicitCount: 0, mods });
assert.deepEqual(slotCandidates(mk('Gloves', 'X', 'Y', [])), ['gloves'], 'luva vai pro espaço de luvas');
assert.deepEqual(slotCandidates(mk('Bows', 'X', 'Y', [])), ['weapon'], 'arco é arma principal');
assert.deepEqual(slotCandidates(mk('Quivers', 'X', 'Y', [])), ['offhand'], 'aljava é mão secundária');

const slivertongue = planned('weapon', 'Slivertongue', 'Zealot Bow', 'unique', ['Arrows Fork']);
assert.equal(buildFit(mk('Bows', 'Slivertongue', 'Zealot Bow', ['+9 to maximum Mana']), [slivertongue])?.verdict, 'exact', 'único planejado é o item da build');

const plaguefinger = planned('gloves', 'Plaguefinger', 'Gauze Wraps', 'unique', ['+50 to Evasion Rating']);
assert.equal(buildFit(mk('Gloves', 'Dropadas', 'Gauze Wraps', ['+40 to Evasion Rating']), [plaguefinger])?.verdict, 'base', 'mesma base do único planejado');

const genericGloves = planned('gloves', '', 'Rawhide Gloves', 'rare', ['+65 to maximum Life', '12% increased Evasion', '+18 to Dexterity']);
const fitGloves = mk('Gloves', 'Dropadas', 'Shagreen Gloves', ['+80 to maximum Life', '12% increased Evasion', '+22 to Dexterity']);
assert.equal(buildFit(fitGloves, [genericGloves])?.verdict, 'fits', 'mods batem com o planejado');

assert.equal(buildFit(mk('Bows', 'Outro Arco', 'Shortbow', ['+9 to maximum Mana']), [slivertongue])?.verdict, 'no', 'arco fora do plano não é da build');

const placeholder = planned('gloves', '', '', 'rare', ['+65 to maximum Life']);
assert.equal(buildFit(mk('Gloves', 'Dropadas', 'Shagreen Gloves', ['+9 to maximum Mana']), [placeholder])?.verdict, 'slot', 'planejado genérico só confirma o espaço');

assert.equal(buildFit(mk('Gloves', 'Dropadas', 'Shagreen Gloves', []), [planned('helmet', 'Elmo', 'Cap', 'rare', [])]), null, 'sem item planejado pro espaço, sem veredito');

// Checklist de gemas: nível atual × nível pedido pelo guia na etapa.
const gemStage = { groups: [{ label: '', enabled: true, gems: [
  { name: 'Poisonburst Arrow', support: false, level: 17, gameId: '' },
  { name: 'Multishot I', support: true, level: 1, gameId: '' },
] }] };
const gemItem = (cls, name, level) => ({ ...mk(cls, name, '', []), itemLevel: level });
assert.equal(buildGemFit(gemItem('Gems', 'Poisonburst Arrow', 14), gemStage)?.state, 'upar', 'gema abaixo do nível do guia é pra upar');
assert.equal(buildGemFit(gemItem('Gems', 'Poisonburst Arrow', 17), gemStage)?.state, 'ready', 'gema no nível do guia está pronta');
assert.equal(buildGemFit(gemItem('Support Gems', 'Multishot I', 1), gemStage)?.state, 'ready', 'suporte no nível pedido');
assert.equal(buildGemFit(gemItem('Gems', 'Frost Bomb', 5), gemStage)?.state, 'not', 'gema fora da etapa não é da build');
assert.equal(buildGemFit(mk('Gloves', 'X', 'Y', []), gemStage), null, 'não-gema não tem checklist');
assert.equal(buildGemFit(gemItem('Gems', 'Poisonburst Arrow', 14), null), null, 'sem etapa seguida, sem checklist');

console.log('comparar dois itens: 37 testes OK');
