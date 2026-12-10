import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
  selector: 'app-emblem',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: ':host{display:block} img{width:100%;height:100%;object-fit:contain;filter:drop-shadow(0 0 14px rgba(45,212,191,.35))}',
  template: `<img src="brand/crystal.png" alt="" aria-hidden="true" />`,
})
export class EmblemComponent {}
