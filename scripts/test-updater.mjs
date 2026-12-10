// Usage: npm run test:updater
// Modo duplo: nosso repo atualiza de verdade; o Guia só avisa (nunca instala daqui). Electron/fetch simulados.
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
let ownTag = '1.1.0';
global.fetch = async (url) => {
  const u = String(url);
  const own = u.includes('Danrleyhsz/refugio-do-exilado');
  return {
    status: 200,
    ok: true,
    json: async () => ({
      tag_name: own ? `v${ownTag}` : 'v0.9.0',
      html_url: own ? 'https://github.com/Danrleyhsz/refugio-do-exilado/releases/tag/v' + ownTag : 'https://github.com/zahduk/guia-do-exilado/releases/tag/v0.9.0',
      body: 'notas',
      assets: [],
    }),
  };
};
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

let st = await up.check();
check('Guia 0.9.0 (acima da base 0.8.3) aparece como revisão pendente', st.state === 'available' && st.latest === '0.9.0' && st.source === 'upstream');

await up.install();
check('instalar a partir do Guia é recusado', up.status.state === 'error');

st = await up.markSeen();
check('abrir as novidades dispensa o aviso do Guia', st.state === 'none');

st = await up.check();
check('a mesma versão do Guia não volta a avisar', st.state === 'none');

// Nosso repo com versão maior: vira atualização de verdade (instalar liberado pela fonte).
ownTag = '1.3.0';
st = await up.check();
check('versão nova NOSSA aparece como atualização própria', st.state === 'available' && st.latest === '1.3.0' && st.source === 'own');

console.log(errors ? `\nUpdater: ${errors} falha(s).` : '\nUpdater (modo duplo): todos os testes ok.');
process.exit(errors ? 1 : 0);
