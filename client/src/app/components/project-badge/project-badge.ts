import { Component, computed, input } from '@angular/core';
import { ProjectRef } from '../../core/models';

/** Small colored label with the project name; gray "No project" when missing. */
@Component({
  selector: 'app-project-badge',
  template: `
    @if (project(); as p) {
      <span
        class="inline-flex items-center rounded px-2 py-0.5 text-xs font-medium whitespace-nowrap"
        [style.background-color]="p.color"
        [style.color]="textColor()"
        >{{ p.name }}</span
      >
    } @else {
      <span
        class="inline-flex items-center rounded px-2 py-0.5 text-xs font-medium bg-amber-100 text-amber-800 whitespace-nowrap"
        >No project</span
      >
    }
  `,
})
export class ProjectBadge {
  readonly project = input<ProjectRef | null>(null);

  /** Dark text on light colors, white text on dark ones. */
  protected readonly textColor = computed(() => {
    const hex = this.project()?.color ?? '#6366f1';
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return luminance > 0.6 ? '#111827' : '#ffffff';
  });
}
