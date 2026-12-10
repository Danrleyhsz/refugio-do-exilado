// Which stage of a followed build fits the character level. Pure: shared by the My build page, the Alt+B card and the notice.
import type { FollowStage } from '../../../../../ipc/models';

export interface AreaLevel {
  act: number;
  levelMin?: number | null;
}

// Act N starts at the lowest area level of that act (act 1 at level 1); acts without area levels stay unknown.
export function actStarts(areas: readonly AreaLevel[]): Map<number, number> {
  const out = new Map<number, number>();
  for (const a of areas) {
    if (a.levelMin == null || !Number.isFinite(a.levelMin)) continue;
    const lv = Math.max(1, Math.floor(a.levelMin));
    const cur = out.get(a.act);
    if (cur == null || lv < cur) out.set(a.act, lv);
  }
  if (out.has(1)) out.set(1, 1);
  return out;
}

export function stageStart(stage: FollowStage, acts: ReadonlyMap<number, number>): number | null {
  if (stage.userLevel != null) return stage.userLevel;
  if (stage.level != null) return stage.level;
  if (stage.act != null) return acts.get(stage.act) ?? null;
  return null;
}

// The stage before idx that the player did not skip (what a stage is compared with).
export function previousStage(stages: readonly FollowStage[], idx: number): FollowStage | null {
  for (let i = idx - 1; i >= 0; i--) if (!stages[i].skipped) return stages[i];
  return null;
}

// The stage with the highest start level the character has reached; stages without a level or skipped are never picked on their own.
export function currentStageIndex(stages: readonly FollowStage[], level: number | null, acts: ReadonlyMap<number, number>): number {
  if (!stages.length) return -1;
  let best = -1;
  let bestStart = -Infinity;
  for (let i = 0; i < stages.length; i++) {
    if (stages[i].skipped) continue;
    const start = stageStart(stages[i], acts);
    if (start == null || level == null || start > level) continue;
    if (start >= bestStart) {
      best = i;
      bestStart = start;
    }
  }
  if (best >= 0) return best;
  const first = stages.findIndex((s) => !s.skipped);
  return first >= 0 ? first : 0;
}

// The next stage that starts above the current level (for "next stage at level N").
export function nextStageStart(stages: readonly FollowStage[], level: number | null, acts: ReadonlyMap<number, number>): number | null {
  if (level == null) return null;
  let next: number | null = null;
  for (const s of stages) {
    if (s.skipped) continue;
    const start = stageStart(s, acts);
    if (start != null && start > level && (next == null || start < next)) next = start;
  }
  return next;
}

// A level-up that moves the character into another stage (only then the in-game notice shows).
export function enteredStage(stages: readonly FollowStage[], from: number | null, to: number, acts: ReadonlyMap<number, number>): number | null {
  if (from == null || to <= from) return null;
  const before = currentStageIndex(stages, from, acts);
  const after = currentStageIndex(stages, to, acts);
  return after !== before && stageStart(stages[after], acts) != null ? after : null;
}

export interface NoticeGroup {
  skill: string;
  // A skill the previous stage did not use: everything in it is new.
  isNew: boolean;
  supports: string[];
}

// Per skill: new skills, and supports that were not linked to that skill before. New skills first, then the ones gaining more.
// Groups turned off in PoB are alternatives: they never count as gems that come in or leave.
const usedGroups = (stage: FollowStage | null) => (stage?.groups ?? []).filter((g) => g.enabled !== false);

// Supports of each skill across all its groups (the same skill may sit in two groups).
function supportsBySkill(stage: FollowStage): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const g of usedGroups(stage)) {
    const sups = g.gems.filter((x) => x.support).map((x) => x.name);
    for (const s of g.gems.filter((x) => !x.support)) out.set(s.name, new Set([...(out.get(s.name) ?? []), ...sups]));
  }
  return out;
}

export function noticeGroups(prev: FollowStage | null, cur: FollowStage): NoticeGroup[] {
  if (!prev) return [];
  const before = supportsBySkill(prev);
  const out: NoticeGroup[] = [];
  for (const [skill, sups] of supportsBySkill(cur)) {
    const had = before.get(skill);
    const supports = had ? [...sups].filter((n) => !had.has(n)) : [...sups];
    if (!had || supports.length) out.push({ skill, isNew: !had, supports });
  }
  return out.sort((a, b) => Number(b.isNew) - Number(a.isNew) || b.supports.length - a.supports.length);
}

export interface StageDiff {
  addedGems: string[];
  removedGems: string[];
  addedNodes: number;
}

// What changed from the previous stage: gems that appear or leave, and passive points added.
export function diffStages(prev: FollowStage | null, cur: FollowStage): StageDiff {
  const names = (s: FollowStage | null) => new Set(usedGroups(s).flatMap((g) => g.gems.map((x) => x.name)));
  const a = names(prev);
  const b = names(cur);
  const prevNodes = new Set(prev?.tree?.nodes ?? []);
  return {
    addedGems: prev ? [...b].filter((n) => !a.has(n)) : [],
    removedGems: prev ? [...a].filter((n) => !b.has(n)) : [],
    addedNodes: prev?.tree && cur.tree ? cur.tree.nodes.filter((n) => !prevNodes.has(n)).length : 0,
  };
}
