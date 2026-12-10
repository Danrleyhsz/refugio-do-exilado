'use strict';
// Baseline item ("item equipado de referência"): the hotkey copies the hovered item and
// stores its raw text per item class in config.baseline.items, so the price check can
// compare any other item of that class against the one the player is actually wearing.
// Same copy flow as the Wiki mods check; clipboard-watch routes the copy here first.
const shared = require('../app/shared.cjs');
const { dlog } = require('../app/debug-log.cjs');
const { foregroundInfo, modifiersOf, copyItemForPrice, copyItemAfterRelease, cancelCopyAfterRelease, copyDeadline, COPY_WAIT_MS } = require('../app/win32.cjs');
const { itemClassOf, itemNameOf } = require('../app/item-text.cjs');
const overlays = require('../windowing/overlays.cjs');

let pending = null;
let copyId = -1;
let poll = null;

function startBaselineRegister(accel) {
  const now = Date.now();
  const fg = foregroundInfo();
  if (!fg.poeFocused) {
    dlog('referência: atalho ignorado (jogo sem foco)', { cls: fg.className || '' });
    return;
  }
  dlog('referência: tecla');
  pending = { since: now, until: now + COPY_WAIT_MS };
  if (modifiersOf(accel).includes('shift')) {
    copyId = copyItemAfterRelease(
      accel,
      () => {
        if (pending) pending = { ...pending, until: Date.now() + COPY_WAIT_MS };
      },
      () => foregroundInfo().poeFocused,
    );
  } else {
    copyId = -1;
    copyItemForPrice(accel || '');
  }
  if (poll) clearInterval(poll);
  poll = setInterval(() => {
    if (pending) pending = { ...pending, until: copyDeadline(pending, accel || '') };
    if (!pending || Date.now() > pending.until) {
      if (pending) dlog('referência: o jogo não copiou o item a tempo');
      cancelCopyAfterRelease(copyId);
      clearInterval(poll);
      poll = null;
      pending = null;
      return;
    }
    void require('./clipboard-watch.cjs').clipboardTick();
  }, 40);
}

function baselineRequestAge() {
  return pending && Date.now() < pending.until ? Date.now() - pending.since : -1;
}

function takePendingBaseline() {
  const pend = pending;
  pending = null;
  if (poll) {
    clearInterval(poll);
    poll = null;
  }
  return pend;
}

function showBaseline(text) {
  const itemClass = itemClassOf(text);
  if (!itemClass) {
    dlog('referência: item sem classe reconhecível');
    return;
  }
  const items = { ...(shared.config?.baseline?.items || {}), [itemClass]: text };
  shared.config.baseline = { items };
  shared.configStore.write(shared.config);
  overlays.broadcastConfig();
  const name = itemNameOf(text);
  dlog('referência salva', { cls: itemClass, name });
  overlays.send(shared.mainWin, 'baseline:registered', { itemClass, name });
}

function baselineFor(text) {
  const itemClass = itemClassOf(text);
  return itemClass ? shared.config?.baseline?.items?.[itemClass] : undefined;
}

Object.assign(exports, { startBaselineRegister, baselineRequestAge, takePendingBaseline, showBaseline, baselineFor });
