import { Injectable, signal } from '@angular/core';

// Texto do item copiado pelo atalho dos mods, esperando a aba Wiki montar para analisar.
@Injectable({ providedIn: 'root' })
export class WikiItemPendingService {
  readonly pending = signal<string | null>(null);

  offer(raw: string): void {
    this.pending.set(raw);
  }

  take(): string | null {
    const raw = this.pending();
    if (raw) this.pending.set(null);
    return raw;
  }
}
