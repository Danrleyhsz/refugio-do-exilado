// Portado do Chacal Wiki (ChacalCoach, v0.9.12) — ver CREDITOS.txt. Sem alterações de lógica.
"use strict";
// Tudo que fica alem do texto principal: monstros (status, habilidades, nivel),
// tabelas, outros quadros e dados tecnicos. Nada de HTML do site: so texto e numeros.
const { toLines, tidy, plain, hasClass, iconUrl, isCard, inCalculator, numbers, secrets, linkTarget } = require("./text.cjs");

const cls = (el) => el.getAttribute("class") || "";
const kids = (el) => el.childNodes.filter((c) => c.nodeType === 1);
const MAX_ROWS = 500;

// ---------- Monstros ----------

const isStat = (el) => hasClass(el, "border") && hasClass(el, "p-2") && !!el.querySelector(".th");

// O texto das dicas do site vem com HTML dentro: fica so o texto
const tipText = (el) => {
  const tip = el && (el.getAttribute("data-bs-title") || el.getAttribute("title"));
  return tip ? tidy(tip.replace(/<[^>]*>/g, "")) : "";
};

function readStat(el, known) {
  const th = el.querySelector(".th");
  const value = kids(el).find((c) => c !== th);
  if (!value) return null;
  const img = th.querySelector("img");
  const name = toLines(th, known).join(" ");
  const res = value
    .querySelectorAll("span")
    .map((s) => {
      const icon = s.querySelector("img");
      const m = icon && /^IconEnemyResistance(Fire|Cold|Lightning|Chaos)/.exec(icon.getAttribute("alt") || "");
      return m ? { el: m[1], v: tidy(s.text), tip: tipText(s) } : null;
    })
    .filter(Boolean);
  const text = toLines(value, known).join(" ");
  if (!name || (!text && !res.length)) return null;
  const withTip = value.querySelector("[data-bs-toggle]");
  return { name, from: img ? tipText(img) : "", v: res.length ? "" : text, res, tip: res.length ? "" : tipText(withTip) };
}

// "GSPerennialKingSandWhip" -> "Perennial King Sand Whip"
const skillName = (code) =>
  code
    .replace(/^[A-Z]{2,4}\d*(?=[A-Z][a-z])/, "")
    .replace(/_+/g, " ")
    .replace(/([a-z\d])([A-Z])/g, "$1 $2")
    .replace(/([A-Z])([A-Z][a-z])/g, "$1 $2")
    .trim();

function readSkill(el, known) {
  const title = el.querySelector(".TitleBar");
  const code = title ? tidy(title.text) : "";
  const body = el.querySelector(".Stats");
  if (!code || !body) return null;
  return { code, name: /\s/.test(code) ? code : skillName(code), lines: toLines(body, known), raw: secrets(body) };
}

function readLevel(root, known) {
  return {
    stats: root.querySelectorAll(".border").filter(isStat).map((s) => readStat(s, known)).filter(Boolean),
    skills: root.querySelectorAll(".col-monster").map((s) => readSkill(s, known)).filter(Boolean),
  };
}

const TRAIT = /^IconEnemy(Armour|Evasion|EnergyShield|ResistanceFire|ResistanceCold|ResistanceLightning|ResistanceChaos)(Strong|Weak)?$/;

function readMonsters(doc, known) {
  const monsters = [];
  let m = null;
  const start = () => (m = { id: "", name: "", lines: [], raw: [], traits: [], fields: [], stats: [], level: null });
  (function walk(node) {
    for (const c of kids(node)) {
      if (/\bmonster\w*Popup\b/i.test(cls(c))) {
        start();
        const body = c.querySelector(".content") || c;
        m.lines = toLines(body, known);
        const head = c.querySelector(".itemHeader");
        m.name = head ? tidy(head.text) : "";
        m.lines = m.lines.filter((l) => plain(l) !== m.name);
        m.raw = secrets(body);
        for (const img of c.querySelectorAll("img")) {
          const t = TRAIT.exec(img.getAttribute("alt") || "");
          if (t) m.traits.push({ t: t[1], s: t[2] || "", icon: iconUrl(img) });
        }
        continue;
      }
      if (m) {
        const id = c.getAttribute("id") || "";
        if (/^MonsterLevelSkill\d+$/.test(id)) {
          m.id = id.replace(/\D/g, "");
          m.level = readLevel(c, known);
          monsters.push(m);
          m = null;
          continue;
        }
        if (isStat(c)) {
          const s = readStat(c, known);
          if (s && /^(Type|Metadata|Tipo)$/.test(s.name)) m.raw.push(s.name + ": " + (s.tip || s.v));
          else if (s) m.stats.push(s);
          continue;
        }
        if (c.tagName === "TABLE") {
          for (const tr of c.querySelectorAll("tr")) {
            const [a, b] = kids(tr);
            if (!a || !b || a.tagName !== "TH" || b.tagName !== "TD") continue;
            // Espectro vem como icone de sim ou nao
            const icon = b.querySelector(".fa-x, .fa-xmark, .fa-times") ? "✕" : b.querySelector(".fa-check") ? "✓" : "";
            const text = [...new Set(toLines(b, known).join(", ").split(", "))].join(", ") || icon;
            if (text) m.fields.push([tidy(a.text), text]);
          }
          continue;
        }
      }
      walk(c);
    }
  })(doc);
  return monsters;
}

// ---------- Tabelas ----------

// Sobras do PoE1 e conteudo sem uso para o jogador
const SKIP_SECTION = /Heist|Delve|Trinket|Sentinel|Golpe|Text Audio|Buff Related|Microtrans|Pel[ií]cula/i;
const SAFE_MISC = new Set(["Flask", "Jewel"]); // os outros dominios misturam dados antigos
// Cabecalho so com icone: vira o nome da resistencia
const headText = (c, known) => {
  const text = toLines(c, known).map(plain).join(" ").replace("{0}", "X");
  const img = text ? null : c.querySelector("img");
  const m = img && /^IconEnemyResistance(\w+)$/.exec(img.getAttribute("alt") || "");
  return m ? m[1] + " Resistance" : text;
};
const DROP_COLUMN = /^(Code|Código)$/i;

function readCell(td, known, weight) {
  let lines = toLines(td, known);
  if (weight) lines = lines.filter((l) => !/ 0$/.test(l)).map((l) => l.replace(/_/g, " "));
  return lines.join("\n");
}

function readTable(el, section, known) {
  const rows = el.querySelectorAll("tr").filter((tr) => {
    for (let n = tr.parentNode; n && n !== el; n = n.parentNode) if (n.tagName === "TABLE") return false;
    return true;
  });
  if (!rows.length) return null;
  const first = kids(rows[0]);
  const hasHead = first.length > 0 && first.every((c) => c.tagName === "TH");
  let cols = hasHead ? first.map((c) => headText(c, known)) : [];
  if (cols.some((c) => /^tbl$/i.test(c))) return null;
  const en = cols.map((c) => c.toLowerCase());
  const wi = en.findIndex((c) => c === "weight" || c === "peso");
  const di = en.indexOf("domain");
  const isMods = / mods$/i.test(section) || di >= 0;
  let data = rows.slice(hasHead ? 1 : 0).map((tr) => kids(tr).map((td, i) => readCell(td, known, i === wi)));
  if (di >= 0) data = data.filter((r) => SAFE_MISC.has(plain(r[di] || "")));
  // Filtro nosso: sem peso, sobram linhas internas de unicos e de teste; os de monstro nao usam peso
  if (isMods && wi >= 0 && !/^Monsters/i.test(section)) data = data.filter((r) => r[wi]);
  if (isMods) {
    const ti = en.indexOf("description");
    if (ti >= 0) data = data.filter((r) => r[ti]);
  }
  data = data.filter((r) => r.some(Boolean) && (r.length !== 2 || r[1]));
  if (!data.length) return null;
  const width = Math.max(cols.length, ...data.map((r) => r.length));
  const keep = [];
  for (let i = 0; i < width; i++) if (!DROP_COLUMN.test(cols[i] || "") && data.some((r) => r[i] && !/^Key\d+$/.test(r[i]))) keep.push(i); // "Key565" = texto que falta no site
  const cut = data.length > MAX_ROWS;
  return {
    title: section,
    market: en.some((c) => c.startsWith("24h")),
    cols: hasHead ? keep.map((i) => cols[i] || "") : [],
    rows: data.slice(0, MAX_ROWS).map((r) => keep.map((i) => r[i] || "")),
    cut,
  };
}

// ---------- Outros quadros, textos curtos e dados tecnicos ----------

const MAIN_FIELDS = new Set(["DropLevel", "Release Version", "Limit"]);
const HIDE_FIELDS = new Set(["Icon", "BuffIcon", "Sound"]);

function readSections(doc, known, mainNodes) {
  const main = new Set(mainNodes);
  const tables = [];
  const boxes = [];
  const fields = [];
  const tech = [];
  const boxTexts = new Set();
  const used = []; // tabelas lidas, para nao repetir no texto
  let section = "";

  const addTable = (el) => {
    // Campos do monstro ja aparecem junto dos status
    if (SKIP_SECTION.test(section) || !el.querySelector("td") || isMonsterTable(el)) return;
    const t = readTable(el, section, known);
    if (!t) return;
    // Duas colunas sem titulo = dado tecnico
    if (!t.cols.length && t.rows.every((r) => r.length === 2)) {
      for (const r of t.rows) if (!tech.some((x) => x[0] === r[0] && x[1] === plain(r[1]))) tech.push([plain(r[0]), plain(r[1])]);
      return;
    }
    used.push(el);
    // "Vaal Orb Corrupted Enchantment": o site usa uma tabela por linha
    const last = tables[tables.length - 1];
    if (last && /Enchantment|Encantamento/i.test(section) && last.title === section && last.cols.join() === t.cols.join()) last.rows.push(...t.rows);
    else if (!tables.some((x) => JSON.stringify(x) === JSON.stringify(t))) tables.push(t); // o site repete algumas
  };
  const addBox = (title, lines, raw = [], icon = null) => {
    const key = lines.map(plain).join("|");
    if (!lines.length || boxTexts.has(key)) return;
    boxTexts.add(key);
    boxes.push({ title, lines, raw, icon });
  };
  for (const n of main) boxTexts.add(toLines(n, known).map(plain).join("|"));

  (function walk(node) {
    for (const c of kids(node)) {
      const id = c.getAttribute("id") || "";
      const k = cls(c);
      if (id === "ModifiersCalc" || /TextAudio$/.test(id) || /^(SCRIPT|STYLE|SVG|NOSCRIPT)$/i.test(c.tagName)) continue;
      if (main.has(c) || isCard(c) || /^MonsterLevelSkill/.test(id) || isStat(c)) continue;
      if (hasClass(c, "tab-pane")) {
        section = "";
        walk(c);
        section = "";
        continue;
      }
      if (hasClass(c, "card-header")) {
        const t = tidy(c.text);
        section = /\/\d+$/.test(t) ? t.replace(/ ?\/\d+$/, "") : section;
        continue;
      }
      if (hasClass(c, "name-value")) {
        const name = c.querySelector(".name");
        const value = c.querySelector(".value");
        const a = name ? tidy(name.text) : "";
        const b = value ? tidy(value.text).slice(0, 300) : "";
        if (a && b && !HIDE_FIELDS.has(a)) {
          const list = MAIN_FIELDS.has(a) ? fields : tech;
          if (!list.some((x) => x[0] === a && x[1] === b)) list.push([a, b]);
        }
        continue;
      }
      if (hasClass(c, "newItemPopup")) {
        const skip = hasClass(c, "keywordPopups") || hasClass(c, "text-start") || /\bmonster\w*Popup\b/i.test(k) || inCalculator(c) || /Crafting Project/.test(c.text);
        if (!skip) {
          const head = c.querySelector(".itemHeader, .hybridHeader");
          const title = head ? tidy(head.text) : "";
          const lines = toLines(c, known);
          if (title && plain(lines.join(" ")).startsWith(title)) while (lines.length && title.includes(plain(lines[0]))) lines.shift();
          const box = c.parentNode && c.parentNode.querySelector(".itemboximage img");
          addBox(title || section, lines, secrets(c), iconUrl(box));
        }
        continue;
      }
      if (c.tagName === "TABLE") {
        addTable(c);
        continue;
      }
      // Artigo escrito pela comunidade
      if (hasClass(c, "markdown-body")) {
        for (const t of c.querySelectorAll("table")) {
          addTable(t);
          if (used.includes(t)) t.remove();
        }
        const lines = toLines(c, known).filter((l) => !/^(Community Wiki|Wiki da Comunidade)$/i.test(plain(l)) && !/^Wikis Content is available/.test(plain(l)));
        if (plain(lines.join("")).length > 2) addBox("Community Wiki", lines);
        continue;
      }
      // "From": de onde vem a gema
      if (hasClass(c, "card-body") && /^(From|De)$/.test(section) && !c.querySelector("table, .border-top")) {
        addBox(section, toLines(c, known));
        continue;
      }
      walk(c);
    }
  })(doc);
  return { tables, boxes, fields, tech, used };
}

const isMonsterTable = (el) => {
  const names = el.querySelectorAll("th").map((x) => tidy(x.text));
  return names.length <= 4 && names.includes("Tags") && el.querySelectorAll("td").length === names.length;
};

// ---------- EN + PT ----------

const sameNumbers = (a, b) => numbers(a) === numbers(b);

function mergeLevel(us, pt) {
  const left = pt ? pt.skills.slice() : [];
  return {
    stats: us.stats,
    skills: us.skills.map((s) => {
      const i = left.findIndex((p) => p.code === s.code && sameNumbers(p.lines, s.lines));
      return { ...s, pt: i >= 0 ? left.splice(i, 1)[0].lines : null };
    }),
  };
}

function mergeMonsters(us, pt) {
  return us.map((m) => {
    const p = (pt || []).find((x) => x.id === m.id);
    // O quadro em portugues repete o nome em ingles no fim
    const ptLines = p ? p.lines.filter((l) => plain(l) !== m.name) : [];
    const fields = p && p.fields.length === m.fields.length ? p.fields : null;
    return {
      ...m,
      pt: ptLines.length && sameNumbers(m.lines, ptLines) ? ptLines : null,
      fieldsPt: fields && sameNumbers(m.fields.map((f) => f[1]), fields.map((f) => f[1])) ? fields : null,
      level: mergeLevel(m.level, p && p.level),
    };
  });
}

const linksOf = (t) => [...t.rows.flat().join(" ").matchAll(/\[\[([^|\]]+)\|/g)].map((m) => m[1]).join();

function mergeTables(us, pt) {
  const left = (pt || []).slice();
  return us.map((t) => {
    const cells = t.rows.flat();
    const n = numbers(cells);
    const links = linksOf(t);
    const i = left.findIndex((p) => {
      if (p.cols.length !== t.cols.length || p.rows.length !== t.rows.length) return false;
      // Sem numeros nem links nao da para ter certeza de que e a mesma tabela
      return n ? numbers(p.rows.flat()) === n : !!links && linksOf(p) === links;
    });
    const p = i >= 0 ? left.splice(i, 1)[0] : null;
    return { ...t, pt: p ? { cols: p.cols, rows: p.rows } : null };
  });
}

function mergeBoxes(us, pt) {
  const ok = pt && pt.length === us.length;
  return us.map((b, i) => ({ ...b, pt: ok && sameNumbers(b.lines, pt[i].lines) ? { title: pt[i].title, lines: pt[i].lines } : null }));
}

function mergeSections(us, pt) {
  return {
    monsters: mergeMonsters(us.monsters, pt && pt.monsters),
    tables: mergeTables(us.tables, pt && pt.tables),
    boxes: mergeBoxes(us.boxes, pt && pt.boxes),
    fields: us.fields,
    tech: us.tech,
    raw: us.raw || [],
  };
}

module.exports = { readMonsters, readSections, readLevel, mergeSections, mergeLevel, linkTarget };
