// Portado do Chacal Wiki (ChacalCoach, v0.9.12) — ver CREDITOS.txt. Sem alterações de lógica.
"use strict";
// Transforma HTML do poe2db em texto simples. Links internos viram [[pagina|texto]].
const { parse } = require("node-html-parser");
const parse5 = require("parse5");

// O site deixa tags abertas (<tr><th>X<td>Y). O parse5 le como um navegador e
// devolve tudo fechado; sem isso, tabelas e abas inteiras somem.
function parseHtml(html) {
  return parse(parse5.serialize(parse5.parse(html)), { blockTextElements: { script: false, style: false, noscript: false } });
}

const BLOCK = new Set(["DIV", "P", "TR", "LI", "UL", "OL", "TABLE", "H1", "H2", "H3", "H4", "H5", "H6", "SECTION"]);
const SKIP = new Set(["SCRIPT", "STYLE", "BUTTON", "IMG", "NOSCRIPT", "IFRAME", "SVG", "FORM"]);

// Dados internos do jogo, que nao servem para o jogador
const INTERNAL = [
  /\[-?\d+\]$/, // "nome interno [123]"
  /^Id: \S+$/,
  /^[a-z0-9]+(_[a-z0-9%+]+)+$/, // base_cold_damage_resistance_%
  /^([A-Z][a-z]+){4,}$/, // AfflictionSplitPhysicalPizzaSlam
  /^Edit$/,
];

const tidy = (s) =>
  s
    .replace(/ /g, " ")
    .replace(/—/g, "–")
    .replace(/\s+/g, " ")
    .replace(/\s+([.,:;)])/g, "$1")
    .trim();

const plain = (s) => s.replace(/\[\[[^|\]]+\|([^\]]*)\]\]/g, "$1");

function linkTarget(href, known) {
  if (!href || /^[a-z]+:/i.test(href)) return null;
  let v = href.replace(/^\/?(us|pt)\//, "").split(/[#?]/)[0];
  if (known.has(v)) return v;
  try {
    v = decodeURIComponent(v);
  } catch {
    return null;
  }
  return known.has(v) ? v : null;
}

function toLines(root, known, skipCards = false) {
  let out = "";
  (function walk(node) {
    if (node.nodeType === 3) {
      out += node.text.replace(/[\r\n\t]+/g, " ").replace(/\[\[|\]\]/g, "");
      return;
    }
    if (node.nodeType !== 1) return;
    const tag = (node.tagName || "").toUpperCase();
    if (SKIP.has(tag) || (skipCards && isCard(node))) return;
    if (tag === "BR") {
      out += "\n";
      return;
    }
    if (tag === "A") {
      const text = tidy(node.text).replace(/[[\]|]/g, "");
      const v = linkTarget(node.getAttribute("href"), known);
      out += text && v ? `[[${v}|${text}]]` : text;
      return;
    }
    if (hasClass(node, "fa-left-right")) {
      out += " ↔ "; // troca no mercado
      return;
    }
    // Etiqueta do modificador (Fogo, Vida...): separa do texto
    if (node.getAttribute("data-tag")) {
      out += " · " + tidy(node.text) + " · ";
      return;
    }
    const block = BLOCK.has(tag);
    if (block) out += "\n";
    for (const c of node.childNodes) walk(c);
    if (block) out += "\n";
    else if (tag === "TD" || tag === "TH") out += " · ";
  })(root);
  const lines = [];
  for (const raw of out.split("\n")) {
    const l = tidy(raw)
      .replace(/(?:· ?){2,}/g, "· ")
      .replace(/^· ?| ?· ?$/g, "")
      .replace(/\{"?([^{}"]*[a-z][^{}"]*)"?\}/gi, "$1")
      .replace(/ \/(\d+)$/, (m, n, i, s) => (/\d$/.test(s.slice(0, i)) ? m : " (" + n + ")")); // contador "Nome /40"
    if (!l || INTERNAL.some((r) => r.test(l))) continue;
    // Junta parenteses que o site quebra em varias linhas
    const last = lines.length - 1;
    if (last >= 0 && (/\($/.test(lines[last]) || /^\)/.test(l))) lines[last] += l;
    else lines.push(l);
  }
  return lines;
}

const hasClass = (el, c) => (el.getAttribute("class") || "").split(/\s+/).includes(c);

function inCalculator(el) {
  for (let n = el; n; n = n.parentNode) if (n.getAttribute && n.getAttribute("id") === "ModifiersCalc") return true;
  return false;
}

// Bloco com icone + texto, usado nas abas (itens, gemas e passivas relacionados)
function isCard(el) {
  return hasClass(el, "border-top") && hasClass(el, "d-flex");
}

const iconUrl = (img) => {
  const src = img && img.getAttribute("src");
  return src && /^https:\/\/cdn\.poe2db\.tw\/image\/[^?#]+\.(webp|png)$/i.test(src) ? src : null;
};

const numbers = (lines) =>
  (lines.map(plain).join(" ").match(/\d+(?:[.,]\d+)?/g) || [])
    .map((x) => x.replace(",", "."))
    .sort()
    .join();

// Linhas internas do jogo ("nome interno [123]"), mostradas so nos dados tecnicos
const secrets = (el) => [...new Set(el.querySelectorAll(".secondary").map((x) => tidy(x.text)).filter((l) => /\[-?\d+\]$/.test(l)))];

module.exports = { parseHtml, toLines, tidy, plain, linkTarget, hasClass, inCalculator, isCard, iconUrl, numbers, secrets };
