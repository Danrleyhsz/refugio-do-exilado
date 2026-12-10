'use strict';
// What the main window sends to the Alt+B card and the stage notice, checked before it reaches them (no Electron here).

const MAX_STAGES = 60;
const MAX_TEXT = 200;
const MAX_LIST = 30;

const cleanText = (v) => String(v ?? '').slice(0, MAX_TEXT);
const cleanList = (v) => (Array.isArray(v) ? v.slice(0, MAX_LIST).map(cleanText) : []);
// null and '' are not 0 (Number(null) is 0).
const intOr = (v, fallback) => (v == null || v === '' || !Number.isFinite(Number(v)) ? fallback : Math.round(Number(v)));

function cleanFollowNotice(n) {
  if (!n || typeof n !== 'object') return null;
  const level = intOr(n.level, null);
  if (level == null) return null;
  return {
    buildName: cleanText(n.buildName),
    stageTitle: cleanText(n.stageTitle),
    level,
    addedGems: cleanList(n.addedGems),
    removedGems: cleanList(n.removedGems),
    addedNodes: Math.max(0, intOr(n.addedNodes, 0)),
    iconGem: cleanText(n.iconGem),
    fromLevel: intOr(n.fromLevel, level),
    toLevel: intOr(n.toLevel, null),
    groups: (Array.isArray(n.groups) ? n.groups.slice(0, MAX_LIST) : [])
      .filter((g) => g && typeof g === 'object')
      .map((g) => ({ skill: cleanText(g.skill), isNew: g.isNew === true, supports: cleanList(g.supports) })),
  };
}

function validCardState(state) {
  if (!state || typeof state !== 'object') return false;
  if (state.build !== null && (typeof state.build !== 'object' || !Array.isArray(state.build.stages) || state.build.stages.length > MAX_STAGES)) return false;
  return Array.isArray(state.starts) && state.starts.length <= MAX_STAGES;
}

Object.assign(exports, { cleanFollowNotice, validCardState, MAX_STAGES });
