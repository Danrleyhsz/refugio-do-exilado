'use strict';
// Wiki interna (PoE2DB com cache, portado do Chacal Wiki) + mods do item colado.
// Os arquivos wiki.cjs/parser.cjs/sections.cjs/text.cjs/mods.cjs/item.cjs são do ChacalCoach — ver CREDITOS.txt.
const { app, ipcMain } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const shared = require('../app/shared.cjs');
const { dlog } = require('../app/debug-log.cjs');
const { RENDERER_DIR } = require('../app/constants.cjs');
const { Wiki } = require('./wiki.cjs');
const { parseItem, findCategory, matchMods } = require('./item.cjs');
const { foregroundInfo, modifiersOf, copyItemForPrice, copyItemAfterRelease, cancelCopyAfterRelease, copyDeadline, COPY_WAIT_MS } = require('../app/win32.cjs');
const overlays = require('../windowing/overlays.cjs');
const mainWindow = require('../windowing/main-window.cjs');

let wiki = null;
let initPromise = null;
let basesCache = null;

function ensureWiki() {
  if (!initPromise) {
    wiki = new Wiki({
      cacheDir: path.join(app.getPath('userData'), 'wiki-cache'),
      bundledIndex: path.join(RENDERER_DIR, 'data', 'wiki-index.json'),
      bundledMods: path.join(RENDERER_DIR, 'data', 'wiki-mods'),
    });
    initPromise = wiki.init().catch((err) => {
      // Sem índice não há wiki; o renderer cai para o índice estático embutido.
      initPromise = null;
      wiki = null;
      throw err;
    });
  }
  return initPromise.then(() => wiki);
}

function bases() {
  if (!basesCache) {
    try {
      basesCache = JSON.parse(fs.readFileSync(path.join(RENDERER_DIR, 'data', 'wiki-bases.json'), 'utf8'));
    } catch {
      basesCache = [];
    }
  }
  return basesCache;
}

// Texto copiado do item (Ctrl+Alt+C no jogo) -> tipo, categoria de mods e onde cada mod está na lista do poe2db.
async function matchItem(text) {
  if (typeof text !== 'string' || text.length > 20000) return null;
  const item = parseItem(text);
  if (!item) return null;
  const w = await ensureWiki();
  const category = findCategory(item, w.index.entries, bases());
  let found = [];
  if (category) {
    try {
      const mods = await w.getMods(category);
      found = matchMods(item, mods.sections);
    } catch (err) {
      dlog('wiki: mods do item falharam', String(err?.message || err));
    }
  }
  const { lang, cls, rarity, name, base, level, corrupted, unidentified, advanced } = item;
  return { item: { lang, cls, rarity, name, base, level, corrupted, unidentified, advanced }, category, found };
}

// Atalho dos mods: mesmo fluxo do price check — copia o item sob o mouse (só com o jogo na frente)
// e o clipboard-watch entrega o texto aqui via takePendingMods().
let pendingMods = null;
let modsCopyId = -1;
let modsPoll = null;

function startModsCheck() {
  const now = Date.now();
  const fg = foregroundInfo();
  if (!fg.poeFocused) {
    dlog('mods: atalho ignorado (jogo sem foco)', { cls: fg.className || '' });
    return;
  }
  dlog('mods: tecla');
  const accel = shared.config?.hotkeys?.itemMods || 'Ctrl+Shift+M';
  pendingMods = { since: now, until: now + COPY_WAIT_MS };
  if (modifiersOf(accel).includes('shift')) {
    modsCopyId = copyItemAfterRelease(
      accel,
      () => {
        if (pendingMods) pendingMods = { ...pendingMods, until: Date.now() + COPY_WAIT_MS };
      },
      () => foregroundInfo().poeFocused,
    );
  } else {
    modsCopyId = -1;
    copyItemForPrice(accel || '');
  }
  if (modsPoll) clearInterval(modsPoll);
  modsPoll = setInterval(() => {
    if (pendingMods) pendingMods = { ...pendingMods, until: copyDeadline(pendingMods, accel || '') };
    if (!pendingMods || Date.now() > pendingMods.until) {
      if (pendingMods) dlog('mods: o jogo não copiou o item a tempo');
      cancelCopyAfterRelease(modsCopyId);
      clearInterval(modsPoll);
      modsPoll = null;
      pendingMods = null;
      return;
    }
    void require('../shortcuts/clipboard-watch.cjs').clipboardTick();
  }, 40);
}

function modsRequestAge() {
  return pendingMods && Date.now() < pendingMods.until ? Date.now() - pendingMods.since : -1;
}

function takePendingMods() {
  const pend = pendingMods;
  pendingMods = null;
  if (modsPoll) {
    clearInterval(modsPoll);
    modsPoll = null;
  }
  return pend;
}

function showMods(text) {
  dlog('mods: item recebido, abrindo aba Wiki');
  mainWindow.showMainOverGame();
  overlays.send(shared.mainWin, 'wiki:item', { raw: text });
}

function registerWikiIpc() {
  ipcMain.handle('wiki:index', async () => {
    const w = await ensureWiki();
    return w.index;
  });
  ipcMain.handle('wiki:page', async (_e, value, force) => {
    const w = await ensureWiki();
    return w.getPage(String(value), !!force);
  });
  ipcMain.handle('wiki:level', async (_e, value, id, level) => {
    const w = await ensureWiki();
    return w.getLevel(String(value), String(id), Number(level));
  });
  ipcMain.handle('wiki:icon', async (_e, url) => {
    const w = await ensureWiki();
    const icon = await w.getIcon(String(url));
    return { data: icon.data.toString('base64'), type: icon.type };
  });
  ipcMain.handle('wiki:match-item', (_e, text) => matchItem(text));
  ipcMain.handle('wiki:refresh-index', async () => {
    const w = await ensureWiki();
    return w.refreshAll();
  });
  // Aquece o índice em segundo plano; falha aqui não bloqueia a abertura do app.
  // Lista com mais de 7 dias: atualiza sozinha em segundo plano (páginas e mods seguem o mesmo relógio).
  void ensureWiki()
    .then((w) => {
      if (Date.now() - (w.index?.updatedAt || 0) > 7 * 24 * 60 * 60 * 1000) {
        return w.refreshAll().catch((err) => dlog('wiki: atualização periódica falhou', String(err?.message || err)));
      }
      return null;
    })
    .catch((err) => dlog('wiki: índice indisponível', String(err?.message || err)));
  shared.wikiReady = true;
}

Object.assign(exports, { registerWikiIpc, matchItem, startModsCheck, modsRequestAge, takePendingMods, showMods });
