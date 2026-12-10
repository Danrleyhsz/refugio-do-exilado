'use strict';
// Dois modos:
// - OWN_REPO vazio (hoje): só CHECA o Guia do Exilado (app de origem) e avisa que saiu versão nova
//   para revisarmos se compensa portar. NUNCA baixa/instala de lá.
// - OWN_REPO preenchido (repo próprio publicado): auto-update real, com SHA-256 conferido.
const { app } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { Readable, Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { tr } = require('./lang.cjs');

// Repo próprio para auto-update real. Vazio = modo revisão do app de origem (abaixo).
const OWN_REPO = '';
const UPSTREAM_REPO = 'zahduk/guia-do-exilado';
// Versão do Guia do Exilado que já incorporamos nesta base. Versão maior que esta = novidade para revisar.
const BASE_UPSTREAM_VERSION = '0.8.3';
const REPO = OWN_REPO || UPSTREAM_REPO;
/** Longest wait for the release check, and longest time the installer download may go without receiving any data. */
const CHECK_TIMEOUT_MS = 15000;
const DOWNLOAD_STALL_MS = 60 * 1000;
const HEADERS = { 'User-Agent': 'refugio-do-exilado-updater', Accept: 'application/vnd.github+json' };

function parseVersion(v) {
  return String(v || '')
    .replace(/^v/i, '')
    .split(/[.-]/)
    .slice(0, 3)
    .map((n) => parseInt(n, 10) || 0);
}

function isNewer(latest, current) {
  const a = parseVersion(latest);
  const b = parseVersion(current);
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] > b[i];
  }
  return false;
}

class Updater {
  constructor(emit, log) {
    this.emit = emit;
    this.log = log || (() => {});
    this.current = process.env.GDE_FAKE_VERSION || app.getVersion();
    this.portableFile = process.env.PORTABLE_EXECUTABLE_FILE || null;
    this.kind = !app.isPackaged ? 'dev' : this.portableFile ? 'portable' : 'installed';
    this.source = OWN_REPO ? 'own' : 'upstream';
    this.status = { state: 'idle', current: this.current, kind: this.kind, source: this.source };
    this.release = null;
    this.busy = false;
  }

  set(patch) {
    this.status = { ...this.status, ...patch };
    this.emit(this.status);
  }

  async check() {
    if (this.busy) return this.status;
    this.set({ state: 'checking', error: undefined });
    try {
      const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: HEADERS, signal: AbortSignal.timeout(CHECK_TIMEOUT_MS) });
      if (res.status === 404) {
        this.set({ state: 'none', checkedAt: Date.now() });
        return this.status;
      }
      if (!res.ok) throw new Error(tr('GitHub respondeu ', 'GitHub replied ') + res.status);
      const rel = await res.json();
      this.release = rel;
      const latest = String(rel.tag_name || '').replace(/^v/i, '');
      // No modo upstream, "nova" é em relação à versão do Guia já incorporada nesta base
      // (nossos números de versão são outros), e some depois que o usuário abre as novidades.
      const available =
        this.source === 'own' ? isNewer(latest, this.current) : isNewer(latest, BASE_UPSTREAM_VERSION) && latest !== this.seenUpstream();
      this.set({
        state: available ? 'available' : 'none',
        latest,
        url: rel.html_url,
        notes: String(rel.body || '').slice(0, 4000),
        checkedAt: Date.now(),
      });
      this.log('update check', { current: this.current, latest, available });
    } catch (err) {
      this.set({ state: 'error', error: String(err.message || err) });
      this.log('update erro', String(err.message || err));
    }
    return this.status;
  }

  seenFile() {
    return path.join(app.getPath('userData'), 'upstream-seen.json');
  }

  seenUpstream() {
    try {
      return String(JSON.parse(fs.readFileSync(this.seenFile(), 'utf8')).tag || '');
    } catch {
      return '';
    }
  }

  // O usuário abriu as novidades do Guia: dispensa o aviso até sair outra versão.
  async markSeen() {
    const latest = this.status.latest || String(this.release?.tag_name || '').replace(/^v/i, '');
    if (latest) {
      try {
        fs.writeFileSync(this.seenFile(), JSON.stringify({ tag: latest }));
      } catch {
        /* sem o arquivo o aviso volta na próxima checagem; nada quebra */
      }
    }
    this.set({ state: 'none', error: undefined });
    return this.status;
  }

  pickAsset() {
    const assets = this.release?.assets || [];
    const want = this.kind === 'portable' ? /portatil\.exe$/i : /instalador\.exe$/i;
    return assets.find((a) => want.test(a.name));
  }

  async download(asset, dest) {
    const url = new URL(asset.browser_download_url);
    if (url.hostname !== 'github.com') throw new Error(tr('Endereço de download inesperado', 'Unexpected download address'));
    // Aborts only a stalled download (no data for a while): a slow connection that keeps progressing is not cut.
    const ctl = new AbortController();
    let stall = setTimeout(() => ctl.abort(), DOWNLOAD_STALL_MS);
    const alive = () => {
      clearTimeout(stall);
      stall = setTimeout(() => ctl.abort(), DOWNLOAD_STALL_MS);
    };
    let res;
    try {
      res = await fetch(url, { headers: { 'User-Agent': HEADERS['User-Agent'] }, redirect: 'follow', signal: ctl.signal });
    } catch (err) {
      clearTimeout(stall);
      throw err;
    }
    if (!res.ok || !res.body) {
      clearTimeout(stall);
      throw new Error(tr('Falha no download (', 'Download failed (') + res.status + ')');
    }
    const total = Number(res.headers.get('content-length')) || asset.size || 0;
    const tmp = dest + '.part';
    const hash = crypto.createHash('sha256');
    let done = 0;
    let lastEmit = 0;
    const meter = new Transform({
      transform: (chunk, _enc, next) => {
        alive();
        hash.update(chunk);
        done += chunk.length;
        if (Date.now() - lastEmit > 250) {
          lastEmit = Date.now();
          this.set({ state: 'downloading', progress: total ? done / total : 0 });
        }
        next(null, chunk);
      },
    });
    try {
      await pipeline(Readable.fromWeb(res.body), meter, fs.createWriteStream(tmp));
      if (asset.size && done !== asset.size) throw new Error(tr('Download incompleto', 'Incomplete download'));
      const digest = String(asset.digest || '');
      if (!digest.startsWith('sha256:')) throw new Error(tr('A Release não informa o SHA-256 do arquivo; atualização recusada por segurança.', 'The release does not provide the file SHA-256; update refused for safety.'));
      if (digest.slice(7).toLowerCase() !== hash.digest('hex')) throw new Error(tr('Arquivo corrompido (SHA-256 diferente)', 'Corrupted file (SHA-256 mismatch)'));
      clearTimeout(stall);
      fs.renameSync(tmp, dest);
    } catch (err) {
      clearTimeout(stall);
      try {
        fs.rmSync(tmp, { force: true });
      } catch {
        /* the partial file stays; the next try overwrites it */
      }
      throw err;
    }
  }

  async install() {
    if (this.busy) return;
    if (this.source === 'upstream') {
      this.set({
        state: 'error',
        error: tr(
          'Esta versão é do Guia do Exilado: só avisamos. Atualizar daqui é decisão nossa, nunca automática.',
          'This is a Guia do Exilado release: we only notify. Updating from it is our call, never automatic.',
        ),
      });
      return;
    }
    if (this.kind === 'dev') {
      this.set({ state: 'error', error: tr('Atualização automática só funciona no EXE.', 'Automatic update only works in the packaged app.') });
      return;
    }
    if (!this.release) await this.check();
    const asset = this.pickAsset();
    if (!asset) {
      this.set({ state: 'error', error: tr('A release não tem o EXE esperado.', 'The release does not have the expected EXE.') });
      return;
    }
    this.busy = true;
    try {
      this.set({ state: 'downloading', progress: 0, error: undefined });
      const dir = this.kind === 'portable' ? path.dirname(this.portableFile) : app.getPath('temp');
      // basename: the file always lands in dir, whatever the release lists as its name.
      const dest = path.join(dir, path.basename(asset.name));
      await this.download(asset, dest);
      this.set({ state: 'installing' });
      this.log('update instalando', { kind: this.kind, file: asset.name });
      const args = this.kind === 'installed' ? ['/S', '--force-run'] : [];
      const child = spawn(dest, args, { detached: true, stdio: 'ignore' });
      // Only closes the app once the new EXE really started (a blocked or removed file fails here).
      await new Promise((resolve, reject) => child.once('spawn', resolve).once('error', reject));
      child.unref();
      setTimeout(() => app.quit(), 600);
    } catch (err) {
      this.set({ state: 'error', error: String(err.message || err) });
      this.log('update erro', String(err.message || err));
    } finally {
      this.busy = false;
    }
  }
}

module.exports = { Updater };
