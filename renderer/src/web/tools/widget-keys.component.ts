import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TPipe } from '../i18n/i18n';
import type { WidgetKind } from '../background/models';
import { IconComponent } from '../ui/icon.component';
import { WidgetBase } from './widget-base';

// In-game cheat sheet: the hotkeys as set in Settings > Hotkeys.
@Component({
  selector: 'app-widget-keys',
  imports: [TPipe, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (snap(); as s) {
      @if (s.keys.length) {
        <div class="card" [class.dragging]="dragging()">
          <div class="head">
            <app-icon name="keyboard" [size]="17" [stroke]="2" />
            <span class="title">{{ 'widget.keys' | t }}</span>
            <button class="grip" [title]="'widget.drag' | t" (pointerdown)="dragStart($event)" (pointerup)="dragEnd($event)" (pointercancel)="dragEnd($event)">
              <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                @for (p of dots; track $index) {
                  <circle [attr.cx]="p[0]" [attr.cy]="p[1]" r="1.1" />
                }
              </svg>
            </button>
            <button class="x close" [title]="'widget.close' | t" (click)="cmd({ type: 'keys-close' })">×</button>
          </div>
          @for (g of s.keys; track g.group) {
            <div class="k-group">{{ g.group }}</div>
            @for (k of g.items; track k.label) {
              <div class="k-row">
                <kbd>{{ k.key }}</kbd>
                <span>{{ k.label }}</span>
              </div>
            }
          }
        </div>
      }
    }
  `,
  styleUrl: './widgets.scss',
  styles: `
    .k-group {
      padding: 7px 10px 3px;
      font-size: 0.72rem;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: #7fa39c;
    }
    .k-row {
      display: flex;
      align-items: center;
      gap: 9px;
      padding: 3px 10px;
      font-size: 0.86rem;
      line-height: 1.25;
      &:last-child {
        padding-bottom: 8px;
      }
    }
    kbd {
      flex: none;
      min-width: 92px;
      padding: 2px 6px;
      border: 1px solid #22444b;
      border-radius: 5px;
      background: rgba(45, 212, 191, 0.08);
      color: #5eead4;
      font-family: inherit;
      font-size: 0.8rem;
      text-align: center;
      white-space: nowrap;
    }
  `,
})
export class WidgetKeysComponent extends WidgetBase {
  protected readonly dots = [[2, 2], [6, 2], [10, 2], [2, 6], [6, 6], [10, 6], [2, 10], [6, 10], [10, 10]];
  protected readonly kind: WidgetKind = 'keys';
}
