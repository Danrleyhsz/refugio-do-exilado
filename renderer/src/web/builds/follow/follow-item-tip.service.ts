import { Injectable, inject, signal } from '@angular/core';
import type { FollowItem } from '../../../../../ipc/models';
import { DataService } from '../../background/data.service';
import { I18n } from '../../i18n/i18n';
import type { TipItem, TipKind, TipLine } from '../../price-check/trade/price-tip';
import { FollowArtService } from './follow-art.service';
import { basePathLabel, resolveBaseName } from './base-path';

const RARITIES = ['normal', 'magic', 'rare', 'unique'] as const;
type Rarity = (typeof RARITIES)[number];

export function followRarity(it: FollowItem): Rarity {
  const r = String(it.rarity).toLowerCase();
  return (RARITIES as readonly string[]).includes(r) ? (r as Rarity) : 'normal';
}

// A followed build item as the price check eye box draws it (Minha build tab and Alt+B card).
@Injectable({ providedIn: 'root' })
export class FollowItemTips {
  private readonly data = inject(DataService);
  private readonly i18n = inject(I18n);
  private readonly art = inject(FollowArtService);

  private readonly codes = signal<Record<string, string> | null>(null);
  private codesLoading = false;

  // Real display base: stored base, else resolved from the metadata path (builds
  // imported before the importer resolved codes still carry the path).
  baseName(it: FollowItem): string {
    if (it.base) return it.base;
    if (!it.basePath) return '';
    const codes = this.codes();
    if (codes === null) {
      if (!this.codesLoading) {
        this.codesLoading = true;
        void fetch('data/base-codes.json')
          .then((r) => r.json())
          .then((d) => this.codes.set(d as Record<string, string>))
          .catch(() => this.codes.set({}));
      }
      return '';
    }
    return resolveBaseName(it.basePath, codes);
  }

  // Uniques by their name, others by their own name, else the base, else the category
  // derived from the source base path, else "Rare item" and the like; game language.
  name(it: FollowItem): string {
    if (it.rarity === 'unique' && it.name) return this.data.gameName(it.name, 'uniques');
    const base = this.baseName(it);
    return it.name || (base ? this.data.gameName(base, 'bases') : '') || basePathLabel(it.basePath, it.slot) || this.i18n.t(`follow.items.unnamed.${followRarity(it)}`);
  }

  tip(it: FollowItem): TipItem {
    this.art.load();
    const resolvedBase = this.baseName(it);
    const base = resolvedBase && it.name && resolvedBase !== it.name ? this.data.gameName(resolvedBase, 'bases') : '';
    const lines = (kind: TipKind, mods: string[]): TipLine[] => mods.map((text) => ({ kind, text }));
    const cut = Math.max(0, it.implicitCount);
    const sections = [lines('implicit', it.mods.slice(0, cut)), lines('explicit', it.mods.slice(cut))].filter((s) => s.length);
    return {
      icon: this.art.itemIcon(it.name, resolvedBase),
      title: base ? [this.name(it), base] : [this.name(it)],
      rarity: followRarity(it),
      sections: sections.length ? sections : [[{ kind: 'req', text: this.i18n.t('follow.items.noMods') }]],
    };
  }
}
