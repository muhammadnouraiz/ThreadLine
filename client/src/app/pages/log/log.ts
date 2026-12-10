import { Component, DestroyRef, OnInit, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { EntryCard } from '../../components/entry-card/entry-card';
import { WeekGroup } from '../../components/week-group/week-group';
import { addDays, today, weekStart } from '../../core/dates';
import { Entry, EntryFilters, Project } from '../../core/models';
import { ApiService, errorMessage } from '../../services/api.service';

interface Week {
  monday: string;
  entries: Entry[];
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Approved entries grouped by week, newest first, with search and filters kept in the URL. */
@Component({
  selector: 'app-log-page',
  imports: [EntryCard, WeekGroup, RouterLink],
  template: `
    <div class="mb-4 flex flex-wrap items-center gap-3">
      <h1 class="text-[22px] font-semibold tracking-tight">Log</h1>
      @if (loaded()) {
        <p class="text-[13px] text-slate-500">
          {{ entries().length }} {{ entries().length === 1 ? 'entry' : 'entries' }}
          @if (filtered()) {
            <span>matching</span>
          }
        </p>
      }
      <a routerLink="/import" class="btn-secondary ml-auto">
        <svg viewBox="0 0 24 24" class="mr-1.5 h-4 w-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 10l5 5 5-5M5 21h14" /></svg>
        Import
      </a>
    </div>

    <section class="card mb-6 space-y-3">
      <input
        type="search"
        class="input w-full"
        placeholder="Search bullets, e.g. Vimeo, KYC, Amendment"
        aria-label="Search"
        [value]="searchText()"
        (input)="onSearch($event)"
        (keydown.escape)="clearSearch()"
      />

      <div class="flex flex-wrap items-end gap-3">
        <label class="flex flex-col text-xs text-slate-600">
          Project
          <select class="input mt-1 min-w-48" [value]="projectParam()" (change)="setParam('project', $event)">
            <option value="">All projects</option>
            @for (p of projects(); track p.id) {
              <option [value]="p.id">{{ p.name }}</option>
            }
          </select>
        </label>
        <label class="flex flex-col text-xs text-slate-600">
          From
          <input type="date" class="input mt-1" [value]="fromParam()" (change)="setParam('from', $event)" />
        </label>
        <label class="flex flex-col text-xs text-slate-600">
          To
          <input type="date" class="input mt-1" [value]="toParam()" (change)="setParam('to', $event)" />
        </label>
        <div class="flex flex-wrap gap-1 pb-0.5">
          <button type="button" class="btn-ghost" (click)="quickRange('week')">This week</button>
          <button type="button" class="btn-ghost" (click)="quickRange('month')">This month</button>
          @if (filtered()) {
            <button type="button" class="btn-ghost text-violet-600" (click)="clearAll()">Clear filters</button>
          }
        </div>
      </div>
    </section>

    @if (error()) {
      <p class="card mb-6 text-[13px] text-red-600">{{ error() }}</p>
    }

    @if (!loaded()) {
      <div class="skeleton mb-3 h-4 w-40"></div>
      <div class="space-y-3" aria-busy="true" aria-label="Loading">
        @for (i of [1, 2, 3]; track i) {
          <div class="card space-y-3">
            <div class="flex items-center gap-2">
              <div class="skeleton h-5 w-24"></div>
              <div class="skeleton h-4 w-16"></div>
            </div>
            <div class="skeleton h-3.5 w-11/12"></div>
            <div class="skeleton h-3.5 w-4/5"></div>
            <div class="skeleton h-3.5 w-2/3"></div>
          </div>
        }
      </div>
    } @else if (entries().length === 0 && !error()) {
      <p class="text-[13px] text-slate-500">
        @if (filtered()) {
          Nothing matches these filters.
        } @else {
          No approved entries yet. Add work on the Today page or import your report.
        }
      </p>
    } @else {
      @for (week of weeks(); track week.monday) {
        <app-week-group [monday]="week.monday" [count]="week.entries.length">
          @for (entry of week.entries; track entry.id) {
            <app-entry-card
              [entry]="entry"
              [projects]="projects()"
              [highlight]="qParam()"
              (changed)="onChanged($event)"
              (deleted)="onDeleted($event)"
            />
          }
        </app-week-group>
      }
    }
  `,
})
export class LogPage implements OnInit {
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly entries = signal<Entry[]>([]);
  protected readonly projects = signal<Project[]>([]);
  protected readonly loaded = signal(false);
  protected readonly error = signal<string | null>(null);

  // The URL is the source of truth for filters: /log?q=vimeo&project=3&from=2026-10-01&to=2026-10-31
  private readonly params = toSignal(this.route.queryParamMap, { requireSync: true });
  protected readonly qParam = computed(() => (this.params().get('q') ?? '').trim());
  protected readonly projectParam = computed(() => this.params().get('project') ?? '');
  protected readonly fromParam = computed(() => this.validDay(this.params().get('from')));
  protected readonly toParam = computed(() => this.validDay(this.params().get('to')));
  protected readonly filtered = computed(() => !!(this.qParam() || this.projectParam() || this.fromParam() || this.toParam()));

  /** What is in the search box; the URL catches up after a short pause in typing. */
  protected readonly searchText = signal('');
  private searchTimer: ReturnType<typeof setTimeout> | undefined;
  private requestId = 0;

  /** Weeks newest first; inside a week, newest day first (the API's order). */
  protected readonly weeks = computed<Week[]>(() => {
    const byWeek = new Map<string, Entry[]>();
    for (const entry of this.entries()) {
      const monday = weekStart(entry.date);
      const list = byWeek.get(monday) ?? [];
      list.push(entry);
      byWeek.set(monday, list);
    }
    return [...byWeek.entries()].sort(([a], [b]) => (a < b ? 1 : -1)).map(([monday, entries]) => ({ monday, entries }));
  });

  constructor() {
    // Reload whenever the filters in the URL change.
    effect(() => {
      const filters: EntryFilters = {
        status: 'APPROVED',
        q: this.qParam() || undefined,
        project: Number(this.projectParam()) || undefined,
        from: this.fromParam() || undefined,
        to: this.toParam() || undefined,
      };
      untracked(() => this.load(filters));
    });

    inject(DestroyRef).onDestroy(() => clearTimeout(this.searchTimer));
  }

  ngOnInit(): void {
    this.searchText.set(this.qParam());
    this.api.listProjects().subscribe({
      next: (projects) => this.projects.set(projects),
      error: (err) => this.error.set(errorMessage(err)),
    });
  }

  protected onSearch(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.searchText.set(value);
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.navigate({ q: value.trim() || null }), 300);
  }

  protected clearSearch(): void {
    this.searchText.set('');
    clearTimeout(this.searchTimer);
    this.navigate({ q: null });
  }

  protected setParam(name: 'project' | 'from' | 'to', event: Event): void {
    const value = (event.target as HTMLInputElement | HTMLSelectElement).value;
    this.navigate({ [name]: value || null });
  }

  protected quickRange(kind: 'week' | 'month'): void {
    const day = today();
    if (kind === 'week') {
      this.navigate({ from: weekStart(day), to: addDays(weekStart(day), 6) });
    } else {
      const [y, m] = day.split('-').map(Number);
      const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
      this.navigate({ from: `${day.slice(0, 7)}-01`, to: addDays(next, -1) });
    }
  }

  protected clearAll(): void {
    this.searchText.set('');
    clearTimeout(this.searchTimer);
    this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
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

  private navigate(changes: Record<string, string | null>): void {
    this.router.navigate([], { relativeTo: this.route, queryParams: changes, queryParamsHandling: 'merge', replaceUrl: true });
  }

  private load(filters: EntryFilters): void {
    // Ignore answers to older requests if the filters changed meanwhile.
    const id = ++this.requestId;
    this.error.set(null);
    this.api.listEntries(filters).subscribe({
      next: (entries) => {
        if (id !== this.requestId) return;
        this.entries.set(entries);
        this.loaded.set(true);
      },
      error: (err) => {
        if (id !== this.requestId) return;
        this.loaded.set(true);
        this.error.set(errorMessage(err));
      },
    });
  }

  private validDay(value: string | null): string {
    return value && ISO_DAY.test(value) ? value : '';
  }
}
