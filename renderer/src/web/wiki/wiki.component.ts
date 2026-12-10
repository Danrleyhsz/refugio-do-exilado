import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { bridge, type WikiItemMatch } from '../background/bridge';
import { I18n, TPipe } from '../i18n/i18n';
import { WikiItemPendingService } from './wiki-item-pending.service';

// Dados vindos do Chacal Wiki (busca do PoE2DB salva no app + leitura de páginas com cache no processo principal).
type WikiEntry = [value: string, en: string, pt: string, type: string];

interface ModTier {
  ti?: number;
  names: string[];
  level: number;
  weight: number;
  en: string[];
  pt: string[] | null;
  ptNames: string[];
  removes: boolean;
}
interface ModGroup {
  gen: number;
  tags: string[];
  tiers: ModTier[];
}
interface ModSection {
  key: string;
  title: string;
  groups: ModGroup[];
}
interface ModsFile {
  id: string;
  sections: ModSection[];
}
interface ModCategory {
  id: string;
  group: string;
  en: string;
  pt: string;
}
interface WikiBase {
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
// O nome da pagina ja vem codificado pelo site; recodificar quebra os parenteses (Waystones).
const pageUrl = (value: string, lang: string) =>
  `https://poe2db.tw/${lang}/${value.replace(/[?#/\s\\]/g, encodeURIComponent)}`;
// Busca sem acento nem maiusculas.
const norm = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
// No texto do poe2db, links internos viram [[pagina|texto]]: aqui mostramos o texto.
const plainWiki = (s: string) => String(s).replace(/\[\[[^|\]]+\|([^\]]*)\]\]/g, '$1');

@Component({
  selector: 'app-wiki',
  imports: [FormsModule, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './wiki.component.html',
  styleUrl: './wiki.component.scss',
})
export class WikiComponent {
  protected i18n = inject(I18n);

  protected readonly tab = signal<'wiki' | 'mods' | 'bases' | 'market'>('wiki');
  protected readonly loading = signal(true);
  protected readonly error = signal('');

  // --- Busca na wiki ---
  protected readonly query = signal('');
  protected readonly typeFilter = signal('');
  protected readonly refreshingIndex = signal(false);
  protected readonly indexUpdatedAt = signal(0);

  protected async refreshData(): Promise<void> {
    if (this.refreshingIndex()) return;
    this.refreshingIndex.set(true);
    try {
      const r = await bridge.wiki.refreshIndex();
      const index = await this.loadIndex();
      this.entries.set(index.entries ?? []);
      this.allTypes.set([...new Set(index.entries.map((e) => e[3]))].filter(Boolean).sort());
      this.indexUpdatedAt.set(r.updatedAt || index.updatedAt || 0);
      this.closePage();
    } catch (err) {
      this.error.set(String((err as Error)?.message || err));
    } finally {
      this.refreshingIndex.set(false);
    }
  }

  protected indexDateLabel(): string {
    const at = this.indexUpdatedAt();
    return at ? new Date(at).toLocaleDateString(this.i18n.locale()) : '';
  }
  protected readonly allTypes = signal<string[]>([]);
  private readonly entries = signal<WikiEntry[]>([]);

  protected readonly lang = computed(() => (this.i18n.lang() === 'en' ? 'us' : 'pt'));
  protected readonly isEn = computed(() => this.i18n.lang() === 'en');

  protected readonly results = computed<WikiEntry[]>(() => {
    const q = norm(this.query());
    const t = this.typeFilter();
    const list = this.entries();
    if (!list.length) return [];
    if (!q && !t) return [];
    const filtered = list.filter((e) => {
      if (t && e[3] !== t) return false;
      if (!q) return true;
      return norm(e[1]).includes(q) || norm(e[2]).includes(q) || norm(e[3]).includes(q);
    });
    if (!q) return filtered.slice(0, 80);
    return filtered
      .map((e, i) => {
        const en = norm(e[1]);
        const pt = norm(e[2]);
        const rank = en.startsWith(q) || pt.startsWith(q) ? 0 : en.includes(' ' + q) || pt.includes(' ' + q) ? 1 : 2;
        return { e, i, rank };
      })
      .sort((a, b) => a.rank - b.rank || a.i - b.i)
      .slice(0, 80)
      .map((x) => x.e);
  });

  protected entryName(e: WikiEntry): string {
    return this.isEn() ? e[1] : e[2] || e[1];
  }

  protected openUrl(url: string): void {
    void bridge.files.openExternal(url);
  }

  // --- Página aberta dentro do app (lida do poe2db com cache no processo principal) ---
  protected readonly pageEntry = signal<WikiEntry | null>(null);
  protected readonly pageData = signal<any>(null);
  protected readonly pageLoading = signal(false);
  protected readonly pageError = signal('');
  private readonly iconCache = new Map<string, string>();
  protected readonly iconTick = signal(0);

  protected iconFor(url: string | null | undefined): string {
    if (!url) return '';
    const cached = this.iconCache.get(url);
    if (cached) return cached;
    void bridge.wiki
      .icon(url)
      .then((r) => {
        this.iconCache.set(url, `data:${r.type};base64,${r.data}`);
        this.iconTick.update((n) => n + 1);
      })
      .catch(() => this.iconCache.set(url, ''));
    return '';
  }

  protected plain(s: string): string {
    return plainWiki(s);
  }

  protected readonly byValue = computed(() => new Map(this.entries().map((e) => [e[0], e])));
  private readonly pageStack = signal<string[]>([]);

  // [[pagina|texto]] vira trecho clicável; o resto é texto puro.
  protected lineParts(line: string): { text: string; value?: string }[] {
    const parts: { text: string; value?: string }[] = [];
    const re = /\[\[([^|\]]+)\|([^\]]*)\]\]/g;
    let last = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(line))) {
      if (m.index > last) parts.push({ text: line.slice(last, m.index) });
      parts.push({ text: m[2], value: this.byValue().has(m[1]) ? m[1] : undefined });
      last = m.index + m[0].length;
    }
    if (last < line.length) parts.push({ text: line.slice(last) });
    return parts.length ? parts : [{ text: line }];
  }

  protected openByValue(value: string): void {
    const entry = this.byValue().get(value);
    if (!entry) return;
    const current = this.pageEntry();
    if (current && current[0] !== value) this.pageStack.update((s) => [...s, current[0]]);
    void this.openEntry(entry);
  }

  protected goBackPage(): void {
    const prev = this.pageStack().at(-1);
    if (prev) {
      this.pageStack.update((s) => s.slice(0, -1));
      const entry = this.byValue().get(prev);
      if (entry) {
        void this.openEntry(entry);
        return;
      }
    }
    this.closePage();
  }

  // --- Nível do monstro (status e habilidades por nível, do poe2db) ---
  protected readonly levelOptions = Array.from({ length: 90 }, (_, i) => i + 1);
  protected readonly monsterLevels = signal<Record<number, number>>({});
  protected readonly monsterLevelData = signal<Record<number, any>>({});
  protected readonly monsterLevelBusy = signal<Record<number, boolean>>({});

  protected monsterLevel(i: number): number {
    return this.monsterLevels()[i] ?? 70;
  }

  protected async setMonsterLevel(i: number, m: any, level: number): Promise<void> {
    this.monsterLevels.update((r) => ({ ...r, [i]: level }));
    const entry = this.pageEntry();
    if (!entry || !m?.id) return;
    this.monsterLevelBusy.update((r) => ({ ...r, [i]: true }));
    try {
      const data = await bridge.wiki.level(entry[0], Number(m.id), level);
      this.monsterLevelData.update((r) => ({ ...r, [i]: data }));
    } catch {
      this.monsterLevelData.update((r) => ({ ...r, [i]: null }));
    } finally {
      this.monsterLevelBusy.update((r) => ({ ...r, [i]: false }));
    }
  }

  protected async openEntry(e: WikiEntry, force = false): Promise<void> {
    this.cardGroupFilter.set('');
    this.pageEntry.set(e);
    this.pageLoading.set(true);
    this.pageError.set('');
    this.pageData.set(null);
    this.monsterLevels.set({});
    this.monsterLevelData.set({});
    this.monsterLevelBusy.set({});
    try {
      this.pageData.set(await bridge.wiki.page(e[0], force));
    } catch (err) {
      this.pageError.set(String((err as Error)?.message || err));
    } finally {
      this.pageLoading.set(false);
    }
  }

  protected closePage(): void {
    this.pageEntry.set(null);
    this.pageData.set(null);
    this.pageError.set('');
    this.pageStack.set([]);
  }

  protected readonly pageLines = computed<string[]>(() => {
    const p = this.pageData();
    const e = this.pageEntry();
    if (!p || !e) return [];
    const usePt = !this.isEn() && p.pt?.length;
    const lines: string[] = usePt ? p.pt : p.us || [];
    return lines.filter((l, i) => !(i === 0 && (l === e[1] || l === e[2])));
  });

  protected readonly pageCards = computed<any[]>(() => {
    const p = this.pageData();
    return (p?.cards || []).slice(0, 200);
  });

  protected readonly cardGroupFilter = signal('');

  protected readonly cardGroups = computed<{ group: string; n: number }[]>(() => {
    const counts = new Map<string, number>();
    for (const c of this.pageCards()) counts.set(c.group || '', (counts.get(c.group || '') || 0) + 1);
    return [...counts.entries()].map(([group, n]) => ({ group, n }));
  });

  protected readonly visibleCards = computed<any[]>(() => {
    const f = this.cardGroupFilter();
    const cards = this.pageCards();
    return f ? cards.filter((c) => (c.group || '') === f) : cards;
  });

  // Nomes parecidos (só palavras-chave, como no Chacal Wiki): mesmo começo de nome, mais curtos primeiro.
  protected readonly similarEntries = computed<WikiEntry[]>(() => {
    const e = this.pageEntry();
    if (!e || e[3] !== 'Keywords') return [];
    const word = norm(e[1]).split(' ')[0].slice(0, 5);
    if (word.length <= 4) return [];
    return this.entries()
      .filter((x) => x[0] !== e[0] && x[3] === 'Keywords' && norm(x[1]).includes(word))
      .sort((a, b) => norm(a[1]).length - norm(b[1]).length)
      .slice(0, 10);
  });

  protected readonly pageTables = computed<any[]>(() => {
    const p = this.pageData();
    return (p?.extra?.tables || []).slice(0, 20);
  });

  protected readonly pageBoxes = computed<any[]>(() => {
    const p = this.pageData();
    return (p?.extra?.boxes || []).slice(0, 60);
  });

  protected readonly pageMonsters = computed<any[]>(() => {
    const p = this.pageData();
    return p?.extra?.monsters || [];
  });

  protected cardName(c: any): string {
    const d = !this.isEn() && c.pt ? c.pt : c;
    return d.name || c.name || '';
  }

  protected cardLines(c: any): string[] {
    const d = !this.isEn() && c.pt ? c.pt : c;
    return d.lines || [];
  }

  protected tableCols(t: any): string[] {
    return !this.isEn() && t.pt ? t.pt.cols : t.cols || [];
  }

  protected tableRows(t: any): string[][] {
    const rows = !this.isEn() && t.pt ? t.pt.rows : t.rows || [];
    return rows.slice(0, 200);
  }

  protected tableCell(c: string): string {
    return plainWiki(c).replace(/\n/g, ' · ');
  }

  // --- Mods dos itens ---
  protected readonly categories = signal<ModCategory[]>([]);
  protected readonly modId = signal('');
  protected readonly modQuery = signal('');
  protected readonly mods = signal<ModsFile | null>(null);
  protected readonly modsLoading = signal(false);
  private readonly modsCache = new Map<string, ModsFile>();

  // Item colado (Ctrl+Alt+C no jogo): mods já presentes marcados na lista.
  protected readonly itemText = signal('');
  protected readonly itemMatch = signal<WikiItemMatch | null>(null);
  protected readonly itemLoading = signal(false);
  protected readonly itemError = signal('');

  protected readonly onItemKeys = computed<ReadonlySet<string>>(() => {
    const keys = new Set<string>();
    for (const f of this.itemMatch()?.found || []) {
      if (f.at) keys.add(`${f.at.section}|${f.at.group}|${f.at.tier}`);
    }
    return keys;
  });

  protected readonly itemNotFound = computed(() =>
    (this.itemMatch()?.found || []).filter((f) => !f.at),
  );

  // Nível do item: nas listas normal/profana o tier vale pelo nível (como no Chacal Wiki).
  protected readonly modsLevel = signal(82);
  protected readonly expandedGroups = signal<ReadonlySet<string>>(new Set());
  private static readonly NO_LEVEL = new Set(['socketable', 'bonded']);
  private static readonly BY_LEVEL = new Set(['normal', 'desecrated']);

  protected bestTierIdx(sectionKey: string, group: ModGroup): number {
    if (WikiComponent.NO_LEVEL.has(sectionKey)) return 0;
    if (!WikiComponent.BY_LEVEL.has(sectionKey)) return 0;
    let best = -1;
    group.tiers.forEach((t, i) => {
      if (t.level <= this.modsLevel()) best = i;
    });
    return best < 0 ? group.tiers.length - 1 : best;
  }

  protected groupTitle(sectionKey: string, group: ModGroup): string {
    const t = group.tiers[this.bestTierIdx(sectionKey, group)];
    return t ? this.tierLine(t) : '';
  }

  protected tierDim(sectionKey: string, tier: ModTier): boolean {
    return WikiComponent.BY_LEVEL.has(sectionKey) && tier.level > this.modsLevel();
  }

  protected isGroupOpen(sectionKey: string, gi: number): boolean {
    return !!this.modQuery().trim() || this.expandedGroups().has(`${sectionKey}|${gi}`);
  }

  protected toggleGroup(sectionKey: string, gi: number): void {
    const key = `${sectionKey}|${gi}`;
    this.expandedGroups.update((s) => {
      const next = new Set(s);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  protected groupOnItem(sectionKey: string, group: ModGroup & { gi: number }): boolean {
    return group.tiers.some((t) => this.onItemKeys().has(this.tierKey(sectionKey, group.gi, t.ti ?? -1)));
  }

  protected expandGroupsWithItem(): void {
    const keys = new Set(this.expandedGroups());
    for (const f of this.itemMatch()?.found || []) {
      if (f.at) keys.add(`${f.at.section}|${f.at.group}`);
    }
    this.expandedGroups.set(keys);
  }

  protected async analyzeItem(): Promise<void> {
    const text = this.itemText().trim();
    if (!text) return;
    this.itemLoading.set(true);
    this.itemError.set('');
    try {
      const result = await bridge.wiki.matchItem(text);
      this.itemMatch.set(result);
      if (!result) {
        this.itemError.set(this.i18n.t('wiki.mods.notItem'));
        return;
      }
      if (result.category && result.category !== this.modId()) await this.pickMod(result.category);
      if (result.item.level > 0) this.modsLevel.set(result.item.level);
      this.expandGroupsWithItem();
    } catch (err) {
      this.itemError.set(String((err as Error)?.message || err));
    } finally {
      this.itemLoading.set(false);
    }
  }

  protected async readClipboardItem(): Promise<void> {
    try {
      const text = await navigator.clipboard.readText();
      if (!text?.trim()) {
        this.itemError.set(this.i18n.t('wiki.mods.clipEmpty'));
        return;
      }
      this.itemText.set(text);
      await this.analyzeItem();
    } catch {
      this.itemError.set(this.i18n.t('wiki.mods.clipDenied'));
    }
  }

  protected readonly modGroups = computed(() => {
    const grouped = new Map<string, ModCategory[]>();
    for (const c of this.categories()) {
      const list = grouped.get(c.group) ?? [];
      list.push(c);
      grouped.set(c.group, list);
    }
    return [...grouped.entries()];
  });

  // gi = índice do grupo na lista original (o destaque "no item" usa esse índice).
  protected readonly visibleSections = computed(() => {
    const data = this.mods();
    if (!data) return [] as { key: string; title: string; groups: (ModGroup & { gi: number })[] }[];
    const q = norm(this.modQuery());
    return data.sections
      .map((s) => ({
        ...s,
        groups: s.groups
          .map((g, gi) => ({
            ...g,
            gi,
            tiers: g.tiers
              .map((t, ti) => Object.assign(t, { ti }))
              .filter((t) =>
                !q || norm([...t.names, ...t.ptNames, ...(t.pt ?? t.en), ...t.en, ...g.tags].join(' ')).includes(q),
              ),
          }))
          .filter((g) => g.tiers.length),
      }))
      .filter((s) => s.groups.length);
  });

  protected genKey(gen: number): string {
    return gen === 1 ? 'wiki.mods.prefix' : gen === 2 ? 'wiki.mods.suffix' : 'wiki.mods.other';
  }

  protected tierLine(t: ModTier): string {
    const lines = this.isEn() ? t.en : t.pt ?? t.en;
    return lines.join(' · ');
  }

  protected tierNames(t: ModTier): string {
    const names = this.isEn() ? t.names : t.ptNames.length ? t.ptNames : t.names;
    return names.join(' / ');
  }

  protected tierKey(sectionKey: string, groupIdx: number, tierIdx: number): string {
    return `${sectionKey}|${groupIdx}|${tierIdx}`;
  }

  protected async pickMod(id: string): Promise<void> {
    this.modId.set(id);
    this.mods.set(null);
    if (!id) return;
    const cached = this.modsCache.get(id);
    if (cached) {
      this.mods.set(cached);
      return;
    }
    this.modsLoading.set(true);
    try {
      const data = (await fetch(`data/wiki-mods/${id}.json`).then((r) => r.json())) as ModsFile;
      this.modsCache.set(id, data);
      this.mods.set(data);
    } catch {
      this.error.set(this.i18n.t('wiki.error'));
    } finally {
      this.modsLoading.set(false);
    }
  }

  // --- Bases de armadura ---
  protected readonly baseQuery = signal('');
  protected readonly defFilter = signal('');
  protected readonly bases = signal<WikiBase[]>([]);

  protected readonly defOptions = computed(() => [...new Set(this.bases().map((b) => b.def))].filter(Boolean));

  protected readonly baseGroups = computed(() => {
    const q = norm(this.baseQuery());
    const def = this.defFilter();
    const grouped = new Map<string, WikiBase[]>();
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

  protected baseName(b: WikiBase): string {
    return this.isEn() ? b.en : b.pt || b.en;
  }

  // --- Mercado embutido (vista nativa sobre a janela; miolo é o site oficial) ---
  private marketObserver: ResizeObserver | null = null;
  protected readonly marketState = signal<{ zoom: number; canBack: boolean; canForward: boolean; url: string; account: string } | null>(null);

  protected marketDo(action: string): void {
    void bridge.market
      .action(action)
      .then((s) => this.marketState.set(s))
      .catch(() => {});
  }

  protected setTab(t: 'wiki' | 'mods' | 'bases' | 'market'): void {
    this.tab.set(t);
    if (t === 'market') {
      setTimeout(() => this.showMarket(), 60);
    } else {
      this.hideMarket();
    }
  }

  private marketBounds(): { x: number; y: number; width: number; height: number } | null {
    const el = document.getElementById('wiki-market-host');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (r.width < 60 || r.height < 60) return null;
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  }

  private showMarket(): void {
    const bounds = this.marketBounds();
    if (!bounds) return;
    void bridge.market.show(bounds);
    this.marketDo('state');
    const el = document.getElementById('wiki-market-host');
    if (el && !this.marketObserver) {
      this.marketObserver = new ResizeObserver(() => {
        const b = this.marketBounds();
        if (b) void bridge.market.setBounds(b);
      });
      this.marketObserver.observe(el);
    }
  }

  private hideMarket(): void {
    this.marketObserver?.disconnect();
    this.marketObserver = null;
    void bridge.market.hide();
  }

  constructor() {
    inject(DestroyRef).onDestroy(() => this.hideMarket());
    const route = inject(ActivatedRoute);
    const tabParam = route.snapshot.queryParamMap.get('tab');
    if (tabParam === 'mods' || tabParam === 'bases' || tabParam === 'market') this.tab.set(tabParam);
    // Item vindo do atalho dos mods (shell guardou antes de navegar para cá).
    const pendingItem = inject(WikiItemPendingService);
    effect(() => {
      const raw = pendingItem.pending();
      if (!raw) return;
      pendingItem.take();
      this.setTab('mods');
      this.itemText.set(raw);
      void this.analyzeItem();
    });
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      const [index, manifest, bases, levels] = await Promise.all([
        this.loadIndex(),
        fetch('data/wiki-mods.json').then((r) => r.json()) as Promise<ModCategory[]>,
        fetch('data/wiki-bases.json').then((r) => r.json()) as Promise<[string, string, string][]>,
        fetch('data/wiki-baselevels.json').then((r) => r.json()) as Promise<{ bases: Record<string, [number, string?]> }>,
      ]);
      this.entries.set(index.entries ?? []);
      this.indexUpdatedAt.set(index.updatedAt || 0);
      this.allTypes.set([...new Set(index.entries.map((e) => e[3]))].filter(Boolean).sort());
      this.categories.set(manifest ?? []);
      this.bases.set(
        bases.map(([en, pt, attr]) => {
          const lv = levels.bases?.[en];
          return { en, pt, attr, level: lv?.[0] ?? null, def: lv?.[1] ?? '' };
        }),
      );
    } catch {
      this.error.set(this.i18n.t('wiki.error'));
    } finally {
      this.loading.set(false);
    }
  }

  // Índice vivo do processo principal (atualizável na cache dele); estático embutido é o plano B.
  private async loadIndex(): Promise<{ entries: WikiEntry[]; updatedAt?: number }> {
    try {
      const live = await bridge.wiki.index();
      if (live?.entries?.length >= 3000) return live as { entries: WikiEntry[]; updatedAt?: number };
    } catch {
      /* sem app (navegador) ou main ainda aquecendo: usa o arquivo embutido */
    }
    return fetch('data/wiki-index.json').then((r) => r.json()) as Promise<{ entries: WikiEntry[]; updatedAt?: number }>;
  }
}
