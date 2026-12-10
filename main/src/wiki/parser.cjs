// Portado do Chacal Wiki (ChacalCoach, v0.9.12) — ver CREDITOS.txt. Sem alterações de lógica.
"use strict";
// Transforma o HTML do poe2db em linhas de texto simples.
// Links internos viram [[pagina|texto]]. Nenhum HTML do site chega na tela.
const { parseHtml, toLines, tidy, plain, linkTarget, hasClass, inCalculator, isCard, iconUrl, numbers, secrets } = require("./text.cjs");
const { readMonsters, readSections, mergeSections } = require("./sections.cjs");

const PARSER_VERSION = 3;
// Paginas que sao listas: o conteudo fica nas abas, nao num quadro de item
const LIST_TYPES = new Set(["Item Classes", "Gem Tags", "Ascendancy", "Wiki", ""]);

function tabs(doc) {
  return doc
    .querySelectorAll(".tab-pane")
    .filter((p) => !/^(ModifiersCalc|Skilltree)$|TextAudio$/.test(p.getAttribute("id") || "") && isContent(p));
}

const isContent = (el) => {
  const t = tidy(el.text);
  return t && t !== "Community Wiki";
};

// Grupo pelo tipo do proprio bloco: paginas com o mesmo nome (a gema Rupture
// e a area Rupture) dividem o endereco, entao o tipo da lista pode enganar.
function cardGroup(cls, type, lines) {
  if (/UniqueItem/.test(cls)) return "unique";
  if (/AlternatePassiveSkills/.test(cls)) return "timeless";
  if (/PassiveSkills/.test(cls)) return "passive";
  if (/gem/i.test(cls)) return type === "Support Gems" || /^(Support|Suporte)\b/.test(plain(lines[0] || "")) ? "support" : "gem";
  if (/SoulCore|Rune\b/.test(cls)) return "augment";
  if (/StackableCurrency|Omen/.test(cls)) return "currency";
  if (!cls || /Keyword/.test(cls)) return "keyword";
  return "item";
}

// Le os blocos na ordem da pagina. Nao depende das abas, porque em algumas
// paginas (Shock) o HTML do site deixa os blocos fora da aba.
function readCards(doc, value, known) {
  const cards = [];
  const seen = new Map(); // pagina -> secao onde apareceu primeiro
  const texts = new Set();
  let section = "";
  (function walk(node) {
    for (const c of node.childNodes) {
      if (c.nodeType !== 1) continue;
      if (c.getAttribute("id") === "ModifiersCalc") continue;
      if (hasClass(c, "card-header")) {
        const t = tidy(c.text);
        if (/\/\d+$/.test(t)) section = t; // so titulos com contador abrem uma secao
        continue;
      }
      if (!isCard(c)) {
        walk(c);
        continue;
      }
      const body = c.querySelector(".flex-grow-1");
      const a = body && body.querySelector("a");
      if (!a) continue;
      const cls = a.getAttribute("class") || "";
      if (/MTX/.test(cls)) continue; // cosmeticos
      const v = linkTarget(a.getAttribute("href"), known);
      // Passivas pequenas nao tem pagina na lista; o resto precisa estar na lista do PoE2
      // Runeforging so existe no PoE2, entao os itens dele podem faltar na lista
      const type = v ? known.get(v) : /^PassiveSkills/.test(cls) ? "Passive" : /Runeforging/.test(section) ? "" : null;
      if (type === null) continue;
      // A propria pagina so entra quando traz algo novo (custo, combinacao)
      if (v === value && !/PassiveSkills/.test(cls) && !/Rune/.test(section)) continue;
      const kind = /^Supported Gem/.test(section) ? "supports" : /^Supported By/.test(section) ? "supportedBy" : /^Skill Gem Quality|Habilidade Qualidade/.test(section) ? "quality" : "";
      const href = (a.getAttribute("href") || "").replace(/^\/?(us|pt)\//, "");
      const id = kind + "|" + href;
      if (seen.has(id) && seen.get(id) !== section) continue; // repetido em outra aba
      const u = a.querySelector(".uniqueName");
      const name = tidy(u ? u.text : a.text);
      const typeLine = a.querySelector(".uniqueTypeLine");
      let base = typeLine ? tidy(typeLine.text) : "";
      const lines = toLines(body, known);
      const first = plain(lines[0] || "");
      if (first === tidy(a.text)) lines.shift();
      else if (/UniqueItem/.test(cls) && first.startsWith(name + " ")) {
        base = first.slice(name.length + 1); // "Apron of Emiran Hermit Garb"
        lines.shift();
      }
      const text = id + "|" + lines.join("|");
      if (!name || texts.has(text)) continue;
      texts.add(text);
      seen.set(id, section);
      cards.push({ v, href, group: kind || cardGroup(cls, type, lines), name, base, icon: iconUrl(c.querySelector(".flex-shrink-0 img")), lines });
    }
  })(doc);
  return cards;
}

function pickMain(doc, value, type) {
  // 1. Explicacao da propria palavra-chave
  for (const body of doc.querySelectorAll(".keyword-body")) {
    const card = body.parentNode && body.parentNode.parentNode;
    const a = card && card.querySelector("h5.card-header a");
    const href = a && a.getAttribute("href");
    if (!href) continue;
    let h = href.replace(/^\/?(us|pt)\//, "");
    try {
      h = decodeURIComponent(h);
    } catch {}
    if (h === value || href === value) return { kind: "keyword", nodes: [body] };
  }
  if (LIST_TYPES.has(type)) {
    const nodes = tabs(doc);
    if (nodes.length) return { kind: "other", nodes };
  }
  // 2. Quadro do item, gema, moeda ou monstro
  const popup = doc
    .querySelectorAll(".newItemPopup")
    .find((p) => !hasClass(p, "keywordPopups") && !hasClass(p, "text-start") && !inCalculator(p) && !/Crafting Project/.test(p.text) && tidy(p.text));
  if (popup) return { kind: "item", nodes: [popup] };
  // 3. Passivas, areas, missoes etc.: primeiro bloco com texto
  const pane = tabs(doc)[0];
  if (pane) return { kind: "other", nodes: [pane] };
  const card = doc
    .querySelectorAll(".card")
    .find((c) => c.getAttribute("id") !== "head_toolbar" && !hasClass(c, "name-value") && !hasClass(c, "p-4") && isContent(c));
  return card ? { kind: "other", nodes: [card] } : null;
}

function findIcon(doc, main) {
  if (!main || main.kind === "keyword") return null;
  const box = doc.querySelector(".itemboximage img") || main.nodes[0].querySelector("img");
  return iconUrl(box);
}

function parsePage(html, value, known, type) {
  const doc = parseHtml(html);
  const t = doc.querySelector("title");
  const title = t ? tidy(t.text.split(" - PoE2DB")[0]) : value;
  const main = pickMain(doc, value, type);
  const cards = readCards(doc, value, known);
  const extra = { monsters: readMonsters(doc, known), ...readSections(doc, known, main && main.kind !== "other" ? main.nodes : []) };
  const icon = findIcon(doc, main);
  for (const t of extra.used) t.remove();
  delete extra.used;
  extra.raw = main && main.kind === "item" && !extra.monsters.length ? secrets(main.nodes[0]) : [];
  if (!main) return { title, kind: "empty", lines: [], icon: null, cut: false, cards, extra };
  // Nas paginas de lista, os blocos aparecem como relacionados e nao no texto
  let lines = main.nodes.flatMap((n) => toLines(n, known, main.kind === "other"));
  if (cards.length && lines.every((l) => / \(\d+\)$/.test(l))) lines = []; // sobrou so o titulo da lista
  if (lines.length > 1 && plain(lines[0]) === title) lines = lines.slice(1);
  if (type === "Ascendancy") {
    // "Ascendancy: X" e "Character: Y" se repetem em cada passiva
    const count = new Map();
    for (const l of lines) count.set(plain(l), (count.get(plain(l)) || 0) + 1);
    lines = lines.filter((l) => count.get(plain(l)) < 4 || !plain(l).includes(": "));
  }
  const shownLines = new Set(lines.map(plain));
  extra.boxes = extra.boxes.filter((b) => b.title !== "Community Wiki" || !b.lines.every((l) => shownLines.has(plain(l))));
  let cut = false;
  if (lines.length > 250) {
    lines = lines.slice(0, 250);
    cut = true;
  }
  return { title, kind: main.kind, lines, icon, cut, cards, extra };
}

// Junta EN e PT. O PT so vale se tiver os mesmos numeros do EN (regra do projeto).
function mergeCards(us, pt) {
  // Mesmo endereco, mesma aba e mesma posicao entre os repetidos
  const SPECIAL = new Set(["supports", "supportedBy", "quality"]);
  const index = (cards) => {
    const n = new Map();
    return cards.map((c) => {
      const k = (SPECIAL.has(c.group) ? c.group : "") + "|" + c.href;
      n.set(k, (n.get(k) || 0) + 1);
      return [k + "|" + n.get(k), c];
    });
  };
  const byKey = new Map(index(pt || []));
  return index(us).map(([k, { href, ...c }]) => {
    const p = byKey.get(k);
    const same = p && p.lines.length && numbers(c.lines) === numbers(p.lines);
    return { ...c, pt: same ? { name: p.name, base: p.base, lines: p.lines } : null };
  });
}

function mergeLanguages(us, pt) {
  if (!pt || !pt.lines.length) return { pt: null, ptState: "missing" };
  const lines = pt.lines.slice();
  if (lines.length > 1 && plain(lines[lines.length - 1]) === us.title) lines.pop();
  if (pt.kind !== us.kind || numbers(us.lines) !== numbers(lines)) return { pt: null, ptState: "different" };
  return { pt: lines, ptState: "ok" };
}

module.exports = { iconUrl, parsePage, mergeLanguages, mergeCards, mergeSections, plain, PARSER_VERSION };
