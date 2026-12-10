import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { parseItem, type ParsedItem } from '../../parser/item-parser';
import { diffItems, type ItemDiff } from '../../parser/item-diff';
import { TPipe } from '../i18n/i18n';
import { IconComponent } from '../ui/icon.component';

function parseOrNull(raw: string): ParsedItem | null {
  try {
    return parseItem(raw);
  } catch {
    return null;
  }
}

function fmtNum(n: number): string {
  const r = Math.round(n * 100) / 100;
  return `${r > 0 ? '+' : ''}${r}`;
}

// Equipped × dropped, side by side: paste (or clipboard-button) both item texts and the
// mod-by-mod differences show up. No PoB math here — the DPS verdict stays with the
// Upgrader compare; this answers "what changes if I equip this instead".
@Component({
  selector: 'app-item-compare',
  imports: [TPipe, FormsModule, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2>{{ 'itemcmp.title' | t }}</h2>
    <p class="muted">{{ 'itemcmp.hint' | t }}</p>

    <div class="slots">
      <section class="card">
        <div class="l-head">
          <h3>{{ 'itemcmp.equipped' | t }}</h3>
          <button class="btn small" (click)="paste('a')"><app-icon name="paste" [size]="15" /> {{ 'itemcmp.paste' | t }}</button>
        </div>
        <textarea rows="9" spellcheck="false" [placeholder]="'itemcmp.placeholder' | t"
          [ngModel]="rawA()" (ngModelChange)="rawA.set($event)"></textarea>
        @if (itemA()) {
          <p class="who">{{ itemA()!.name }}<span>{{ itemA()!.base }} · {{ itemA()!.rarity }}@if (itemA()!.itemLevel) { · ilvl {{ itemA()!.itemLevel }} }</span></p>
        } @else if (errA()) {
          <p class="err">{{ 'itemcmp.parseErr' | t }}</p>
        }
      </section>

      <section class="card">
        <div class="l-head">
          <h3>{{ 'itemcmp.newItem' | t }}</h3>
          <button class="btn small" (click)="paste('b')"><app-icon name="paste" [size]="15" /> {{ 'itemcmp.paste' | t }}</button>
        </div>
        <textarea rows="9" spellcheck="false" [placeholder]="'itemcmp.placeholder' | t"
          [ngModel]="rawB()" (ngModelChange)="rawB.set($event)"></textarea>
        @if (itemB()) {
          <p class="who">{{ itemB()!.name }}<span>{{ itemB()!.base }} · {{ itemB()!.rarity }}@if (itemB()!.itemLevel) { · ilvl {{ itemB()!.itemLevel }} }</span></p>
        } @else if (errB()) {
          <p class="err">{{ 'itemcmp.parseErr' | t }}</p>
        }
      </section>
    </div>

    <div class="actions">
      <button class="btn small" [disabled]="!rawA() && !rawB()" (click)="swap()"><app-icon name="swap" [size]="15" /> {{ 'itemcmp.swap' | t }}</button>
      <button class="btn small" [disabled]="!rawA() && !rawB()" (click)="clear()">{{ 'itemcmp.clear' | t }}</button>
    </div>

    @if (diff(); as d) {
      <p class="summary">
        {{ 'itemcmp.summary' | t: { changed: changedCount(), same: d.common.length - changedCount(), added: d.onlyB.length, removed: d.onlyA.length } }}
      </p>

      @if (d.props.length) {
        <section class="card">
          <h3>{{ 'itemcmp.props' | t }}</h3>
          @for (p of d.props; track p.label) {
            <div class="row">
              <span class="lbl">{{ p.label }}</span>
              <span class="old">{{ p.textA }}</span>
              <span class="arrow">→</span>
              <span class="new">{{ p.textB }}</span>
              @for (dl of deltas(p.numsA, p.numsB); track $index) {
                <b class="chip" [class.good]="dl > 0" [class.bad]="dl < 0">{{ fmt(dl) }}</b>
              }
            </div>
          }
        </section>
      }

      <section class="card">
        <h3>{{ 'itemcmp.mods' | t }}</h3>
        @for (line of d.common; track $index) {
          <div class="row">
            <span class="new">{{ line.textB }}</span>
            @for (dl of deltas(line.numsA, line.numsB); track $index) {
              <b class="chip" [class.good]="dl > 0" [class.bad]="dl < 0">{{ fmt(dl) }}</b>
            }
            @if (line.textA !== line.textB) {
              <span class="old">{{ line.textA }}</span>
            }
          </div>
        }
        @for (line of d.onlyB; track $index) {
          <div class="row only-new"><span class="sign">+</span><span>{{ line.text }}</span></div>
        }
        @for (line of d.onlyA; track $index) {
          <div class="row only-old"><span class="sign">−</span><span>{{ line.text }}</span></div>
        }
      </section>
    } @else if (rawA() || rawB()) {
      <p class="muted">{{ 'itemcmp.needBoth' | t }}</p>
    }
  `,
  styles: `
    :host {
      display: block;
    }
    h2 {
      font-family: var(--font-title);
      color: var(--title);
      font-size: var(--fs-xl);
      margin: 0 0 6px;
    }
    h3 {
      font-family: var(--font-title);
      color: var(--title);
      font-size: var(--fs-md);
      margin: 0;
    }
    .muted {
      color: var(--muted);
      margin: 0 0 12px;
      max-width: 62ch;
    }
    .slots {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(290px, 1fr));
      gap: 12px;
    }
    .card {
      padding: 12px 16px;
      border: 1px solid var(--line);
      border-radius: 14px;
      background: var(--bg-2);
      display: flex;
      flex-direction: column;
      gap: 10px;
      margin-bottom: 12px;
    }
    .l-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
    }
    textarea {
      width: 100%;
      box-sizing: border-box;
      padding: 8px 10px;
      border: 1px solid var(--line);
      border-radius: 8px;
      background: var(--bg-2);
      color: var(--text);
      font: inherit;
      font-size: var(--fs-sm);
      resize: vertical;
      &:focus {
        outline: none;
        border-color: var(--copper-dim);
      }
    }
    .who {
      margin: 0;
      color: var(--text);
      display: flex;
      flex-direction: column;
      span {
        color: var(--muted);
        font-size: var(--fs-sm);
      }
    }
    .err {
      margin: 0;
      color: #e8785c;
      font-size: var(--fs-sm);
    }
    .actions {
      display: flex;
      gap: 8px;
      margin-bottom: 12px;
    }
    .summary {
      color: var(--muted);
      margin: 0 0 12px;
    }
    .row {
      display: flex;
      align-items: baseline;
      gap: 8px;
      flex-wrap: wrap;
      padding: 3px 0;
      .lbl {
        color: var(--muted);
        min-width: 9ch;
      }
      .old {
        color: var(--muted);
        text-decoration: line-through;
        text-decoration-color: rgba(232, 120, 92, 0.55);
      }
      .new {
        color: var(--text);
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
  `,
})
export class ItemCompareComponent {
  protected readonly rawA = signal('');
  protected readonly rawB = signal('');

  protected readonly itemA = computed(() => parseOrNull(this.rawA()));
  protected readonly itemB = computed(() => parseOrNull(this.rawB()));
  protected readonly errA = computed(() => this.rawA().trim() !== '' && this.itemA() === null);
  protected readonly errB = computed(() => this.rawB().trim() !== '' && this.itemB() === null);

  protected readonly diff = computed<ItemDiff | null>(() => {
    const a = this.itemA();
    const b = this.itemB();
    return a && b ? diffItems(a, b) : null;
  });

  protected readonly changedCount = computed(() => {
    const d = this.diff();
    if (!d) return 0;
    return d.common.filter((l) => this.deltas(l.numsA, l.numsB).length > 0).length;
  });

  protected readonly fmt = fmtNum;

  protected deltas(numsA: number[], numsB: number[]): number[] {
    const out: number[] = [];
    const n = Math.min(numsA.length, numsB.length);
    for (let i = 0; i < n; i++) {
      const dl = Math.round((numsB[i] - numsA[i]) * 100) / 100;
      if (dl !== 0) out.push(dl);
    }
    return out;
  }

  protected async paste(which: 'a' | 'b'): Promise<void> {
    let text = '';
    try {
      text = await navigator.clipboard.readText();
    } catch {
      return;
    }
    if (which === 'a') this.rawA.set(text);
    else this.rawB.set(text);
  }

  protected swap(): void {
    const a = this.rawA();
    this.rawA.set(this.rawB());
    this.rawB.set(a);
  }

  protected clear(): void {
    this.rawA.set('');
    this.rawB.set('');
  }
}
