// Usage: npm run test:updater
// Modo revisão: versão nova do Guia só avisa; nunca instala daqui. Electron e fetch são simulados.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Module, { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gde-upd-'));
const fakeElectron = {
  app: {
    getVersion: () => '1.2.0',
    isPackaged: true,
    getPath: () => dir,
    quit: () => {},
  },
};
const originalLoad = Module._load;
Module._load = function (request, ...rest) {
  return request === 'electron' ? fakeElectron : originalLoad.call(this, request, ...rest);
};
global.fetch = async () => ({
  status: 200,
  ok: true,
  json: async () => ({
    tag_name: 'v0.9.0',
    html_url: 'https://github.com/zahduk/guia-do-exilado/releases/tag/v0.9.0',
    body: 'novidades',
    assets: [],
  }),
});
process.env.PORTABLE_EXECUTABLE_FILE = path.join(dir, 'Refugio.exe');

const { Updater } = require('../main/src/app/updater.cjs');

let errors = 0;
const check = (name, cond) => {
  if (!cond) {
    errors++;
    console.log('ERRO:', name);
  } else console.log('ok -', name);
};

const up = new Updater(() => {}, () => {});
check('fonte é upstream (Guia)', up.source === 'upstream');

let st = await up.check();
check('Guia 0.9.0 (acima da base 0.8.2) aparece como disponível para revisão', st.state === 'available' && st.latest === '0.9.0' && st.source === 'upstream');

await up.install();
check('instalar a partir do Guia é recusado', up.status.state === 'error');

st = await up.markSeen();
check('abrir as novidades dispensa o aviso', st.state === 'none');

st = await up.check();
check('a mesma versão não volta a avisar', st.state === 'none');

console.log(errors ? `\nUpdater: ${errors} falha(s).` : '\nUpdater (modo revisão): todos os testes ok.');
process.exit(errors ? 1 : 0);
