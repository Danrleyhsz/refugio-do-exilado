'use strict';
// Mercado embutido: o site oficial de trade numa vista filha sobre a janela principal.
// A posição/tamanho vêm do renderer (retângulo da aba); escondida ao sair da aba.
const { WebContentsView, ipcMain } = require('electron');
const shared = require('../app/shared.cjs');
const { dlog } = require('../app/debug-log.cjs');

const PARTITION = 'persist:poe-trade';
const POE_HOST = /^(www|br)\.pathofexile\.com$/;

let view = null;
let shown = false;
let loadedHome = '';
let zoom = 0.9;
let account = '';

// Casa abre já na liga: a configurada (Configurações › Preço), ou a sugerida pelo trade se não houver.
async function marketHome() {
  let name = String(shared.config?.price?.league || '');
  try {
    const leagues = shared.trade ? await shared.trade.leagues() : null;
    const ids = (leagues?.list || []).map((l) => l.id);
    if (!name || (ids.length && !ids.includes(name))) name = leagues?.suggested || name;
  } catch {
    /* sem lista, usa o nome configurado mesmo assim */
  }
  if (!name) name = 'Standard';
  const pt = shared.config?.ui?.lang === 'pt-BR' || shared.config?.ui?.gameNames === 'pt';
  const site = pt ? 'https://br.pathofexile.com' : 'https://pathofexile.com';
  return `${site}/trade2/search/poe2/${encodeURIComponent(name)}`;
}

// Nome da conta logada no site, quando aparece no cabeçalho (como no Chacal Wiki).
async function detectAccount(wc) {
  try {
    const u = new URL(wc.getURL());
    if (!POE_HOST.test(u.hostname) || u.pathname.startsWith('/login')) return;
    const name = await wc.executeJavaScript(
      `(() => { const a = document.querySelector('a[href*="/account/view-profile/"]'); return a ? (a.textContent || "").trim() : ""; })()`,
    );
    account = typeof name === 'string' && name ? name.replace(/\s+/g, ' ').slice(0, 60) : '';
  } catch {
    /* página ainda carregando: tenta no próximo did-finish-load */
  }
}

function marketState() {
  if (!view) return { zoom, canBack: false, canForward: false, url: '', account };
  const h = view.webContents.navigationHistory;
  return { zoom, canBack: h.canGoBack(), canForward: h.canGoForward(), url: view.webContents.getURL(), account };
}

function saneBounds(b) {
  if (!b || typeof b !== 'object') return null;
  const x = Math.round(Number(b.x) || 0);
  const y = Math.round(Number(b.y) || 0);
  const width = Math.round(Number(b.width) || 0);
  const height = Math.round(Number(b.height) || 0);
  if (width < 60 || height < 60) return null;
  return { x, y, width, height };
}

function ensureView() {
  if (view || !shared.mainWin || shared.mainWin.isDestroyed()) return view;
  view = new WebContentsView({
    webPreferences: { partition: PARTITION, contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  view.setBackgroundColor('#000000');
  const wc = view.webContents;
  wc.session.setPermissionRequestHandler((_w, _p, done) => done(false));
  wc.session.on('will-download', (e) => e.preventDefault());
  wc.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) void wc.loadURL(url);
    return { action: 'deny' };
  });
  wc.on('did-finish-load', () => {
    wc.setZoomFactor(zoom);
    void detectAccount(wc);
  });
  void marketHome()
    .then((url) => {
      loadedHome = url;
      return wc.loadURL(url);
    })
    .catch((err) => dlog('mercado: falha ao carregar', String(err?.message || err)));
  return view;
}

function show(b) {
  const bounds = saneBounds(b);
  if (!bounds || !shared.mainWin || shared.mainWin.isDestroyed()) return;
  const v = ensureView();
  if (!v) return;
  // Liga mudou nas Configurações desde que a vista foi criada: recarrega na liga nova.
  void marketHome().then((url) => {
    if (url !== loadedHome) {
      loadedHome = url;
      void v.webContents.loadURL(url).catch(() => {});
    }
  });
  v.setBounds(bounds);
  if (!shown) {
    shared.mainWin.contentView.addChildView(v);
    shown = true;
  }
  v.setVisible(true);
}

function setBounds(b) {
  if (!shown || !view) return;
  const bounds = saneBounds(b);
  if (bounds) view.setBounds(bounds);
}

function hide() {
  if (!shown || !view || !shared.mainWin || shared.mainWin.isDestroyed()) return;
  try {
    shared.mainWin.contentView.removeChildView(view);
  } catch {
    /* a vista pode já ter saído */
  }
  shown = false;
}

// Barra do mercado: voltar/avançar/recarregar/início/zoom (estado volta para o renderer).
async function marketAction(action) {
  if (action === 'home') {
    const url = await marketHome();
    loadedHome = url;
    if (view) await view.webContents.loadURL(url).catch(() => {});
    return marketState();
  }
  if (!view) return marketState();
  const wc = view.webContents;
  const h = wc.navigationHistory;
  if (action === 'back' && h.canGoBack()) h.goBack();
  else if (action === 'forward' && h.canGoForward()) h.goForward();
  else if (action === 'reload') wc.reload();
  else if (action === 'zoom-in' || action === 'zoom-out') {
    zoom = Math.round(Math.min(1.3, Math.max(0.5, zoom + (action === 'zoom-in' ? 0.1 : -0.1))) * 10) / 10;
    wc.setZoomFactor(zoom);
  } else if (action === 'state') {
    await detectAccount(wc);
  }
  return marketState();
}

function registerMarketIpc() {
  ipcMain.handle('market:show', (_e, bounds) => show(bounds));
  ipcMain.handle('market:bounds', (_e, bounds) => setBounds(bounds));
  ipcMain.handle('market:hide', () => hide());
  ipcMain.handle('market:action', (_e, action) => marketAction(String(action)));
}

function isMarketContents(wc) {
  return !!view && wc === view.webContents;
}

Object.assign(exports, { registerMarketIpc, showMarket: show, hideMarket: hide, setMarketBounds: setBounds, isMarketContents });
