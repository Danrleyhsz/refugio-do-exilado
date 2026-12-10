// Portado do Chacal Wiki (ChacalCoach, v0.9.12) — ver CREDITOS.txt. Sem alterações de lógica.
"use strict";
// Le o texto que o PoE2 copia de um item (jogo em ingles ou portugues),
// descobre o tipo dele e acha os mods dele na lista do poe2db.
const { CATEGORIES, shapeLine, ranges } = require("./mods.cjs");

const WORDS = {
  en: {
    cls: "Item Class: ", rarity: "Rarity: ", level: "Item Level: ", quality: "Quality: ", stack: "Stack Size: ", unidentified: /^Unidentified/, corrupted: /^(Twice )?Corrupted$/,
    cannotUse: /^You cannot use this item/, prefix: "Prefix Modifier", suffix: "Suffix Modifier", implicit: "Implicit Modifier", unique: "Unique Modifier",
    defences: { str: "Armour: ", dex: "Evasion Rating: ", int: "Energy Shield: " },
    rarities: { Normal: "normal", Magic: "magic", Rare: "rare", Unique: "unique", Currency: "currency", Gem: "gem" },
  },
  pt: {
    cls: "Classe do Item: ", rarity: "Raridade: ", level: "Nível do Item: ", quality: "Qualidade: ", stack: "Tamanho da Pilha: ", unidentified: /^Sem Identificação/, corrupted: /^Corrompido( Duas Vezes)?$/,
    cannotUse: /^Você não pode usar este item/, prefix: "Modificador de Prefixo", suffix: "Modificador de Sufixo", implicit: "Modificador Implícito", unique: "Modificador Único",
    defences: { str: "Armadura: ", dex: "Evasão: ", int: "Escudo de Energia: " },
    rarities: { Normal: "normal", Mágico: "magic", Raro: "rare", Único: "unique", Moeda: "currency", Gema: "gem" },
  },
};
const SPLIT = /^-{4,}$/;

const isItem = (text) => typeof text === "string" && text.length < 20000 && Object.values(WORDS).some((w) => text.trimStart().startsWith(w.cls));

// "Adds 1(1-4) to 50(46-66)" -> [[1,1,4],[50,46,66]]: valor e faixa do tier (copia avancada)
const rollsOf = (line) =>
  [...line.matchAll(/([-+]?\d[\d.]*)\(([-+]?\d[\d.]*)[-–—]([-+]?\d[\d.]*)\)/g)].map((m) => {
    const [v, a, b] = [+m[1], +m[2], +m[3]].map(Math.abs);
    return [v, Math.min(a, b), Math.max(a, b)];
  });

// "48(50-46)% reduced (desecrated)" -> "48% reduced"
const cleanLine = (line) =>
  line
    .replace(/(\d)\([-+]?\d[\d.]*(?:[-–—][-+]?\d[\d.]*)?\)/g, "$1")
    .replace(/ [—–] (Unscalable Value|Valor não escalável)$/i, "")
    .replace(/( \([\p{L} ]+\))+$/u, "")
    .replace(/—/g, "–")
    .trim();

function parseItem(text) {
  if (!isItem(text)) return null;
  const lang = text.trimStart().startsWith(WORDS.en.cls) ? "en" : "pt";
  const w = WORDS[lang];
  const sections = [[]];
  for (const raw of text.trim().split(/\r?\n/)) {
    const line = raw.trim();
    if (SPLIT.test(line)) sections.push([]);
    else if (line) sections[sections.length - 1].push(line);
  }
  const value = (key) => {
    const line = sections.flat().find((l) => l.startsWith(key));
    return line === undefined ? "" : line.slice(key.length).trim();
  };
  let names = sections[0].filter((l) => !l.startsWith(w.cls) && !l.startsWith(w.rarity));
  if (names.some((l) => w.cannotUse.test(l))) {
    names = names.filter((l) => !w.cannotUse.test(l));
    if (!names.length) names = sections[1] || [];
  }
  const lines = sections.flat();
  const item = {
    lang,
    cls: value(w.cls),
    rarity: w.rarities[value(w.rarity)] || "other",
    name: names[0] || "",
    base: names[names.length - 1] || "",
    level: parseInt(value(w.level), 10) || 0,
    stack: parseInt(value(w.stack).replace(/[.,\s]/g, ""), 10) || 1, // "1.234/40" -> 1234
    corrupted: lines.some((l) => w.corrupted.test(l)),
    unidentified: lines.some((l) => w.unidentified.test(l)),
    defences: Object.keys(w.defences).filter((k) => parseInt(value(w.defences[k]), 10) > 0).join("_"),
    quality: parseInt(value(w.quality), 10) || 0, // "+20% (augmented)" -> 20
    // Armadura, Evasao e Escudo de Energia como aparecem no item
    def: { ar: parseInt(value(w.defences.str), 10) || 0, ev: parseInt(value(w.defences.dex), 10) || 0, es: parseInt(value(w.defences.int), 10) || 0 },
    advanced: false,
    mods: [],
    implicits: [], // linhas de cada implicito (usadas na busca do trade)
    uniqueMods: [], // linhas de cada mod de item unico (usadas na busca do trade)
    implicitRolls: [], // faixas de cada linha (mesma ordem de implicits)
    uniqueRolls: [], // faixas de cada linha (mesma ordem de uniqueMods)
  };
  for (const section of sections.slice(1)) {
    let mod = null;
    let note = false; // explicacao entre parenteses, que pode ocupar varias linhas
    for (const line of section) {
      if (line.startsWith("{")) {
        mod = null;
        const head = line.slice(1).split("—")[0];
        const gen = head.includes(w.prefix) ? 1 : head.includes(w.suffix) ? 2 : 0;
        if (!gen && head.includes(w.implicit)) {
          mod = { lines: [], rolls: [] };
          item.implicits.push(mod.lines);
          item.implicitRolls.push(mod.rolls);
          continue;
        }
        if (!gen && head.includes(w.unique)) {
          mod = { lines: [], rolls: [] };
          item.uniqueMods.push(mod.lines);
          item.uniqueRolls.push(mod.rolls);
          continue;
        }
        if (!gen) continue;
        item.advanced = true;
        const name = /"([^"]*)"/.exec(head);
        const tier = /\((?:Tier|Nível): (\d+)\)/.exec(head);
        mod = { gen, name: name ? name[1] : "", gameTier: tier ? +tier[1] : 0, lines: [], rolls: [] };
        item.mods.push(mod);
        continue;
      }
      if (!mod) continue;
      if (note || line.startsWith("(")) {
        // "(5-8)% ..." e valor; "(texto explicando)" e explicacao
        if (note || /^\(\D/.test(line)) {
          note = !line.endsWith(")");
          continue;
        }
      }
      mod.lines.push(cleanLine(line));
      mod.rolls.push(rollsOf(line));
    }
  }
  return item;
}

// ---------- Tipo do item ----------

const norm = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/precursor /g, "").trim();

// entries = lista de busca; bases = [[nome EN, nome PT, atributo], ...]
function findCategory(item, entries, bases) {
  const wanted = norm(item.cls);
  const names = new Map(entries.map((e) => [e[0], [e[1], e[2]]]));
  const classes = new Set([...CATEGORIES.values()].map((c) => c.cls));
  const alias = { Tablet: ["Tablet", "Tablets"], Waystones: ["Waystones", "Waystone"] };
  const cls = [...classes].find((c) => {
    const ids = alias[c] || [c];
    return ids.some((id) => [id.replace(/_/g, " "), ...(names.get(id) || [])].some((n) => norm(n) === wanted));
  });
  if (!cls) return null;
  const list = [...CATEGORIES.values()].filter((c) => c.cls === cls);
  if (list.length === 1 && list[0].id === cls) return cls;
  const title = norm(`${item.name} ${item.base}`);
  if (cls === "Waystones") {
    const tier = /\((?:tier|nivel) (\d+)\)/.exec(title);
    return tier ? `Waystones_${+tier[1] <= 5 ? "low" : +tier[1] <= 10 ? "mid" : "top"}_tier` : null;
  }
  if (list[0].attr) {
    const base = norm(item.base);
    const has = (n) => ` ${base} `.includes(` ${norm(n)} `);
    let best = null;
    for (const b of bases) {
      const n = has(b[0]) ? b[0] : has(b[1]) ? b[1] : "";
      if (n && (!best || n.length > best.n.length)) best = { n, attr: b[2] };
    }
    // Base nova, fora da tabela: usa as defesas do item
    const attr = best ? best.attr : item.defences;
    const found = list.find((c) => c.attr === attr);
    return found ? found.id : null;
  }
  // Joias, tabuas e reliquias: o nome da base diz o tipo ("Time-Lost Ruby" antes de "Ruby")
  let best = null;
  for (const c of list) {
    for (const n of names.get(c.id) || [c.id.replace(/_/g, " ")]) {
      if (title.includes(norm(n)) && (!best || n.length > best.n.length)) best = { n, id: c.id };
    }
  }
  return best ? best.id : null;
}

// ---------- Mods que ja estao no item ----------

function scoreTier(mod, tier, lang) {
  const lines = lang === "pt" ? tier.pt : tier.en;
  if (!lines) return 0;
  const named = !!mod.name && (lang === "pt" ? tier.ptNames : tier.names).includes(mod.name);
  const left = lines.map((l) => [shapeLine(l), ranges(l)]);
  const total = left.length;
  let inRange = true;
  for (const line of mod.lines) {
    const i = left.findIndex(([s]) => s === shapeLine(line));
    if (i < 0) return 0;
    const [, want] = left.splice(i, 1)[0];
    const got = ranges(line);
    if (got.some(([v], k) => !want[k] || v < want[k][0] || v > want[k][1])) inRange = false;
  }
  // Waystones: o poe2db mostra linhas extras que o item nao traz; so vale com o mesmo nome
  if (left.length && !named) return 0;
  if (!named && !inRange) return 0;
  return (named ? 4 : 0) + (inRange ? 2 : 0) + (mod.lines.length === total ? 1 : 0);
}

// Devolve, para cada mod do item, onde ele esta: lista, grupo e tier (ou null)
function matchMods(item, sections) {
  return item.mods.map((mod) => {
    let best = null;
    if (mod.lines.length) {
      for (const s of sections) {
        s.groups.forEach((g, group) => {
          if (g.gen !== mod.gen) return;
          g.tiers.forEach((t, tier) => {
            const score = scoreTier(mod, t, item.lang);
            if (score && (!best || score > best.score)) best = { section: s.key, group, tier, score };
          });
        });
      }
    }
    return { gen: mod.gen, name: mod.name, lines: mod.lines, at: best ? { section: best.section, group: best.group, tier: best.tier } : null };
  });
}

module.exports = { isItem, parseItem, findCategory, matchMods };
