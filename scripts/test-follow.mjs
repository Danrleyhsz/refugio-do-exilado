// Usage: npm run test:follow
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire, registerHooks } from 'node:module';

// The app imports TypeScript files without extension.
registerHooks({
  resolve: (spec, ctx, next) => (/^\.\.?\//.test(spec) && !path.extname(spec) && ctx.parentURL?.endsWith('.ts') ? next(spec + '.ts', ctx) : next(spec, ctx)),
});
const stage = await import('../renderer/src/web/builds/follow/follow-stage.ts');
const require = createRequire(import.meta.url);
const model = require('../main/src/follow/follow-model.cjs');
const pobFollow = require('../main/src/follow/pob-follow.cjs');
const pobData = require('../main/src/pob/pob-build-data.cjs');
const maxrollImport = require('../main/src/follow/import-maxroll.cjs');
const followStore = require('../main/src/follow/follow-store.cjs');

const root = path.resolve(import.meta.dirname, '..');
const fixtures = path.join(root, 'scripts', 'fixtures', 'follow');
let errors = 0;
let checked = 0;
const ok = (cond, msg) => {
  checked++;
  if (!cond && ++errors <= 30) console.log('ERRO: ' + msg);
};
const same = (a, b, msg) => ok(JSON.stringify(a) === JSON.stringify(b), `${msg}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`);

// --- level in stage titles (real titles from Mobalytics, Maxroll and PoB builds) ---
const hints = {
  'Até level 14': { level: 1, act: null },
  'Do 15 ao 30': { level: 15, act: null },
  '59+': { level: 59, act: null },
  '60 +': { level: 60, act: null },
  '59+ Flameblast Swap (Opcional)': { level: 59, act: null },
  'Level 15-28 (Act 2)': { level: 15, act: 2 },
  'Level 29-58+ (Act 3+)': { level: 29, act: 3 },
  'Act 1 {1}': { level: null, act: 1 },
  'Ato 3': { level: null, act: 3 },
  'Interludes+ {5}': { level: null, act: null },
  'Leaguestart Absolute Minimum Entry (lvl 70 ish)': { level: 70, act: null },
  'Besos-Maxing Step 1 [ ~500-600 Div ish ]': { level: null, act: null },
  'Medium Budget Step 2': { level: null, act: null },
  'Early Endgame (Grenades)': { level: null, act: null },
  'Lvl 40-60': { level: 40, act: null },
  '': { level: null, act: null },
};
for (const [t, want] of Object.entries(hints)) same(model.levelHints(t), want, `nível no título "${t}"`);
same(model.cleanTitle('  Act 1 {1} '), 'Act 1', 'tira a marca {n} do título');

// --- equipment slots from every source ---
const slots = { 'Weapon 1': 'weapon', 'Weapon 2': 'offhand', 'Body Armour': 'body', 'Ring 2': 'ring2', mainHand: 'weapon', offHand: 'offhand', leftRing: 'ring1', rightRing: 'ring2', extraRing: 'ring3', 'Flask 1': 'flask1', charm2: 'charm2', 'Weapon 1 Swap': null, 'Arm 1': null };
for (const [name, want] of Object.entries(slots)) same(model.slotOf(name), want, `espaço "${name}"`);

// --- makeStage / makeBuild ---
const s1 = model.makeStage({ id: 1, title: 'Do 15 ao 30', groups: [{ label: '', enabled: true, gems: [] }], items: [{ slot: 'belt', name: '' }] });
same([s1.level, s1.levelFrom, s1.groups.length, s1.items.length, s1.tree], [15, 'title', 0, 0, null], 'etapa limpa grupos e itens vazios');
const s2 = model.makeStage({ id: 2, title: 'Endgame', level: 68 });
same([s2.level, s2.levelFrom], [68, 'source'], 'nível da fonte ganha do título');
ok(model.makeStage({ title: 'x', level: 0 }).level === null, 'nível 0 é ignorado');
const empty = model.makeBuild({ stages: [model.makeStage({ title: 'nada' })] });
same(empty.stages.length, 0, 'etapa sem conteúdo some da build');

// --- Maxroll: faixa no título da variante vence o minLevel do perfil ---
const step = (name, gemId) => ({ name, skills: [{ gems: [{ id: gemId }] }] });
const planner = {
  name: 'Poisonburst Arrow Pathfinder',
  data: {
    profiles: [{
      name: '', ascendancy: 'Ranger1', buildMetadata: { minLevel: 1 },
      skills: { steps: [step('Campaign: Level 1-22', 'LightningArrow'), step('Campaign: 22-35', 'PoisonburstArrow'), step('Campaign: 35+', 'PoisonburstArrow')] },
    }],
    items: {},
  },
};
const mb = maxrollImport.buildFromMaxrollPlanner(planner, { id: 'test-maxroll', importedAt: 1 });
same(mb.stages.map((s) => [s.title, s.level, s.levelFrom]), [
  ['Campaign: Level 1-22', 1, 'source'],
  ['Campaign: 22-35', 22, 'title'],
  ['Campaign: 35+', 35, 'title'],
], 'Maxroll: etapas da campanha nos níveis 1/22/35 pelo título');

// --- build já importada: reparo no carregamento, sem tocar nível do usuário ---
const rawStage = (extra = {}) => ({
  id: '1', title: 'Campaign: 22-35', level: 1, levelFrom: 'source', act: null, userLevel: null, skipped: false,
  groups: [{ label: '', enabled: true, gems: [{ name: 'Poisonburst Arrow', support: false, level: 20, gameId: '' }] }],
  tree: null, items: [], notes: '', ...extra,
});
const cleanedStage = (extra = {}) => followStore.cleanBuild({
  format: 1, id: 'test1', name: 'x', className: 'Ranger', ascendancy: '',
  source: { kind: 'maxroll', url: '' }, importedAt: 1, notes: '', stages: [rawStage(extra)], pob: null,
}).stages[0];
same([cleanedStage().level, cleanedStage().levelFrom], [22, 'title'], 'build antiga: nível reparado pelo título ao carregar');
same([cleanedStage({ userLevel: 40 }).level, cleanedStage({ userLevel: 40 }).userLevel], [1, 40], 'nível digitado pelo usuário não é tocado');

// --- unnamed planner rares: category label derived from the metadata base path ---
const { basePathLabel, baseCodeOf, resolveBaseName } = await import('../renderer/src/web/builds/follow/base-path.ts');
same(basePathLabel('Metadata/Items/Weapons/TwoHandWeapons/Bows/FourBow7'), 'Bow', 'arco sem nome vira Bow');
same(basePathLabel('Metadata/Items/Armours/BodyArmours/FourBodyDexInt6Endgame'), 'Body Armour (Dex/Int)', 'peitoral com atributos do código');
same(basePathLabel('Metadata/Items/Armours/Helmets/FourHelmetDex7Endgame'), 'Helmet (Dex)', 'elmo de dex');
same(basePathLabel('Metadata/Items/Quivers/FourQuiver11'), 'Quiver', 'aljava sem atributo no código');
same(basePathLabel('Metadata/Items/Armours/Gloves/FourGlovesStrInt1'), 'Gloves (Str/Int)', 'luvas str/int');
same(basePathLabel('Metadata/Items/Flasks/FourCharm6', 'charm1'), 'Charm', 'charm rotulado pelo slot, não pela pasta');
same(basePathLabel(''), '', 'sem caminho, sem rótulo');
same(basePathLabel(undefined), '', 'caminho ausente, sem rótulo');
same(baseCodeOf('Metadata/Items/Weapons/TwoHandWeapons/Bows/FourBow7'), 'FourBow7', 'código é o último segmento');
same(resolveBaseName('Metadata/Items/Weapons/TwoHandWeapons/Bows/FourBow7', { FourBow7: 'Cultist Bow' }), 'Cultist Bow', 'nome real resolve pelo mapa');
same(resolveBaseName('Metadata/Items/Weapons/TwoHandWeapons/Bows/FourBow7', {}), '', 'código fora do mapa não inventa nome');

const withBasePath = followStore.cleanBuild({
  format: 1, id: 'test2', name: 'x', className: 'Ranger', ascendancy: '',
  source: { kind: 'maxroll', url: '' }, importedAt: 1, notes: '',
  stages: [{ ...rawStage({}), items: [{ slot: 'body', name: '', base: '', basePath: 'Metadata/Items/Armours/BodyArmours/FourBodyDex12', rarity: 'rare', mods: ['+65 to maximum Life'], implicitCount: 0 }] }],
  pob: null,
});
same(withBasePath.stages[0].items[0].basePath, 'Metadata/Items/Armours/BodyArmours/FourBodyDex12', 'caminho da base sobrevive ao carregar');
const badBasePath = followStore.cleanBuild({
  format: 1, id: 'test2', name: 'x', className: 'Ranger', ascendancy: '',
  source: { kind: 'maxroll', url: '' }, importedAt: 1, notes: '',
  stages: [{ ...rawStage({}), items: [{ slot: 'body', name: '', base: '', basePath: 'C:\\Users\\x\\file', rarity: 'rare', mods: ['+65 to maximum Life'], implicitCount: 0 }] }],
  pob: null,
});
same(badBasePath.stages[0].items[0].basePath, undefined, 'caminho fora do padrão é descartado');

// --- PoB items and notes ---
const item = pobData.parseItem(`Rarity: RARE
Rapture Spiral
Mnemonic Ring
Unique ID: abc
Item Level: 82
LevelReq: 57
Implicits: 1
{crafted}8% increased maximum Mana
24% increased Cast Speed
Corrupted
<ModRange id="1" range="0.5"/>`);
same(item, { name: 'Rapture Spiral', base: 'Mnemonic Ring', rarity: 'rare', mods: ['8% increased maximum Mana', '24% increased Cast Speed'], implicitCount: 1 }, 'item raro do PoB');
const magic = pobData.parseItem('Rarity: MAGIC\nClinician&apos;s Silver Charm\nImplicits: 0\n35% increased Duration');
same([magic.name, magic.base, magic.mods], ["Clinician's Silver Charm", "Clinician's Silver Charm", ['35% increased Duration']], 'item mágico: base = nome');
same(pobData.parseNotes('<PathOfBuilding2><Notes>^xFF0000Fogo^7 acima de 30%\n\n\n\nfim</Notes></PathOfBuilding2>'), 'Fogo acima de 30%\n\nfim', 'notas sem cores do PoB');
same(pobData.parseNotes('<Notes>\n\t\t\n\t</Notes>'), '', 'notas vazias');

// --- PoB build with one stage (the author's Stormweaver) ---
const code = fs.readFileSync(path.join(fixtures, 'pob-zahduk.txt'), 'utf8').trim();
const xml = zlib.inflateSync(Buffer.from(code.replace(/-/g, '+').replace(/_/g, '/'), 'base64')).toString('utf8');
same(xml.replace(/\r\n/g, '\n'), fs.readFileSync(path.join(fixtures, 'pob-zahduk.xml'), 'utf8').replace(/\r\n/g, '\n'), 'código do PoB = XML salvo');
const sorc = pobFollow.buildFromPobXml(xml, { id: 'sorc', importedAt: 1 });
same([sorc.className, sorc.ascendancy, sorc.stages.length, sorc.notes], ['Sorceress', 'Stormweaver', 1, ''], 'build do PoB sem etapas');
const st = sorc.stages[0];
same([st.groups.length, st.tree?.nodes.length, st.items.length], [12, 156, 12], 'gemas, árvore e itens da etapa única');
same(st.groups[0].gems.map((g) => g.name), ['Elemental Storm', 'Blind II', 'Cooldown Recovery II', 'Magnified Area II', 'Slow Potency', 'Execute III'], 'primeiro grupo de gemas');
const belt = st.items.find((i) => i.slot === 'belt');
same([belt?.name, belt?.base, belt?.rarity, belt?.implicitCount], ['Headhunter', 'Heavy Belt', 'unique', 2], 'cinto único');
ok(st.items.every((i) => model.SLOT_ORDER.includes(i.slot) || /^(flask|charm)\d$/.test(i.slot)), 'todos os espaços conhecidos (troca de arma fica de fora)');

// --- stage pairing by title, by position and shared single sets ---
const pairs = pobFollow.pairStages(
  [{ title: 'Act 1' }, { title: 'Act 2' }, { title: 'Endgame' }],
  [{ title: 'endgame' }, { title: 'act 1' }, { title: 'ACT 2' }],
  [{ title: 'Default' }],
);
same(
  pairs.map((p) => [p.title, p.spec.title, p.itemSet.title]),
  [
    ['Act 1', 'act 1', 'Default'],
    ['Act 2', 'ACT 2', 'Default'],
    ['Endgame', 'endgame', 'Default'],
  ],
  'junta árvore pelo título e divide o conjunto único de itens',
);
same(
  pobFollow.pairStages([{ title: 'A' }, { title: 'B' }], [{ title: 'x' }, { title: 'y' }], []).map((p) => [p.spec.title, p.itemSet]),
  [
    ['x', null],
    ['y', null],
  ],
  'sem título igual, junta pela posição',
);
same(pobFollow.pairStages([{ title: 'A' }], [{ title: '1' }, { title: '2' }, { title: '3' }], []).length, 3, 'a lista mais longa manda');

// --- current stage by level ---
const areas = JSON.parse(fs.readFileSync(path.join(root, 'renderer/public/data/areas.json'), 'utf8')).areas;
const acts = stage.actStarts(areas);
same([acts.get(1), acts.get(2), acts.get(3), acts.get(4), acts.get(5)], [1, 13, 28, 41, undefined], 'nível de início de cada ato (areas.json)');
const mk = (title, extra = {}) => ({ ...model.makeStage({ title, groups: [{ label: '', enabled: true, gems: [{ name: title, support: false, level: 1, gameId: '' }] }] }), ...extra });
const mob = [mk('Até level 14'), mk('Do 15 ao 30'), mk('Do 31 ao 51'), mk('59+'), mk('Early Endgame'), mk('Medium Budget')];
same([0, 1, 14, 15, 30, 31, 58, 59, 90].map((lv) => stage.currentStageIndex(mob, lv, acts)), [0, 0, 0, 1, 1, 2, 2, 3, 3], 'etapa de cada nível');
same(stage.currentStageIndex(mob, null, acts), 0, 'sem nível: primeira etapa');
same(stage.currentStageIndex([], 10, acts), -1, 'sem etapas');
same(stage.nextStageStart(mob, 20, acts), 31, 'próxima etapa');
same(stage.nextStageStart(mob, 70, acts), null, 'sem próxima etapa');
const byAct = [mk('Act 1 {1}'), mk('Act 2 {2}'), mk('Act 3 {3}'), mk('Interludes+ {5}')];
same([1, 12, 13, 27, 28, 60].map((lv) => stage.currentStageIndex(byAct, lv, acts)), [0, 0, 1, 1, 2, 2], 'etapa pelo ato');
const typed = [mk('Act 1'), mk('Medium Budget', { userLevel: 70 })];
same(stage.currentStageIndex(typed, 75, acts), 1, 'nível digitado pelo jogador vale');
same(stage.enteredStage(mob, 14, 15, acts), 1, 'subir 14 → 15 entra na etapa 2');
same(stage.enteredStage(mob, 15, 16, acts), null, 'subir dentro da etapa não avisa');
same(stage.enteredStage(mob, null, 15, acts), null, 'primeiro nível lido não avisa');
same(stage.enteredStage(mob, 30, 29, acts), null, 'nível menor (outro personagem) não avisa');

// --- what changed between stages ---
const a = { ...mk('a'), groups: [{ label: '', enabled: true, gems: [{ name: 'Ice Shot', support: false, level: 1, gameId: '' }, { name: 'Pierce I', support: true, level: 1, gameId: '' }] }], tree: { version: '0_5', nodes: [1, 2] } };
const b = { ...mk('b'), groups: [{ label: '', enabled: true, gems: [{ name: 'Ice Shot', support: false, level: 1, gameId: '' }, { name: 'Chain', support: true, level: 1, gameId: '' }] }], tree: { version: '0_5', nodes: [1, 2, 3, 4] } };
same(stage.diffStages(a, b), { addedGems: ['Chain'], removedGems: ['Pierce I'], addedNodes: 2 }, 'o que mudou da etapa anterior');
same(stage.diffStages(null, b), { addedGems: [], removedGems: [], addedNodes: 0 }, 'primeira etapa não tem diferença');

// --- one build for the whole app: followed build = Upgrader build (PoB file), Caps / Alt+T sets ---
const followPob = require('../main/src/follow/follow-pob.cjs');
const mobalytics = require('../main/src/follow/import-mobalytics.cjs');
ok(pobFollow.pobXmlOf(sorc) === xml, 'build do PoB guarda o XML para o Upgrader');
const mobDoc = (f) => JSON.parse(fs.readFileSync(path.join(fixtures, f), 'utf8')).document;
const mobWithPob = mobalytics.buildFromMobalyticsDoc(mobDoc('mobalytics-public-many-stages.json'), { id: 'm1' });
ok(mobWithPob.stages.length > 1 && pobFollow.pobXmlOf(mobWithPob).startsWith('<'), 'Mobalytics com PoB: etapas do site e PoB para o Upgrader');
same(pobFollow.pobXmlOf(mobalytics.buildFromMobalyticsDoc(mobDoc('mobalytics-public-act-titles.json'), { id: 'm2' })), '', 'Mobalytics sem PoB: sem build no Upgrader');

const twoStages = { ...pobFollow.buildFromPobXml(xml, { id: 'p1' }) };
const typedBuild = { ...twoStages, name: 'Minha Sorc', stages: twoStages.stages.map((s) => ({ ...s, userLevel: 42 })), pob: { profileId: 'pob-1', xmlPath: 'C:/x/b.xml', mtimeMs: 1 } };
const again = followPob.refreshFromXml(typedBuild, xml.replace('Elemental Storm', 'Spark'), 2);
same([again.name, again.stages[0].userLevel, again.pob.mtimeMs, again.pob.profileId], ['Minha Sorc', 42, 2, 'pob-1'], 'PoB editado: nome, nível digitado e ligação continuam');
ok(again.stages[0].groups[0].gems[0].name === 'Spark', 'PoB editado: etapas lidas de novo');

const mobLinked = { ...mobWithPob, pob: { profileId: 'm1', xmlPath: 'C:/x/m.xml', mtimeMs: 1 } };
const mobAgain = followPob.refreshFromXml(mobLinked, xml, 9);
same([mobAgain.stages.length, mobAgain.pob.mtimeMs], [mobWithPob.stages.length, 9], 'Mobalytics com PoB: PoB editado não troca as etapas do site');

const prof = followPob.fromProfile({ id: 'pob-9', name: 'Do Upgrader', xmlPath: 'C:/x/u.xml' }, xml, { id: 'f9', importedAt: 5, mtimeMs: 7 });
same([prof.id, prof.name, prof.source.kind, prof.pob], ['f9', 'Do Upgrader', 'pob', { profileId: 'pob-9', xmlPath: 'C:/x/u.xml', mtimeMs: 7 }], 'escolher no Upgrader segue a build');

const sets = followPob.toBuildData({ id: 'b', name: 'B', className: 'Ranger', ascendancy: 'Deadeye', stages: [mob[0], { ...mob[1], tree: { version: '', nodes: [1, 2] } }, mob[2]] }, 2, (n) => `Etapa ${n}`);
same(sets.skillSets.map((x) => [x.id, x.active]), [[1, false], [2, false], [3, true]], 'Caps: um conjunto por etapa, começando na etapa do nível');
same(sets.treeSpecs.map((t) => [t.id, t.active, t.treeVersion]), [[2, true, '']], 'Alt+T: árvore da etapa do nível ou a última antes dela');
same(followPob.toBuildData({ id: 'b', name: 'B', className: '', ascendancy: '', stages: [{ ...mob[0], title: '' }] }, -1, (n) => `Etapa ${n}`).skillSets[0].title, 'Etapa 1', 'etapa sem título ganha nome');

ok(followPob.pobPathAllowed('C:/app/pob-builds/follow-x.xml', [], 'C:/app/pob-builds'), 'lê PoB da pasta do app');
ok(followPob.pobPathAllowed('D:/PoB/Builds/Minha.xml', [{ xmlPath: 'D:/PoB/Builds/Minha.xml' }], 'C:/app/pob-builds'), 'lê PoB que o jogador adicionou');
ok(!followPob.pobPathAllowed('C:/Windows/win.ini', [], 'C:/app/pob-builds'), 'não lê outro arquivo');
ok(!followPob.pobPathAllowed('C:/outra/b.xml', [{ xmlPath: 'C:/x/b.xml' }], 'C:/app/pob-builds'), 'não lê XML fora da lista');

// --- skipped stages (branches of the build the player does not take) ---
const sk = [mob[0], { ...mob[1], skipped: true }, mob[2], mob[3]];
same([20, 40].map((lv) => stage.currentStageIndex(sk, lv, acts)), [0, 2], 'etapa pulada nunca é a atual');
same(stage.nextStageStart(sk, 10, acts), mob[2].level ?? stage.stageStart(mob[2], acts), 'próxima etapa ignora a pulada');
same(stage.previousStage(sk, 2)?.id, mob[0].id, 'compara com a etapa antes da pulada');
same(stage.enteredStage(sk, 14, 15, acts), null, 'subir para uma etapa pulada não avisa');
const skSets = followPob.toBuildData({ id: 'b', name: 'B', className: '', ascendancy: '', stages: sk }, 1, (n) => `Etapa ${n}`);
same([skSets.skillSets.length, skSets.skillSets.findIndex((x) => x.active)], [3, 1], 'Caps sem a etapa pulada, na etapa do card');
const store = require('../main/src/follow/follow-store.cjs');
const skBuild = { id: 'sk1', stages: mob.map((x, i) => ({ ...x, id: 's' + i, skipped: false })) };
same(store.withStageSkip(skBuild, 's1', true)?.stages.map((x) => x.skipped), mob.map((_, i) => i === 1), 'pular uma etapa');
same(store.withStageSkip(skBuild, 'nada', true), null, 'pular etapa que não existe');
const oneLeft = { id: 'o', stages: [{ id: 'a', skipped: true }, { id: 'b', skipped: false }] };
same([store.withStageSkip(oneLeft, 'b', true), store.withStageSkip(oneLeft, 'a', false)?.stages[0].skipped], [null, false], 'a última etapa não pode ser pulada');

// --- notice: new supports grouped by skill ---
const ng = (name, support = false) => ({ name, support, level: null, gameId: '' });
const ns = (groups) => ({ groups: groups.map((gems) => ({ label: '', enabled: true, gems })) });
const before = ns([[ng('Explosive Grenade'), ng('Multishot I', true)], [ng('Herald of Ash')]]);
const after = ns([[ng('Explosive Grenade'), ng('Multishot II', true), ng('Short Fuse I', true)], [ng('Herald of Ash')], [ng('Oil Grenade'), ng('Brutality I', true)], [ng('Pounce'), ng('Multishot II', true)]]);
same(stage.noticeGroups(before, after), [
  { skill: 'Oil Grenade', isNew: true, supports: ['Brutality I'] },
  { skill: 'Pounce', isNew: true, supports: ['Multishot II'] },
  { skill: 'Explosive Grenade', isNew: false, supports: ['Multishot II', 'Short Fuse I'] },
], 'aviso: skills novas primeiro, suportes novos de cada skill, skill sem mudança fica fora');
same(stage.noticeGroups(null, after), [], 'aviso: primeira etapa não tem grupos');
const twoLinks = ns([[ng('Explosive Grenade'), ng('Multishot I', true)], [ng('Explosive Grenade'), ng('Short Fuse I', true)], [ng('Herald of Ash')]]);
const offGroup = { groups: [...twoLinks.groups, { label: 'Swap', enabled: false, gems: [ng('Flame Blast'), ng('Brutality I', true)] }] };
same(stage.noticeGroups(twoLinks, offGroup), [], 'aviso: grupo desligado no PoB não conta como novo');
same([stage.diffStages(twoLinks, offGroup).addedGems, stage.diffStages(offGroup, twoLinks).removedGems], [[], []], 'grupo desligado não entra nem sai');
const turnedOff = { groups: twoLinks.groups.map((g, i) => (i === 2 ? { ...g, enabled: false } : g)) };
same(stage.diffStages(twoLinks, turnedOff).removedGems, ['Herald of Ash'], 'grupo que foi desligado conta como saída');
same(stage.noticeGroups(before, twoLinks), [{ skill: 'Explosive Grenade', isNew: false, supports: ['Short Fuse I'] }], 'aviso: mesma skill em dois grupos junta os suportes');

// --- Alt+B card: the same stage as the main window ---
const view = await import('../renderer/src/web/builds/follow/card/follow-card-view.ts');
const lv = (level) => ({ groups: [], level, act: null, userLevel: null, title: '' });
const order = [lv(1), lv(15), lv(30), lv(null), lv(59)];
const startsOf = order.map((x) => stage.stageStart(x, acts));
for (const level of [null, 1, 14, 15, 29, 30, 58, 59, 90]) {
  same(view.levelStageIndex(startsOf, level), stage.currentStageIndex(order, level, acts), `card e janela na mesma etapa no nível ${level}`);
}
same([view.nextStart(startsOf, 1), view.nextStart(startsOf, 4), view.nextStart(startsOf, 3)], [30, null, null], 'card: próximo nível de etapa');
same([view.stageProgress(15, 30, 15), view.stageProgress(15, 30, 22.5), view.stageProgress(15, 30, 40), view.stageProgress(15, null, 20)], [0, 0.5, 1, null], 'card: barra da etapa');
same([view.gemColor('red'), view.gemColor('purple'), view.gemColor(undefined)], ['red', 'white', 'white'], 'card: cor da gema');

// --- what the main window sends to the card and the notice ---
const payloads = require('../main/src/follow/follow-payloads.cjs');
const clean = payloads.cleanFollowNotice({ level: '22', fromLevel: null, toLevel: '', addedNodes: -3, addedGems: ['A', 5], groups: [null, { skill: 'X', isNew: 'yes', supports: 'no' }], buildName: 'x'.repeat(500) });
same([clean.level, clean.fromLevel, clean.toLevel, clean.addedNodes, clean.addedGems, clean.groups, clean.buildName.length], [22, 22, null, 0, ['A', '5'], [{ skill: 'X', isNew: false, supports: [] }], 200], 'aviso: dados limpos');
same([payloads.cleanFollowNotice(null), payloads.cleanFollowNotice({ level: null }), payloads.cleanFollowNotice({ level: 'abc' })], [null, null, null], 'aviso: sem nível é recusado');
same(payloads.cleanFollowNotice({ level: 30, fromLevel: 29.6, toLevel: 44 }).toLevel, 44, 'aviso: faixa de níveis');
const many = Array.from({ length: payloads.MAX_STAGES + 1 }, () => ({}));
same(
  [{ build: null, starts: [] }, { build: { stages: [] }, starts: [] }, { build: { stages: many }, starts: [] }, { build: null }, null, { build: 'x', starts: [] }].map(payloads.validCardState),
  [true, true, false, false, false, false],
  'card: estado aceito só quando faz sentido',
);

console.log(errors ? `${errors} erro(s) em ${checked} conferências` : `seguir build: ${checked} conferências OK`);
process.exit(errors ? 1 : 0);
