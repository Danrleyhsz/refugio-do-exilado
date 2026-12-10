// Runs every check:* and test:* script from package.json, in order; exits 1 if any fails. Usage: npm test
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';

const scripts = Object.keys(JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).scripts);
const names = scripts.filter((s) => /^(check|test):/.test(s));
const failed = [];
for (const name of names) {
  const t = Date.now();
  const r = spawnSync('npm', ['run', '-s', name], { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', shell: true });
  const last = (r.stdout + r.stderr).trim().split('\n').pop();
  console.log(`${r.status === 0 ? 'ok  ' : 'FALHOU'} ${name} (${((Date.now() - t) / 1000).toFixed(1)}s) ${last}`);
  if (r.status !== 0) failed.push(name);
}
console.log(failed.length ? `\n${failed.length} de ${names.length} falharam: ${failed.join(', ')}` : `\nTodos os ${names.length} passaram.`);
process.exit(failed.length ? 1 : 0);
