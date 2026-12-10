'use strict';
// PoE Vault guides are articles without a planner: the build comes from the pobb.in link some of them carry.
const { HOSTS, classifyInput } = require('./import-input.cjs');
const { fail } = require('./follow-errors.cjs');
const paste = require('./import-paste.cjs');

const RE_POBBIN_LINK = /https?:\/\/(?:www\.)?pobb\.in\/(?:pob\/)?([A-Za-z0-9_-]{1,80})/;

function pobLinkFromGuide(html) {
  const id = RE_POBBIN_LINK.exec(String(html || ''))?.[1];
  return id ? `https://pobb.in/${id}` : null;
}

// Only on the player's request: one guide page and the PoB it links to.
async function importPoeVault(target, opts, deps) {
  const html = await deps.fetchText(target.url, { hosts: [HOSTS.poevault], accept: 'text/html' });
  const link = pobLinkFromGuide(html);
  const pob = link ? classifyInput(link) : null;
  if (pob?.kind !== 'paste') fail('no-pob');
  return paste.importPaste({ ...pob, sourceKind: 'poevault', url: target.url }, opts, deps);
}

Object.assign(exports, { pobLinkFromGuide, importPoeVault });
