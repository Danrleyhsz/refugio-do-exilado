import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { bridge } from '../background/bridge';
import { I18n, TPipe } from '../i18n/i18n';
import { IconComponent } from '../ui/icon.component';
import type { LootfilterTier } from '../background/bridge';
import { LootfilterState } from './lootfilter.state';

// Referência rápida (portado do Chacal Wiki): bases de armadura separadas pela defesa
// (AR, EV, ES e misturas) em ordem de nível, para consultar enquanto edita o filtro.
interface BaseRow {
  en: string;
  pt: string;
  attr: string;
  level: number | null;
  def: string;
}

const DEF_ORDER = ['ar', 'ev', 'es', 'arev', 'ares', 'eves', 'areves', ''];
const DEF_LABEL: Record<string, string> = {
  ar: 'AR', ev: 'EV', es: 'ES', arev: 'AR/EV', ares: 'AR/ES', eves: 'EV/ES', areves: 'AR/EV/ES', '': '—',
};
const norm = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

@Component({
  selector: 'app-lootfilter-bases',
  imports: [FormsModule, TPipe, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './lootfilter-bases.component.html',
  styleUrl: './lootfilter-bases.component.scss',
})
export class LootfilterBasesComponent {
  protected i18n = inject(I18n);
  protected readonly state = inject(LootfilterState);
  protected readonly query = signal('');
  protected readonly defFilter = signal('');
  protected readonly bases = signal<BaseRow[]>([]);
  protected readonly copied = signal('');

  protected readonly isEn = computed(() => this.i18n.lang() === 'en');
  protected readonly defOptions = computed(() => [...new Set(this.bases().map((b) => b.def))].filter(Boolean));

  protected readonly groups = computed(() => {
    const q = norm(this.query());
    const def = this.defFilter();
    const grouped = new Map<string, BaseRow[]>();
    for (const b of this.bases()) {
      if (def && b.def !== def) continue;
      if (q && !norm(b.en).includes(q) && !norm(b.pt).includes(q)) continue;
      const list = grouped.get(b.def) ?? [];
      list.push(b);
      grouped.set(b.def, list);
    }
    return DEF_ORDER.filter((d) => grouped.has(d)).map((d) => ({
      def: d,
      label: DEF_LABEL[d] ?? d,
      items: grouped.get(d)!.sort((a, b) => (a.level ?? 999) - (b.level ?? 999) || a.en.localeCompare(b.en)),
    }));
  });

  protected readonly total = computed(() => this.groups().reduce((n, g) => n + g.items.length, 0));

  protected baseName(b: BaseRow): string {
    return this.isEn() ? b.en : b.pt || b.en;
  }

  // Tier atual desta base no filtro carregado (primeiro que a lista, na ordem do arquivo).
  protected holderOf(base: string): LootfilterTier | null {
    for (const g of this.state.groups()) {
      for (const t of g.tiers) {
        if (t.bases.includes(base)) return t;
      }
    }
    return null;
  }

  protected holderLabel(base: string): string {
    const t = this.holderOf(base);
    return t ? this.state.tierLabel(t.type, t.tier) : '';
  }

  protected moveBaseTo(b: BaseRow, targetId: string | number | null): void {
    const holder = this.holderOf(b.en);
    if (holder && targetId) void this.state.moveBase(holder, b.en, targetId);
  }

  protected removeBase(b: BaseRow): void {
    const holder = this.holderOf(b.en);
    if (holder) void this.state.removeBase(holder, b.en);
  }

  protected copyBase(b: BaseRow): void {
    void bridge.clipboard.write(b.en);
    this.copied.set(b.en);
    setTimeout(() => {
      if (this.copied() === b.en) this.copied.set('');
    }, 1600);
  }

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      const [bases, levels] = await Promise.all([
        fetch('data/wiki-bases.json').then((r) => r.json()) as Promise<[string, string, string][]>,
        fetch('data/wiki-baselevels.json').then((r) => r.json()) as Promise<{ bases: Record<string, [number, string?]> }>,
      ]);
      this.bases.set(
        (bases || []).map(([en, pt, attr]) => {
          const lv = levels.bases?.[en];
          return { en, pt, attr, level: lv?.[0] ?? null, def: lv?.[1] ?? '' };
        }),
      );
    } catch {
      /* painel de referência: sem dados, fica vazio */
    }
  }
}
