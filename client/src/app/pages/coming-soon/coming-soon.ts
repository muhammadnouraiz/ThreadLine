import { Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';

/** Placeholder for pages built in later phases, so header links never 404. */
@Component({
  selector: 'app-coming-soon',
  template: `
    <h1 class="mb-2 text-2xl font-semibold">{{ data['title'] }}</h1>
    <p class="text-sm text-gray-500">Coming in {{ data['phase'] }}.</p>
  `,
})
export class ComingSoonPage {
  protected readonly data = inject(ActivatedRoute).snapshot.data;
}
