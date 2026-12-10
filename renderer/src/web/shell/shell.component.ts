import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { bridge } from '../background/bridge';
import { PobService } from '../background/pob.service';
import { HudSyncService } from '../leveling/hud-sync.service';
import { FollowService } from '../builds/follow/follow.service';
import { I18n, TPipe } from '../i18n/i18n';
import { LevelService } from '../leveling/level.service';
import { LogWatcherService } from '../background/log-watcher.service';
import { TimerService } from '../leveling/timer.service';
import { MapTrackerService } from '../map-check/map-tracker.service';
import { LootfilterNoticeService } from '../lootfilter/lootfilter-notice.service';
import { ToolsService } from '../tools/tools.service';
import { WikiItemPendingService } from '../wiki/wiki-item-pending.service';
import { UpdateService } from '../background/update.service';
import { WidgetSyncService } from '../tools/widget-sync.service';
import { IconComponent } from '../ui/icon.component';
import { EmblemComponent } from '../ui/emblem.component';
import { IntroComponent } from '../ui/intro.component';

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, TPipe, IconComponent, EmblemComponent, IntroComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './shell.component.html',
  styleUrl: './shell.component.scss',
})
export class ShellComponent {
  protected log = inject(LogWatcherService);
  protected timer = inject(TimerService);
  protected level = inject(LevelService);
  protected updates = inject(UpdateService);
  protected i18n = inject(I18n);
  protected readonly baselineMsg = signal('');
  private baselineTimer: ReturnType<typeof setTimeout> | null = null;
  private router = inject(Router);

  protected readonly problem = computed(() => {
    const e = this.log.env();
    if (e.gameElevated) return 'alert.admin';
    if (e.hotkeyConflicts?.length) return 'alert.hotkeys';
    if (e.gameMissing) return 'alert.nogame';
    return '';
  });

  protected openProblem(): void {
    void this.router.navigateByUrl('/configuracoes?s=hotkeys');
  }
  // Injected here so alarms keep counting and ringing without opening the tab.
  private readonly tools = inject(ToolsService);
  private readonly widgetSync = inject(WidgetSyncService);
  // Records map runs even without opening the tab.
  private readonly mapTracker = inject(MapTrackerService);
  protected readonly lootfilterNotice = inject(LootfilterNoticeService);

  protected readonly nav = [
    { path: '/campanha', icon: 'map', label: 'nav.campaign' },
    { path: '/regex', icon: 'search', label: 'nav.regex' },
    { path: '/filtro', icon: 'layers', label: 'nav.lootfilter' },
    { path: '/minha-build', icon: 'route', label: 'nav.myBuild' },
    { path: '/upgrader', icon: 'swords', label: 'nav.upgrader' },
    { path: '/economia', icon: 'coins', label: 'nav.economy' },
    { path: '/wiki', icon: 'book', label: 'nav.wiki' },
    { path: '/guias', icon: 'book', label: 'nav.guides' },
    { path: '/builds', icon: 'swords', label: 'nav.builds' },
    { path: '/ferramentas', icon: 'sliders', label: 'nav.tools' },
  ];

  constructor() {
    inject(HudSyncService).init();
    inject(FollowService).init();
    this.lootfilterNotice.init();
    const pob = inject(PobService);
    const unsub = bridge.pobTrader.onOpenFromItem((payload) => {
      if (!payload?.raw) return;
      pob.requestTradeUpgradeFromItem(payload.raw, payload.at);
      void this.router.navigateByUrl('/upgrader?sub=upgrade');
    });
    inject(DestroyRef).onDestroy(unsub);
    // Atalho dos mods: o item copiado no jogo abre já analisado na aba Wiki.
    const pendingItem = inject(WikiItemPendingService);
    const unsubItem = bridge.wiki.onItem((payload) => {
      if (!payload?.raw) return;
      pendingItem.offer(payload.raw);
      void this.router.navigateByUrl('/wiki?tab=mods');
    });
    inject(DestroyRef).onDestroy(unsubItem);
    // Item de referência registrado no jogo: confirma um instante no rodapé.
    const unsubBaseline = bridge.baseline.onRegistered(({ name }) => {
      this.baselineMsg.set(this.i18n.t('baseline.registered', { name: name || '?' }));
      if (this.baselineTimer) clearTimeout(this.baselineTimer);
      this.baselineTimer = setTimeout(() => this.baselineMsg.set(''), 4000);
    });
    inject(DestroyRef).onDestroy(unsubBaseline);
  }

  protected openRelease(url?: string): void {
    if (url) void bridge.files.openExternal(url);
  }

  // Novidade do Guia do Exilado: abre as notas e dispensa o aviso (sem instalar nada daqui).
  protected reviewUpstream(url?: string): void {
    this.updates.markSeen();
    this.openRelease(url);
  }

  protected timerReason(): string {
    const r = this.timer.pauseReason();
    return r ? this.i18n.t('timer.reason.' + r) : '';
  }
}
