import { ChangeDetectionStrategy, Component, effect, inject } from '@angular/core';
import { PageHeadComponent, PageHeadTab } from '../ui/page-head.component';
import { MapsCriteriaComponent } from './maps-criteria.component';
import { MapsSearchComponent } from './maps-search.component';
import { MapsState, View, SEARCH_KEY } from './maps.state';

@Component({
  selector: 'app-maps',
  host: { '(document:pointerdown)': 'closePicker($event)', '(document:keydown.escape)': 'state.adding.set(null)' },
  imports: [PageHeadComponent, MapsCriteriaComponent, MapsSearchComponent],
  providers: [MapsState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './maps.component.html',
  styleUrl: './maps.component.scss',
})
export class MapsComponent {
  protected readonly state = inject(MapsState);

  protected readonly views: readonly (PageHeadTab & { id: View })[] = [
    { id: 'criteria', label: 'mp.tab.criteria' },
    { id: 'search', label: 'mp.tab.search' },
  ];

  protected closePicker(ev: Event): void {
    if (!this.state.adding()) return;
    const t = ev.target as HTMLElement | null;
    if (t?.closest('.picker, .add')) return;
    this.state.adding.set(null);
  }

  constructor() {
    effect(() => {
      try {
        localStorage.setItem(SEARCH_KEY, JSON.stringify(this.state.sOpt()));
      } catch {
        /* no space left */
      }
    });
  }
}
