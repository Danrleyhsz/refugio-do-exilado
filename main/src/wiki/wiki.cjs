// Portado do Chacal Wiki (ChacalCoach, v0.9.12) — ver CREDITOS.txt. Sem alterações de lógica.
"use strict";
// Lista de busca e paginas do poe2db (somente PoE2), com copia salva no PC.
const fs = require("fs");
const fsp = fs.promises;
const path = require("path");
const crypto = require("crypto");
const { parsePage, mergeLanguages, mergeCards, mergeSections, PARSER_VERSION } = require("./parser.cjs");
const { readLevel, mergeLevel } = require("./sections.cjs");
const { parseHtml } = require("./text.cjs");
const { MODS_VERSION, CATEGORIES, readMods, mergeMods } = require("./mods.cjs");

const SITE = "https://poe2db.tw";
const CDN = "https://cdn.poe2db.tw";
const ICON_LIMIT = 4; // icones baixados ao mesmo tempo
// poe2db (wiki) ou CDN da GGG (icones da Economia, vindos do poe.ninja)
const ICON_URL = /^(?:https:\/\/cdn\.poe2db\.tw\/image\/[^?#]+\.(webp|png)|https:\/\/web\.poecdn\.com\/gen\/image\/[^?#\s]+\.png)$/i;
const GAP_MS = 700; // pausa minima entre pedidos
const COOLDOWN_MS = 5 * 60 * 1000; // se o site recusar, esperar 5 min

const NO_EXTRA = { monsters: [], tables: [], boxes: [], fields: [], tech: [], raw: [] };
const isEmpty = (p) => !p.us.length && ![p.cards, ...["monsters", "tables", "boxes", "fields"].map((k) => p.extra && p.extra[k])].some((x) => x && x.length);

class Wiki {
  constructor({ cacheDir, bundledIndex, bundledMods = null, fetchImpl = fetch }) {
    this.dir = cacheDir;
    this.pagesDir = path.join(cacheDir, "pages");
    this.iconsDir = path.join(cacheDir, "icons");
    this.indexFile = path.join(cacheDir, "index.json");
    this.bundledIndex = bundledIndex;
    this.bundledMods = bundledMods;
    this.fetch = fetchImpl;
    this.queue = Promise.resolve();
    this.lastRequest = 0;
    this.blockedUntil = 0;
    this.pending = new Map();
    this.icons = new Map();
    this.iconSlots = ICON_LIMIT;
    this.iconWaiting = [];
    this.index = null;
    this.known = new Map();
  }

  async init() {
    await fsp.mkdir(this.pagesDir, { recursive: true });
    await fsp.mkdir(this.iconsDir, { recursive: true });
    for (const f of [this.indexFile, this.bundledIndex]) {
      try {
        const data = JSON.parse(await fsp.readFile(f, "utf8"));
        Wiki.checkIndex(data.entries);
        this.setIndex(data);
        return;
      } catch {}
    }
    await this.updateIndex();
  }

  setIndex(data) {
    this.index = data;
    this.known = new Map(data.entries.map((e) => [e[0], e[3]])); // pagina -> tipo
  }

  static checkIndex(entries) {
    if (!Array.isArray(entries) || entries.length < 3000) throw new Error("Lista de busca incompleta.");
    const types = new Set(entries.map((e) => e[3]));
    if (!types.has("Keywords") || !types.has("Support Gems")) throw new Error("Lista de busca em formato inesperado.");
    // Tipos que so existem na lista do PoE1: nunca misturar os jogos
    if (types.has("Heist Targets") || types.has("Cluster Jewel")) throw new Error("A lista recebida é do PoE1.");
  }

  // Um pedido por vez, com pausa entre eles
  request(url, as = "text") {
    const job = this.queue.then(async () => {
      if (Date.now() < this.blockedUntil) throw new Error("O poe2db pediu uma pausa. Tente de novo em alguns minutos.");
      const wait = this.lastRequest + GAP_MS - Date.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      this.lastRequest = Date.now();
      let res;
      try {
        res = await this.fetch(url, { signal: AbortSignal.timeout(15000) });
      } catch {
        throw new Error("Sem conexão com o poe2db.");
      }
      if (res.status === 429 || res.status === 403) this.blockedUntil = Date.now() + COOLDOWN_MS;
      if (res.status === 404) throw new Error("O poe2db ainda não tem essa página.");
      if (!res.ok) throw new Error(`O poe2db respondeu com erro ${res.status}.`);
      return as === "buffer" ? Buffer.from(await res.arrayBuffer()) : await res.text();
    });
    this.queue = job.catch(() => {});
    return job;
  }

  async writeJson(file, data) {
    const tmp = `${file}.${process.pid}.tmp`;
    await fsp.writeFile(tmp, JSON.stringify(data));
    await fsp.rename(tmp, file);
  }

  async updateIndex() {
    const home = await this.request(`${SITE}/us/Ignite`);
    const header = home.match(/https:\/\/cdn\.poe2db\.tw\/js\/poedb_header\.[0-9a-f]+\.js/);
    if (!header) throw new Error("Não achei a lista de busca no site.");
    const js = await this.request(header[0]);
    const lists = {};
    for (const l of ["us", "pt"]) {
      // "cb" = lista do PoE2. A lista sem "cb" e do PoE1.
      const m = js.match(new RegExp(`'autocompletecb_${l}\\.json':\\s*'(autocompletecb_${l}\\.[0-9a-f]+\\.json)'`));
      if (!m) throw new Error("Não achei a lista de busca do PoE2.");
      lists[l] = JSON.parse(await this.request(`${CDN}/json/${m[1]}`));
    }
    const pt = new Map(lists.pt.map((x) => [x.value, x.label]));
    const seen = new Set();
    const entries = [];
    for (const x of lists.us) {
      if (!x.value || !x.label || seen.has(x.value)) continue;
      seen.add(x.value);
      entries.push([x.value, x.label.trim(), (pt.get(x.value) || x.label).trim(), x.desc || ""]);
    }
    Wiki.checkIndex(entries);
    const data = { updatedAt: Date.now(), entries };
    await this.writeJson(this.indexFile, data);
    this.setIndex(data);
    return data;
  }

  // Botao "Atualizar": lista nova; as paginas salvas sao renovadas quando abertas
  async refreshAll() {
    await this.updateIndex();
    return { count: this.index.entries.length, updatedAt: this.index.updatedAt };
  }

  pageFile(value) {
    return path.join(this.pagesDir, crypto.createHash("sha1").update(value).digest("hex") + ".json");
  }

  url(value, lang) {
    // O nome ja vem codificado pelo site; recodificar quebra os parenteses (Waystones)
    return `${SITE}/${lang}/${value.replace(/[?#\\/\s]/g, encodeURIComponent)}`;
  }

  async getPage(value, force = false) {
    if (typeof value !== "string" || !this.known.has(value)) throw new Error("Página desconhecida.");
    if (this.pending.has(value)) return this.pending.get(value);
    const job = this.loadPage(value, force).finally(() => this.pending.delete(value));
    this.pending.set(value, job);
    return job;
  }

  async loadPage(value, force) {
    const type = this.known.get(value);
    const file = this.pageFile(value);
    let saved = null;
    try {
      saved = JSON.parse(await fsp.readFile(file, "utf8"));
    } catch {}
    const fresh = saved && saved.parser === PARSER_VERSION && saved.savedAt >= this.index.updatedAt && saved.ptState !== "error";
    if (fresh && !force) return this.withIcon(saved, "cache");
    try {
      const us = parsePage(await this.request(this.url(value, "us")), value, this.known, type);
      let pt = null;
      let ptError = false;
      try {
        pt = parsePage(await this.request(this.url(value, "pt")), value, this.known, type);
      } catch {
        ptError = true; // o EN continua valendo; tenta o PT na proxima abertura
      }
      const merged = ptError ? { pt: null, ptState: "error" } : mergeLanguages(us, pt);
      const page = { value, parser: PARSER_VERSION, savedAt: Date.now(), kind: us.kind, us: us.lines, cut: us.cut, icon: us.icon, cards: mergeCards(us.cards, pt && pt.cards), extra: mergeSections(us.extra, pt && pt.extra), ...merged };
      // Se o site mudou e nada foi lido, nao apagar uma copia boa
      if (isEmpty(page) && saved && !isEmpty(saved)) return this.withIcon(saved, "old");
      await this.writeJson(file, page);
      return this.withIcon(page, "site");
    } catch (e) {
      if (saved) return this.withIcon(saved, "old");
      throw e;
    }
  }

  withIcon(page, source) {
    return { cards: [], ...page, extra: { ...NO_EXTRA, ...page.extra }, source };
  }

  // Status e habilidades do monstro em outro nivel
  async getLevel(value, id, level) {
    if (!Number.isInteger(level) || level < 1 || level > 90) throw new Error("Use um nível de 1 a 90.");
    const page = await this.getPage(value);
    if (!page.extra.monsters.some((m) => m.id === id)) throw new Error("Monstro desconhecido.");
    const key = `level|${id}|${level}`;
    if (this.pending.has(key)) return this.pending.get(key);
    const job = this.loadLevel(key, id, level, page.savedAt).finally(() => this.pending.delete(key));
    this.pending.set(key, job);
    return job;
  }

  async requestLevel(lang, id, level) {
    let data;
    try {
      data = JSON.parse(await this.request(`${SITE}/${lang}/api/monsterLevelSkill?monsterHash=${id}&arealv=${level}`));
    } catch (e) {
      throw e instanceof SyntaxError ? new Error("O poe2db mandou uma resposta inesperada.") : e;
    }
    const read = data && data.code === 200 && typeof data.data === "string" ? readLevel(parseHtml(data.data), this.known) : null;
    if (!read || !read.stats.length) throw new Error("O poe2db não tem os dados desse nível.");
    return read;
  }

  async loadLevel(key, id, level, pageSavedAt) {
    const file = this.pageFile(key);
    let saved = null;
    try {
      saved = JSON.parse(await fsp.readFile(file, "utf8"));
    } catch {}
    // "Atualizar" e "Atualizar página" também renovam os níveis
    if (saved && saved.parser === PARSER_VERSION && saved.savedAt >= pageSavedAt && saved.ptOk) return { ...saved, source: "cache" };
    try {
      const us = await this.requestLevel("us", id, level);
      let pt = null;
      try {
        pt = await this.requestLevel("pt", id, level);
      } catch {} // o EN continua valendo; tenta o PT na proxima vez
      const data = { id, level, parser: PARSER_VERSION, savedAt: Date.now(), ptOk: !!pt, ...mergeLevel(us, pt) };
      await this.writeJson(file, data);
      return { ...data, source: "site" };
    } catch (e) {
      if (saved && saved.parser === PARSER_VERSION) return { ...saved, source: "old" };
      throw e;
    }
  }

  // Mods de um tipo de item: copia salva no PC ou a que veio com o app
  async getMods(id, force = false) {
    if (!CATEGORIES.has(id)) throw new Error("Tipo de item desconhecido.");
    const key = "mods|" + id;
    if (this.pending.has(key)) return this.pending.get(key);
    const job = this.loadMods(key, id, force).finally(() => this.pending.delete(key));
    this.pending.set(key, job);
    return job;
  }

  async loadMods(key, id, force) {
    const file = this.pageFile(key);
    let saved = null;
    for (const f of [file, this.bundledMods && path.join(this.bundledMods, id + ".json")]) {
      if (!f) continue;
      try {
        const data = JSON.parse(await fsp.readFile(f, "utf8"));
        // Fica com a mais nova (uma versao nova do app pode trazer dados mais novos)
        if (data.version === MODS_VERSION && (!saved || data.savedAt > saved.savedAt)) saved = data;
      } catch {}
    }
    if (saved && !force && saved.ptOk && saved.savedAt >= this.index.updatedAt) return { ...saved, source: "cache" };
    try {
      const us = readMods(await this.request(this.url(id, "us")), id);
      if (!us) throw new Error("O poe2db mudou o formato dos mods desta página.");
      let pt = null;
      try {
        pt = readMods(await this.request(this.url(id, "pt")), id);
      } catch {} // o EN continua valendo; tenta o PT na proxima vez
      const data = { id, version: MODS_VERSION, savedAt: Date.now(), ptOk: !!pt, sections: mergeMods(us, pt) };
      await this.writeJson(file, data);
      return { ...data, source: "site" };
    } catch (e) {
      if (saved) return { ...saved, source: "old" };
      throw e;
    }
  }

  // Icone do poe2db, com copia salva no PC. So aceita imagens do site.
  async getIcon(url) {
    if (!ICON_URL.test(url)) throw new Error("Imagem não permitida.");
    if (this.icons.has(url)) return this.icons.get(url);
    const job = this.loadIcon(url).finally(() => this.icons.delete(url));
    this.icons.set(url, job);
    return job;
  }

  async loadIcon(url) {
    const ext = /\.png$/i.test(url) ? "png" : "webp";
    const file = path.join(this.iconsDir, crypto.createHash("sha1").update(url).digest("hex") + "." + ext);
    const type = "image/" + ext;
    try {
      return { data: await fsp.readFile(file), type };
    } catch {}
    if (this.iconSlots > 0) this.iconSlots--;
    else await new Promise((r) => this.iconWaiting.push(r));
    try {
      if (Date.now() < this.blockedUntil) throw new Error("O poe2db pediu uma pausa.");
      const res = await this.fetch(url, { signal: AbortSignal.timeout(15000) });
      if (res.status === 429 || res.status === 403) this.blockedUntil = Date.now() + COOLDOWN_MS;
      if (!res.ok || !/^image\//.test(res.headers.get("content-type") || "")) throw new Error("Imagem indisponível.");
      const data = Buffer.from(await res.arrayBuffer());
      if (!data.length || data.length > 3e6) throw new Error("Imagem inválida.");
      const tmp = `${file}.${process.pid}.tmp`;
      await fsp.writeFile(tmp, data);
      await fsp.rename(tmp, file);
      return { data, type };
    } finally {
      const next = this.iconWaiting.shift();
      if (next) next();
      else this.iconSlots++;
    }
  }
}

module.exports = { Wiki };
