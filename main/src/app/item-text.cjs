'use strict';

function looksLikeItem(text) {
  return (/^Item Class: /m.test(text) && /^Rarity: /m.test(text)) || (/^Classe do Item: /m.test(text) && /^Raridade: /m.test(text));
}

function isPtItem(text) {
  return /^Classe do Item: /m.test(text);
}

// "Item Class: Gloves" / "Classe do Item: Peitorais" — the baseline registry key.
function itemClassOf(text) {
  const m = /^(?:Item Class|Classe do Item):\s*(.+)$/m.exec(String(text || ''));
  return m ? m[1].trim() : '';
}

// First line that is not a header: the item name (unique name or base).
function itemNameOf(text) {
  for (const line of String(text || '').split(/\r?\n/)) {
    const t = line.trim();
    if (!t || /^(Item Class|Classe do Item|Rarity|Raridade):/.test(t)) continue;
    return t;
  }
  return '';
}

Object.assign(exports, { looksLikeItem, isPtItem, itemClassOf, itemNameOf });
