import type { FollowStage } from '../../../../ipc/models';
import { resolveBaseName } from '../builds/follow/base-path';

// Generated loot-filter blocks for the followed build's stage: the planned items'
// bases (uniques first) highlighted green at the top of the filter, so build gear
// jumps out of a drop pile. Only Show rules are added — nothing is ever hidden here,
// and the online filter itself is never touched (blocks are merged at Apply time).
// The markers must match main/src/lootfilter/build-blocks.cjs.
export const BUILD_BLOCKS_START = '# === Refugio: build (gerado) ===';
export const BUILD_BLOCKS_END = '# === fim Refugio build ===';

const RARITY_LINES: Record<string, string> = { unique: 'Unique', rare: 'Rare', magic: 'Magic', normal: 'Normal' };

let codesCache: Promise<Record<string, string>> | null = null;
export function loadBaseCodes(): Promise<Record<string, string>> {
  codesCache ??= fetch('data/base-codes.json')
    .then((r) => r.json())
    .catch(() => ({}));
  return codesCache;
}

export function buildBlocksText(stage: FollowStage, codes: Readonly<Record<string, string>> = {}): string {
  const seen = new Set<string>();
  const rows: { unique: boolean; lines: string[] }[] = [];
  for (const it of stage.items ?? []) {
    const base = (it.base || resolveBaseName(it.basePath, codes)).trim().replace(/"/g, '');
    if (!base) continue;
    const rarity = RARITY_LINES[String(it.rarity ?? '').toLowerCase()] ?? '';
    const key = `${rarity}|${base.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const unique = rarity === 'Unique';
    const lines = ['Show', `\tBaseType == "${base}"`];
    if (rarity) lines.push(`\tRarity ${rarity}`);
    lines.push(
      `\tSetFontSize ${unique ? 45 : 42}`,
      '\tSetTextColor 80 255 80 255',
      '\tSetBorderColor 80 255 80 255',
      '\tSetBackgroundColor 0 50 0 240',
      '\tPlayEffect Green',
      '\tMinimapIcon 0 Green Star',
    );
    rows.push({ unique, lines });
  }
  if (!rows.length) return '';
  rows.sort((a, b) => Number(b.unique) - Number(a.unique));
  return [BUILD_BLOCKS_START, `# ${stage.title}`, ...rows.flatMap((r) => [...r.lines, '']), BUILD_BLOCKS_END].join('\n');
}
