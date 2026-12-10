import { Component, computed, input } from '@angular/core';
import { weekLabel } from '../../core/dates';

/** "Week of 14 Sep – 20 Sep" heading with that week's entry cards inside. */
@Component({
  selector: 'app-week-group',
  template: `
    <section class="mb-8">
      <h2 class="mb-3 flex items-baseline gap-2 text-[13px] font-semibold text-slate-700">
        {{ label() }}
        <span class="font-normal text-slate-400">· {{ count() }} {{ count() === 1 ? 'entry' : 'entries' }}</span>
      </h2>
      <div class="space-y-3">
        <ng-content />
      </div>
    </section>
  `,
})
export class WeekGroup {
  /** Monday of the week, "YYYY-MM-DD". */
  readonly monday = input.required<string>();
  readonly count = input(0);

  protected readonly label = computed(() => weekLabel(this.monday()));
}
