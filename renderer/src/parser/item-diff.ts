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

function templateOf(text: string): string {
  return text.toLowerCase().replace(NUM_RE, '#');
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
