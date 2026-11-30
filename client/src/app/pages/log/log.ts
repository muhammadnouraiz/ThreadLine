import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { forkJoin } from 'rxjs';
import { EntryCard } from '../../components/entry-card/entry-card';
import { WeekGroup } from '../../components/week-group/week-group';
import { weekStart } from '../../core/dates';
import { Entry, Project } from '../../core/models';
import { ApiService, errorMessage } from '../../services/api.service';

interface Week {
  monday: string;
  entries: Entry[];
}

/** Approved entries grouped by week, newest first. Filters and search come in Phase 7. */
@Component({
  selector: 'app-log-page',
  imports: [EntryCard, WeekGroup],
  template: `
    <div class="mb-6 flex items-baseline justify-between">
      <h1 class="text-2xl font-semibold">Log</h1>
      @if (loaded()) {
        <p class="text-sm text-gray-500">{{ entries().length }} approved {{ entries().length === 1 ? 'entry' : 'entries' }}</p>
      }
    </div>

    @if (error()) {
      <p class="card mb-6 text-sm text-red-600">{{ error() }}</p>
    }

    @if (!loaded()) {
      <p class="text-sm text-gray-500">Loading…</p>
    } @else if (entries().length === 0 && !error()) {
      <p class="text-sm text-gray-500">No approved entries yet. Add work on the Today page or import your report.</p>
    } @else {
      @for (week of weeks(); track week.monday) {
        <app-week-group [monday]="week.monday" [count]="week.entries.length">
          @for (entry of week.entries; track entry.id) {
            <app-entry-card [entry]="entry" [projects]="projects()" (changed)="onChanged($event)" (deleted)="onDeleted($event)" />
          }
        </app-week-group>
      }
    }
  `,
})
export class LogPage implements OnInit {
  private readonly api = inject(ApiService);

  protected readonly entries = signal<Entry[]>([]);
  protected readonly projects = signal<Project[]>([]);
  protected readonly loaded = signal(false);
  protected readonly error = signal<string | null>(null);

  /** Weeks newest first; inside a week, newest day first (the API's order). */
  protected readonly weeks = computed<Week[]>(() => {
    const byWeek = new Map<string, Entry[]>();
    for (const entry of this.entries()) {
      const monday = weekStart(entry.date);
      const list = byWeek.get(monday) ?? [];
      list.push(entry);
      byWeek.set(monday, list);
    }
    return [...byWeek.entries()]
      .sort(([a], [b]) => (a < b ? 1 : -1))
      .map(([monday, entries]) => ({ monday, entries }));
  });

  ngOnInit(): void {
    forkJoin({
      entries: this.api.listEntries({ status: 'APPROVED' }),
      projects: this.api.listProjects(),
    }).subscribe({
      next: ({ entries, projects }) => {
        this.entries.set(entries);
        this.projects.set(projects);
        this.loaded.set(true);
      },
      error: (err) => {
        this.loaded.set(true);
        this.error.set(errorMessage(err));
      },
    });
  }

  protected onChanged(updated: Entry): void {
    // Keep newest-first order if the date was changed.
    this.entries.update((list) =>
      list
        .map((e) => (e.id === updated.id ? updated : e))
        .sort((a, b) => (a.date === b.date ? b.createdAt.localeCompare(a.createdAt) : a.date < b.date ? 1 : -1)),
    );
  }

  protected onDeleted(id: number): void {
    this.entries.update((list) => list.filter((e) => e.id !== id));
  }
}
