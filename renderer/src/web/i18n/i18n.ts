import { Injectable, Pipe, PipeTransform, computed, inject } from '@angular/core';
import { ConfigService } from '../background/config.service';
import { DataService } from '../background/data.service';
import { resolveGameMarkers } from '../background/game-terms';
import type { UiLang } from '../background/models';
import { PT_BR } from './pt-BR';

@Injectable({ providedIn: 'root' })
export class I18n {
  private cfg = inject(ConfigService);
  private data = inject(DataService);
  readonly lang = computed<UiLang>(() => this.cfg.config().ui?.lang ?? 'pt-BR');

  readonly locale = computed(() => (this.lang() === 'en' ? 'en-US' : 'pt-BR'));

  t(key: string, params?: Record<string, string | number>): string {
    // Game terms ({g:...}, {n:...}) follow the game language; resolved before the parameters.
    let text = resolveGameMarkers(PT_BR[key] ?? key, this.data.namesMode(), this.lang(), (en) => this.data.gameName(en));
    if (params) for (const [k, v] of Object.entries(params)) text = text.replaceAll(`{${k}}`, String(v));
    return text;
  }
}

@Pipe({ name: 't', pure: false })
export class TPipe implements PipeTransform {
  private i18n = inject(I18n);
  transform(key: string, params?: Record<string, string | number>): string {
    return this.i18n.t(key, params);
  }
}
