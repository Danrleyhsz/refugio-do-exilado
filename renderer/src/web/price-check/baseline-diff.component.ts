import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { diffItems, itemScore, resistTotals, verdictOf, RESIST_ELEMENTS, type DiffLine } from '../../parser/item-diff';
import { TPipe } from '../i18n/i18n';
import { PriceCheckState } from './price-check.state';

function deltasOf(line: DiffLine): number[] {
  const out: number[] = [];
  const n = Math.min(line.numsA.length, line.numsB.length);
  for (let i = 0; i < n; i++) {
    const dl = Math.round((line.numsB[i] - line.numsA[i]) * 100) / 100;
    if (dl !== 0) out.push(dl);
  }
  return out;
}

function fmt(n: number): string {
  return `${n > 0 ? '+' : ''}${n}`;
}

// "Vs equipped" block inside the price check: when the player registered the equipped
// item of this class (baseline hotkey), show what changes against it, mod by mod, plus
// an estimated-score verdict (better/worse/similar) in the style of the EE2 fork.
@Component({
  selector: 'app-baseline-diff',
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (gemView(); as g) {
      <div class="fit" [class.good]="g.state === 'ready'" [class.bad]="g.state === 'upar'">
        @switch (g.state) {
          @case ('ready') {
            <span>{{ 'price.gemfit.ready' | t: { name: g.name, level: g.desiredLevel ?? g.currentLevel ?? '?' } }}</span>
          }
          @case ('upar') {
            @if (g.currentLevel == null) {
              <span>{{ 'price.gemfit.uparNoLevel' | t: { name: g.name, level: g.desiredLevel ?? '?' } }}</span>
            } @else {
              <span>{{ 'price.gemfit.upar' | t: { name: g.name, level: g.desiredLevel ?? '?', current: g.currentLevel } }}</span>
            }
          }
          @default {
            <span>{{ 'price.gemfit.not' | t: { name: g.name } }}</span>
          }
        }
        @if (g.title) {
          <span class="muted">· {{ g.title }}</span>
        }
      </div>
    }

    @if (fitView(); as f) {
      <div class="fit" [class.good]="f.verdict === 'exact' || f.verdict === 'base' || f.verdict === 'fits'" [class.bad]="f.verdict === 'no'">
        @switch (f.verdict) {
          @case ('exact') {
            <span>{{ 'price.buildfit.exact' | t: { name: f.plannedName || f.plannedBase } }}</span>
          }
          @case ('base') {
            <span>{{ 'price.buildfit.base' | t: { base: f.plannedBase } }}</span>
          }
          @case ('fits') {
            <span>{{ 'price.buildfit.fits' | t: { pct: f.pct ?? 0 } }}</span>
          }
          @case ('slot') {
            <span>{{ 'price.buildfit.slot' | t }}</span>
          }
          @default {
            <span>{{ 'price.buildfit.no' | t: { name: f.plannedName || f.plannedBase } }}</span>
          }
        }
        @if (f.title) {
          <span class="muted">· {{ f.title }}</span>
        }
      </div>
    }

    @if (view(); as v) {
      <section class="baseline">
        <div class="head">
          <span class="vs">{{ 'price.baseline.vs' | t: { name: v.baseName } }}</span>
          @switch (v.verdict) {
            @case ('better') {
              <b class="verdict good">{{ 'price.baseline.better' | t }}</b>
            }
            @case ('worse') {
              <b class="verdict bad">{{ 'price.baseline.worse' | t }}</b>
            }
            @default {
              <b class="verdict same">{{ 'price.baseline.same' | t }}</b>
            }
          }
          <span class="score">{{ v.scoreA }} → {{ v.scoreB }}</span>
        </div>

        @if (v.resists.length) {
          <div class="resists">
            <span class="muted">{{ 'price.baseline.resists' | t }}:</span>
            @for (r of v.resists; track r.el) {
              <span>{{ 'price.baseline.el.' + r.el | t }} <b [class.good]="r.delta > 0" [class.bad]="r.delta < 0">{{ fmt(r.delta) }}</b></span>
            }
          </div>
        }

        @for (p of v.props; track p.label) {
          <div class="row">
            <span class="lbl">{{ p.label }}</span>
            <span class="old">{{ p.textA }}</span>
            <span class="arrow">→</span>
            <span>{{ p.textB }}</span>
            @for (dl of p.deltas; track $index) {
              <b class="chip" [class.good]="dl > 0" [class.bad]="dl < 0">{{ fmt(dl) }}</b>
            }
          </div>
        }

        @for (line of v.changed; track $index) {
          <div class="row">
            <span>{{ line.textB }}</span>
            @for (dl of line.deltas; track $index) {
              <b class="chip" [class.good]="dl > 0" [class.bad]="dl < 0">{{ fmt(dl) }}</b>
            }
            <span class="old">{{ line.textA }}</span>
          </div>
        }

        @for (line of v.diff.onlyB; track $index) {
          <div class="row only-new"><span class="sign">+</span><span>{{ line.text }}</span></div>
        }
        @for (line of v.diff.onlyA; track $index) {
          <div class="row only-old"><span class="sign">−</span><span>{{ line.text }}</span></div>
        }
      </section>
    }
  `,
  styles: `
    .fit {
      margin-top: 10px;
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      align-items: baseline;
      font-size: var(--fs-sm);
      &.good {
        color: #9fd8a8;
      }
      &.bad {
        color: #e8785c;
      }
      .muted {
        color: var(--muted);
      }
    }
    .baseline {
      border-top: 1px solid var(--line);
      margin-top: 10px;
      padding-top: 10px;
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: var(--fs-sm);
    }
    .head {
      display: flex;
      align-items: baseline;
      gap: 8px;
      flex-wrap: wrap;
      .vs {
        color: var(--muted);
      }
      .score {
        color: var(--muted);
        font-variant-numeric: tabular-nums;
        margin-left: auto;
      }
    }
    .verdict {
      &.good {
        color: #9fd8a8;
      }
      &.bad {
        color: #e8785c;
      }
      &.same {
        color: #e8c96a;
      }
    }
    .resists {
      display: flex;
      gap: 10px;
      flex-wrap: wrap;
      .muted {
        color: var(--muted);
      }
    }
    .row {
      display: flex;
      align-items: baseline;
      gap: 7px;
      flex-wrap: wrap;
      .lbl {
        color: var(--muted);
        min-width: 9ch;
      }
      .old {
        color: var(--muted);
        text-decoration: line-through;
        text-decoration-color: rgba(232, 120, 92, 0.55);
      }
      .arrow {
        color: var(--muted);
      }
      .sign {
        font-weight: 700;
        width: 1.2ch;
      }
      &.only-new {
        color: #9fd8a8;
      }
      &.only-old {
        color: #e8785c;
      }
    }
    .chip {
      font-size: var(--fs-xs);
      font-variant-numeric: tabular-nums;
      &.good {
        color: #9fd8a8;
      }
      &.bad {
        color: #e8785c;
      }
    }
    .good {
      color: #9fd8a8;
    }
    .bad {
      color: #e8785c;
    }
  `,
})
export class BaselineDiffComponent {
  private state = inject(PriceCheckState);

  protected readonly fmt = fmt;

  protected readonly gemView = computed(() => {
    const g = this.state.gemFit();
    if (!g) return null;
    return { ...g, title: this.state.fitStageTitle() };
  });

  protected readonly fitView = computed(() => {
    const f = this.state.fit();
    if (!f) return null;
    return { ...f, title: this.state.fitStageTitle(), pct: f.overlap == null ? null : Math.round(f.overlap * 100) };
  });

  protected readonly view = computed(() => {
    const cur = this.state.item();
    const base = this.state.baselineItem();
    if (!cur || !base) return null;
    const diff = diffItems(base, cur);
    const scoreA = itemScore(base);
    const scoreB = itemScore(cur);
    const resistsA = resistTotals(base);
    const resistsB = resistTotals(cur);
    return {
      baseName: base.name || base.base,
      diff,
      verdict: verdictOf(scoreB, scoreA),
      scoreA,
      scoreB,
      changed: diff.common.map((l) => ({ ...l, deltas: deltasOf(l) })).filter((l) => l.deltas.length > 0),
      props: diff.props
        .map((p) => ({ ...p, deltas: deltasOf({ kind: 'property', textA: p.textA, textB: p.textB, numsA: p.numsA, numsB: p.numsB }) }))
        .filter((p) => p.deltas.length > 0),
      resists: RESIST_ELEMENTS.map((el) => ({ el, delta: Math.round((resistsB[el] - resistsA[el]) * 100) / 100 })).filter((r) => r.delta !== 0),
    };
  });
}
