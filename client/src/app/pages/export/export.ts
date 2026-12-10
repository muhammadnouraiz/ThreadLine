import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { addDays, formatDay, today, weekStart } from '../../core/dates';
import { Project } from '../../core/models';
import { ApiService, errorMessage } from '../../services/api.service';

type RangeKind = 'week' | 'month' | 'all' | 'custom';
type Format = 'docx' | 'json';

/** First and last day of the month containing `day`. */
function monthRange(day: string): { from: string; to: string } {
  const from = `${day.slice(0, 7)}-01`;
  const [y, m] = day.split('-').map(Number);
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
  return { from, to: addDays(next, -1) };
}

@Component({
  selector: 'app-export-page',
  imports: [FormsModule],
  template: `
    <div class="mb-6 flex flex-wrap items-start gap-3">
      <div>
        <h1 class="mb-1 text-[22px] font-semibold tracking-tight">Reports</h1>
        <p class="text-[13px] text-slate-500">A Word report in your usual layout, or a full JSON backup of everything.</p>
      </div>
    </div>

    <section class="card space-y-6">
      <fieldset>
        <legend class="mb-2 text-[13px] font-semibold text-slate-700">Format</legend>
        <div class="flex flex-wrap gap-4 text-[13px]">
          <label class="flex items-center gap-2">
            <input type="radio" name="format" value="docx" [(ngModel)]="format" /> Word report (.docx)
          </label>
          <label class="flex items-center gap-2">
            <input type="radio" name="format" value="json" [(ngModel)]="format" /> JSON backup
          </label>
        </div>
      </fieldset>

      @if (format() === 'docx') {
        <fieldset>
          <legend class="mb-2 text-[13px] font-semibold text-slate-700">Date range</legend>
          <div class="flex flex-wrap gap-4 text-[13px]">
            @for (option of rangeOptions; track option.value) {
              <label class="flex items-center gap-2">
                <input type="radio" name="range" [value]="option.value" [(ngModel)]="range" /> {{ option.label }}
              </label>
            }
          </div>
          @if (range() === 'custom') {
            <div class="mt-3 flex flex-wrap gap-3">
              <label class="flex flex-col text-xs text-slate-600">
                From
                <input type="date" class="input mt-1" [(ngModel)]="customFrom" />
              </label>
              <label class="flex flex-col text-xs text-slate-600">
                To
                <input type="date" class="input mt-1" [(ngModel)]="customTo" />
              </label>
            </div>
          }
          <p class="mt-2 text-xs text-slate-500">{{ rangeText() }}</p>
        </fieldset>

        <fieldset>
          <legend class="mb-2 text-[13px] font-semibold text-slate-700">Projects</legend>
          <label class="mb-2 flex items-center gap-2 text-[13px]">
            <input type="checkbox" [checked]="selected().size === 0" (change)="selectAll()" /> All projects
          </label>
          <div class="flex flex-wrap gap-x-5 gap-y-2 text-[13px]">
            @if (!projectsLoaded()) {
              @for (i of [1, 2, 3, 4]; track i) {
                <div class="skeleton h-4 w-28"></div>
              }
            }
            @for (p of projects(); track p.id) {
              <label class="flex items-center gap-2">
                <input type="checkbox" [checked]="selected().has(p.id)" (change)="toggle(p.id)" />
                <span class="inline-block h-2.5 w-2.5 rounded-full" [style.background-color]="p.color"></span>
                {{ p.name }}
              </label>
            }
          </div>
        </fieldset>

      } @else {
        <p class="text-[13px] text-slate-600">
          The backup holds every project, folder rule, entry and task. Import it on the Import page to restore.
        </p>
      }

      @if (error()) {
        <p class="text-[13px] text-red-600">{{ error() }}</p>
      }
      @if (done()) {
        <p class="text-[13px] text-green-700">Downloaded {{ done() }}</p>
      }

      <button type="button" class="btn-primary" [disabled]="busy()" (click)="download()">
        {{ busy() ? 'Preparing…' : format() === 'docx' ? 'Download Word report' : 'Download JSON backup' }}
      </button>
    </section>
  `,
})
export class ExportPage implements OnInit {
  private readonly api = inject(ApiService);

  protected readonly rangeOptions: { value: RangeKind; label: string }[] = [
    { value: 'week', label: 'This week' },
    { value: 'month', label: 'This month' },
    { value: 'all', label: 'Everything' },
    { value: 'custom', label: 'Custom' },
  ];

  protected readonly format = signal<Format>('docx');
  protected readonly range = signal<RangeKind>('month');
  protected readonly customFrom = signal(monthRange(today()).from);
  protected readonly customTo = signal(today());
  protected readonly projects = signal<Project[]>([]);
  protected readonly projectsLoaded = signal(false);
  /** Empty set means "all projects". */
  protected readonly selected = signal<Set<number>>(new Set());
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly done = signal<string | null>(null);

  /** The from/to sent to the server; undefined means "no limit". */
  protected readonly dates = computed<{ from?: string; to?: string }>(() => {
    const day = today();
    switch (this.range()) {
      case 'week':
        return { from: weekStart(day), to: addDays(weekStart(day), 6) };
      case 'month':
        return monthRange(day);
      case 'all':
        return {};
      case 'custom':
        return { from: this.customFrom() || undefined, to: this.customTo() || undefined };
    }
  });

  protected readonly rangeText = computed(() => {
    const { from, to } = this.dates();
    if (!from && !to) return 'Every entry, from the first to the last.';
    if (from && to) return `${formatDay(from)} – ${formatDay(to)}`;
    return from ? `From ${formatDay(from)}` : `Up to ${formatDay(to!)}`;
  });

  ngOnInit(): void {
    this.api.listProjects().subscribe({
      next: (projects) => {
        this.projects.set(projects);
        this.projectsLoaded.set(true);
      },
      error: (err) => {
        this.error.set(errorMessage(err));
        this.projectsLoaded.set(true);
      },
    });
  }

  protected selectAll(): void {
    this.selected.set(new Set());
  }

  protected toggle(id: number): void {
    this.selected.update((set) => {
      const next = new Set(set);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  protected download(): void {
    this.error.set(null);
    this.done.set(null);

    const { from, to } = this.dates();
    if (this.format() === 'docx' && from && to && from > to) {
      this.error.set('"From" must be on or before "To".');
      return;
    }

    this.busy.set(true);
    const request =
      this.format() === 'docx'
        ? this.api.downloadWordReport({ from, to, projects: [...this.selected()] })
        : this.api.downloadBackup();

    request.subscribe({
      next: (fileName) => {
        this.busy.set(false);
        this.done.set(fileName);
      },
      error: (err) => {
        this.busy.set(false);
        this.error.set(errorMessage(err));
      },
    });
  }
}
