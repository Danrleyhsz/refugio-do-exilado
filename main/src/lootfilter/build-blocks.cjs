'use strict';
// Merges the generated build blocks (renderer/src/web/lootfilter/build-blocks.ts) into
// the serialized filter at Apply time: any previous generated segment is replaced, so
// regenerating never stacks duplicates. Markers must match the renderer's.
const BUILD_BLOCKS_START = '# === Refugio: build (gerado) ===';
const BUILD_BLOCKS_END = '# === fim Refugio build ===';

function stripBuildBlocks(text) {
  const lines = String(text).split(/\r?\n/);
  const start = lines.findIndex((l) => l.trim() === BUILD_BLOCKS_START);
  if (start < 0) return text;
  const end = lines.findIndex((l, i) => i > start && l.trim() === BUILD_BLOCKS_END);
  if (end < 0) return text;
  return [...lines.slice(0, start), ...lines.slice(end + 1)].join('\n').replace(/\n{3,}/g, '\n\n');
}

function applyBuildBlocks(text, blocks) {
  const clean = stripBuildBlocks(text);
  const blockText = typeof blocks === 'string' ? blocks.trim() : '';
  if (!blockText) return clean;
  const lines = clean.split(/\r?\n/);
  let at = lines.findIndex((l) => {
    const t = l.trim();
    return t && !t.startsWith('#');
  });
  if (at < 0) at = lines.length;
  return [...lines.slice(0, at), blockText, '', ...lines.slice(at)].join('\n');
}

Object.assign(exports, { BUILD_BLOCKS_START, BUILD_BLOCKS_END, stripBuildBlocks, applyBuildBlocks });
