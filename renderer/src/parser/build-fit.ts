import type { FollowItem, FollowStage } from '../../../ipc/models';
import { flatModLines, modTemplate } from './item-diff';
import type { ParsedItem } from './item-parser';

// Does this item belong to the followed build's current stage? Mirrors the EE2 fork's
// build panel checks: exact planned item (unique name or base), mods overlapping the
// planned item's mods, or just the same slot when the planned item is a generic
// placeholder. Pure: tested by `npm run test:item-diff`.

export type BuildFitVerdict = 'exact' | 'base' | 'fits' | 'slot' | 'no';

export interface BuildFit {
  verdict: BuildFitVerdict;
  slot: string;
  plannedName: string;
  plannedBase: string;
  // Share of the planned item's mod templates also present on the checked item (0..1).
  overlap: number | null;
}

const TWO_HAND = /two hand|bows|crossbows|staves|warstaves|quarterstaves/i;
const ONE_HAND_OR_OFFHAND = /daggers|claws|flails|spears|wands|sceptres|foci|talismans|one hand/i;
const OFFHAND_ONLY = /^(quivers|shields|tower shields|crest shields|targes|bucklers)$/i;

export function slotCandidates(item: ParsedItem): string[] {
  const cls = item.itemClass.trim();
  switch (cls) {
    case 'Body Armours':
      return ['body'];
    case 'Helmets':
      return ['helmet'];
    case 'Gloves':
      return ['gloves'];
    case 'Boots':
      return ['boots'];
    case 'Belts':
      return ['belt'];
    case 'Amulets':
      return ['amulet'];
    case 'Rings':
      return ['ring1', 'ring2', 'ring3'];
    case 'Charms':
      return ['charm1', 'charm2', 'charm3'];
    case 'Flasks':
      return ['flask1', 'flask2'];
  }
  if (OFFHAND_ONLY.test(cls)) return ['offhand'];
  if (TWO_HAND.test(cls)) return ['weapon'];
  if (ONE_HAND_OR_OFFHAND.test(cls)) return ['weapon', 'offhand'];
  return [];
}

export interface GemFit {
  name: string;
  desiredLevel: number | null;
  currentLevel: number | null;
  state: 'ready' | 'upar' | 'not';
}

// Gem checklist against the stage: is this gem in the build, and is it at the level
// the guide asks for at this stage? (The EE2 fork's gemPhase/gemLevel check.)
export function buildGemFit(item: ParsedItem, stage: FollowStage | null): GemFit | null {
  if (!stage || (!/gem/i.test(item.itemClass) && item.rarity !== 'Gem')) return null;
  const currentLevel = item.itemLevel ?? item.levelReq ?? null;
  const name = item.name || item.base;
  const found = (stage.groups ?? []).flatMap((g) => g.gems ?? []).find((g) => sameText(g.name, item.name) || sameText(g.name, item.base));
  if (!found) return { name, desiredLevel: null, currentLevel, state: 'not' };
  const desiredLevel = found.level ?? null;
  const state = desiredLevel == null || currentLevel == null || currentLevel >= desiredLevel ? 'ready' : 'upar';
  return { name: found.name || name, desiredLevel, currentLevel, state };
}

function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

function sameText(a: string, b: string): boolean {
  return !!a && !!b && fold(a) === fold(b);
}

export function buildFit(item: ParsedItem, planned: readonly FollowItem[]): BuildFit | null {
  const slots = slotCandidates(item);
  if (!slots.length) return null;
  const candidates = planned.filter((p) => slots.includes(p.slot));
  if (!candidates.length) return null;

  const checked = new Set(flatModLines(item).map((l) => modTemplate(l.text)));
  let best: BuildFit | null = null;
  let bestRank = -1;
  for (const p of candidates) {
    const plannedTemplates = [...new Set((p.mods ?? []).map((m) => modTemplate(m)))];
    const hits = plannedTemplates.filter((t) => checked.has(t)).length;
    const overlap = plannedTemplates.length ? hits / plannedTemplates.length : null;
    const exactName = sameText(p.name, item.name) && fold(p.name) !== fold(item.base);
    const exactBase = sameText(p.base, item.base) || sameText(p.base, item.name);
    const specific = (!!p.name && fold(p.rarity) === 'unique') || !!p.base;
    const verdict: BuildFitVerdict = exactName
      ? 'exact'
      : exactBase
        ? 'base'
        : overlap != null && overlap >= 0.4
          ? 'fits'
          : specific
            ? 'no'
            : 'slot';
    const rank = verdict === 'exact' ? 4 : verdict === 'base' ? 3 : verdict === 'fits' ? 2 : verdict === 'slot' ? 1 : 0;
    if (rank > bestRank) {
      bestRank = rank;
      best = { verdict, slot: p.slot, plannedName: p.name, plannedBase: p.base, overlap };
      if (rank === 4) break;
    }
  }
  return best;
}
