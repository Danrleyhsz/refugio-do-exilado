import type { ModPart, ParsedItem } from './item-parser';

// Direct item-vs-item comparison (equipped × dropped), no PoB involved: mod lines are
// matched by their text with numbers blanked out, so "+65 to maximum Life" meets
// "+80 to maximum Life" and the numeric deltas are what is left to show. Pure: tested
// by `npm run test:item-diff`.

export interface DiffLine {
  kind: string;
  textA: string;
  textB: string;
  numsA: number[];
  numsB: number[];
}

export interface DiffOnly {
  kind: string;
  text: string;
}

export interface DiffProp {
  label: string;
  textA: string;
  textB: string;
  numsA: number[];
  numsB: number[];
}

export interface ItemDiff {
  common: DiffLine[];
  onlyA: DiffOnly[];
  onlyB: DiffOnly[];
  props: DiffProp[];
}

const NUM_RE = /[+-]?\d+(?:\.\d+)?/g;

function partText(p: ModPart): string {
  if (p.text !== undefined) return p.text;
  return p.shown ?? String(p.value ?? '');
}

function lineText(parts: ModPart[]): string {
  return parts.map(partText).join('').replace(/\s+/g, ' ').trim();
}

function numbersOf(text: string): number[] {
  return [...text.matchAll(NUM_RE)].map((m) => parseFloat(m[0]));
}

export function modTemplate(text: string): string {
  return text.toLowerCase().replace(NUM_RE, '#');
}

function templateOf(text: string): string {
  return modTemplate(text);
}

interface FlatLine {
  kind: string;
  text: string;
}

function modLines(item: ParsedItem): FlatLine[] {
  const out: FlatLine[] = [];
  for (const mod of item.mods) {
    for (const line of mod.lines) {
      const text = lineText(line);
      if (text) out.push({ kind: mod.kind, text });
    }
  }
  return out;
}

export function flatModLines(item: ParsedItem): FlatLine[] {
  return modLines(item);
}

export function diffItems(a: ParsedItem, b: ParsedItem): ItemDiff {
  const linesA = modLines(a);
  const linesB = modLines(b);
  const key = (l: FlatLine) => `${l.kind}|${templateOf(l.text)}`;
  const waiting = new Map<string, number[]>();
  linesB.forEach((l, i) => {
    const k = key(l);
    waiting.set(k, [...(waiting.get(k) ?? []), i]);
  });
  const usedB = new Set<number>();
  const common: DiffLine[] = [];
  const onlyA: DiffOnly[] = [];
  for (const la of linesA) {
    const idx = waiting.get(key(la))?.shift();
    if (idx === undefined) {
      onlyA.push({ kind: la.kind, text: la.text });
      continue;
    }
    usedB.add(idx);
    const lb = linesB[idx];
    common.push({ kind: la.kind, textA: la.text, textB: lb.text, numsA: numbersOf(la.text), numsB: numbersOf(lb.text) });
  }
  const onlyB: DiffOnly[] = linesB.filter((_, i) => !usedB.has(i)).map((l) => ({ kind: l.kind, text: l.text }));

  const propsB = new Map<string, string[]>();
  for (const p of b.properties) propsB.set(p.label, [...(propsB.get(p.label) ?? []), p.value]);
  const props: DiffProp[] = [];
  for (const p of a.properties) {
    const bv = propsB.get(p.label)?.shift();
    if (bv === undefined) {
      onlyA.push({ kind: 'property', text: `${p.label}: ${p.value}` });
      continue;
    }
    props.push({ label: p.label, textA: p.value, textB: bv, numsA: numbersOf(p.value), numsB: numbersOf(bv) });
  }
  for (const [label, values] of propsB) {
    for (const v of values) onlyB.push({ kind: 'property', text: `${label}: ${v}` });
  }

  return { common, onlyA, onlyB, props };
}

// --- Estimated score for the equipped-vs-dropped verdict -------------------------
// The fork this feature mirrors (EE2 build panel) scores an item as a weighted sum of
// its stats and compares totals (better/worse/similar past a 10%-or-5-points band).
// Weights here are deliberately simple and read the item text in English or Portuguese.

function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

function lineScore(text: string): number {
  const nums = numbersOf(text);
  if (!nums.length) return 0;
  const sum = nums.reduce((a, n) => a + n, 0);
  const t = fold(text);
  if (/level of all|nivel de todas|nivel de todos/.test(t)) return nums[0] * 40;
  if (/(fire|cold|lightning|chaos) resistance|resistencia/.test(t) && /(fogo|gelo|raio|caos|fire|cold|lightning|chaos)/.test(t)) return sum * 2;
  if (/maximum life|vida maxima/.test(t)) return sum * 0.3;
  if (/maximum mana|mana maxima/.test(t)) return sum * 0.15;
  if (/adds .*damage|adiciona.*dano/.test(t)) return (sum / nums.length) * 2.5;
  if (/increased .*damage|dano aumentado/.test(t)) return sum * 1.2;
  if (/attack speed|cast speed|velocidade de ataque|velocidade de conjuracao/.test(t)) return sum * 1.5;
  if (/critical hit chance|chance de critico/.test(t)) return sum * 1.2;
  if (/critical damage|dano critico/.test(t)) return sum * 0.8;
  if (/movement speed|velocidade de movimento/.test(t)) return sum * 1.5;
  if (/(increased|aumentad).*(armour|evasion|energy shield|armadura|evasao|escudo de energia)|(armour|evasion|energy shield|armadura|evasao|escudo de energia).*aumentad/.test(t)) return sum * 0.8;
  if (/damage taken|dano sofrido/.test(t)) return sum * 1.5;
  if (/(strength|dexterity|intelligence|forca|destreza|inteligencia)/.test(t)) return sum * 0.6;
  return sum * 0.5;
}

export function itemScore(item: ParsedItem): number {
  let total = 0;
  for (const line of modLines(item)) total += lineScore(line.text);
  for (const p of item.properties) {
    const nums = numbersOf(p.value);
    if (!nums.length) continue;
    const label = fold(p.label);
    if (/armour|evasion|energy shield|armadura|evasao|escudo de energia/.test(label)) total += nums[0] * 0.25;
    else if (/damage|dano/.test(label)) total += (nums.reduce((a, n) => a + n, 0) / nums.length) * 1.5;
    else if (/attacks per second|ataques por segundo/.test(label)) total += nums[0] * 10;
  }
  return Math.round(total);
}

export type BaselineVerdict = 'better' | 'worse' | 'same';

export function verdictOf(candidateScore: number, baselineScore: number): BaselineVerdict {
  const band = Math.max(Math.abs(baselineScore) * 0.1, 5);
  if (candidateScore > baselineScore + band) return 'better';
  if (candidateScore < baselineScore - band) return 'worse';
  return 'same';
}

export const RESIST_ELEMENTS = ['fire', 'cold', 'lightning', 'chaos'] as const;
export type ResistElement = (typeof RESIST_ELEMENTS)[number];

const PT_ELEMENTS: Record<string, ResistElement> = { fogo: 'fire', gelo: 'cold', raio: 'lightning', caos: 'chaos' };

export function resistTotals(item: ParsedItem): Record<ResistElement, number> {
  const out: Record<ResistElement, number> = { fire: 0, cold: 0, lightning: 0, chaos: 0 };
  for (const line of modLines(item)) {
    const t = fold(line.text);
    for (const m of t.matchAll(/([+-]?\d+(?:\.\d+)?)%?\s*to (fire|cold|lightning|chaos) resistance/g)) {
      out[m[2] as ResistElement] += parseFloat(m[1]);
    }
    for (const m of t.matchAll(/([+-]?\d+(?:\.\d+)?)%?\s*(?:a\s*)?resistencia\s*(?:ao\s*|a\s*)?(fogo|gelo|raio|caos)/g)) {
      out[PT_ELEMENTS[m[2]]] += parseFloat(m[1]);
    }
    const all = /([+-]?\d+(?:\.\d+)?)%?\s*to all elemental resistances/.exec(t) ?? /([+-]?\d+(?:\.\d+)?)%?\s*(?:a\s*)?todas as resistencias/.exec(t);
    if (all) {
      const v = parseFloat(all[1]);
      out.fire += v;
      out.cold += v;
      out.lightning += v;
    }
  }
  return out;
}
