import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { addDays, formatDay, formatShortDay, today, weekStart, weekday } from '../../core/dates';
import { Entry, Project } from '../../core/models';
import { CountUp, Grow, Reveal } from '../../core/motion';
import { ApiService, errorMessage } from '../../services/api.service';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const BUCKETS_SHOWN = 12;
const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

interface Slice {
  id: number | null;
  name: string;
  color: string;
  count: number;
  /** stroke-dasharray / offset for the donut ring (circumference 100). */
  dash: string;
  offset: number;
}

/** Overview: totals, charts and the latest work. All numbers come from the saved entries. */
@Component({
  selector: 'app-dashboard',
  imports: [RouterLink, Reveal, Grow, CountUp],
  template: `
    <div class="space-y-4">
      <!-- Greeting -->
      <div appReveal="0" class="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p class="text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-500">{{ dateLine }}</p>
          <h1 class="mt-1 text-[22px] font-semibold tracking-tight">{{ greeting }}, Nouraiz</h1>
          <p class="mt-0.5 text-[13px] text-slate-500">
            @if (selectedProject(); as sp) { Here is how <span class="font-medium text-slate-700">{{ sp.name }}</span> is going. } @else { Here is how your work is going across all projects. }
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
<div class="relative">
            <button
              type="button"
              class="flex h-9 min-w-48 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-[13px] font-medium text-slate-700 shadow-sm transition hover:border-slate-300"
              [class.!border-violet-400]="menuOpen()"
              (click)="menuOpen.set(!menuOpen())"
              aria-haspopup="listbox"
              [attr.aria-expanded]="menuOpen()"
            >
              <span class="h-2.5 w-2.5 shrink-0 rounded-full" [style.background]="selectedProject()?.color ?? 'conic-gradient(#ef4444, #f59e0b, #22c55e, #3b82f6, #a855f7, #ef4444)'"></span>
              <span class="truncate">{{ selectedProject()?.name ?? 'All projects' }}</span>
              <svg viewBox="0 0 24 24" class="ml-auto h-4 w-4 text-slate-400 transition-transform" [class.rotate-180]="menuOpen()" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6" /></svg>
            </button>
            @if (menuOpen()) {
              <div class="fixed inset-0 z-40" (click)="menuOpen.set(false)"></div>
              <ul role="listbox" class="absolute right-0 z-50 mt-1.5 max-h-72 w-full min-w-56 overflow-y-auto rounded-lg border border-slate-200 bg-white p-1 text-[13px] shadow-lg">
                @for (o of projectOptions(); track o.id) {
                  <li>
                    <button
                      type="button"
                      role="option"
                      [attr.aria-selected]="projectFilter() === o.id"
                      class="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-slate-700 transition hover:bg-slate-100"
                      [class.!bg-violet-50]="projectFilter() === o.id"
                      [class.font-semibold]="projectFilter() === o.id"
                      (click)="projectFilter.set(o.id); menuOpen.set(false)"
                    >
                      <span class="h-2.5 w-2.5 shrink-0 rounded-full" [style.background]="o.color"></span>
                      <span class="truncate">{{ o.name }}</span>
                      @if (projectFilter() === o.id) {
                        <svg viewBox="0 0 24 24" class="ml-auto h-4 w-4 text-violet-600" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10" /></svg>
                      }
                    </button>
                  </li>
                }
              </ul>
            }
          </div>
          <a routerLink="/export" class="btn-secondary">Export report</a>
        </div>
      </div>

      @if (loadError()) {
        <p class="card text-[13px] text-red-600">{{ loadError() }}</p>
      } @else if (!loaded()) {
        <div class="space-y-3" aria-busy="true" aria-label="Loading">
          <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
            @for (i of [1, 2, 3, 4]; track i) {
              <div class="tile space-y-2.5">
                <div class="flex justify-between"><div class="skeleton h-3.5 w-24"></div><div class="skeleton h-7 w-7"></div></div>
                <div class="skeleton h-6 w-14"></div>
                <div class="skeleton h-3 w-32"></div>
              </div>
            }
          </div>
          <div class="grid gap-3 lg:grid-cols-3">
            <div class="panel p-[18px] lg:col-span-2">
              <div class="skeleton mb-6 h-4 w-32"></div>
              <div class="flex h-48 items-end gap-2">
                @for (h of [45, 60, 35, 70, 85, 55, 90, 40, 30, 50, 65, 45]; track $index) {
                  <div class="skeleton flex-1 rounded-t-md rounded-b-none" [style.height.%]="h"></div>
                }
              </div>
            </div>
            <div class="panel flex flex-col items-center gap-5 p-[18px]">
              <div class="skeleton h-4 w-32 self-start"></div>
              <div class="skeleton h-40 w-40 rounded-full"></div>
              <div class="skeleton h-3.5 w-full"></div>
            </div>
          </div>
          <div class="panel p-[18px]">
            <div class="skeleton mb-4 h-4 w-24"></div>
            <div class="skeleton h-32 w-full"></div>
          </div>
        </div>
      } @else {
        <!-- KPI tiles -->
        <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
          @for (k of kpis(); track k.label; let i = $index) {
            <div [appReveal]="i + 1" class="tile group">
              <div class="flex items-start justify-between">
                <p class="tile-label">{{ k.label }}</p>
                <span class="grid h-7 w-7 place-items-center rounded-md transition-transform duration-300 group-hover:scale-110" [class]="k.tint">
                  <svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path [attr.d]="k.icon" />
                  </svg>
                </span>
              </div>
              <p class="mb-1 mt-1.5 text-[22px] font-semibold leading-tight tracking-tight" [appCountUp]="k.value"></p>
              <p class="text-[11.5px] leading-snug text-slate-500">{{ k.hint }}</p>
            </div>
          }
        </div>

        <!-- Weekly chart + project split -->
        <div class="grid gap-3 lg:grid-cols-3">
          <section appReveal="5" class="panel flex flex-col lg:col-span-2">
            <div class="panel-head">
              <div>
                <h2 class="panel-title">Tasks per {{ period() }}</h2>
                <p class="text-[11.5px] text-slate-400">Last {{ bucketsShown }} {{ period() }}s</p>
              </div>
              <div class="flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[12px] font-medium">
                <button type="button" class="seg" [class.seg-on]="period() === 'week'" (click)="period.set('week')">Weekly</button>
                <button type="button" class="seg" [class.seg-on]="period() === 'month'" (click)="period.set('month')">Monthly</button>
              </div>
            </div>
            <div class="flex min-h-52 flex-1 items-end gap-2 px-[18px] pb-2 pt-8">
              @for (w of buckets(); track w.start; let i = $index) {
                <div class="group relative flex h-full flex-1 flex-col items-center justify-end">
                  <span class="pointer-events-none absolute -top-1 rounded bg-slate-900 px-1.5 py-0.5 text-[11px] font-medium text-white opacity-0 transition group-hover:-translate-y-1 group-hover:opacity-100">
                    {{ w.count }}
                  </span>
                  <div
                    [appGrow]="i"
                    [vertical]="true"
                    class="w-full max-w-9 rounded-t-md transition-[height,background-color] duration-[900ms] ease-[cubic-bezier(.65,0,.35,1)]"
                    [class]="w.current ? 'bg-violet-600' : 'bg-violet-200 group-hover:bg-violet-400'"
                    [style.height.%]="w.height"
                  ></div>
                </div>
              }
            </div>
            <div class="flex gap-2 border-t border-slate-100 px-[18px] py-2">
              @for (w of buckets(); track w.start) {
                <span class="flex-1 text-center text-[10.5px] text-slate-400">{{ w.label }}</span>
              }
            </div>
          </section>

          <section appReveal="6" class="panel">
            <div class="panel-head">
              <h2 class="panel-title">Entries by project</h2>
              <a routerLink="/projects" class="panel-link">Projects</a>
            </div>
            <div class="flex flex-col items-center gap-[18px] p-[18px]">
              <div class="relative h-40 w-40 animate-[spin-in_1s_cubic-bezier(.22,1,.36,1)]">
                <svg viewBox="0 0 42 42" class="h-full w-full -rotate-90">
                  <circle cx="21" cy="21" r="15.915" fill="none" stroke="var(--color-slate-100)" stroke-width="5" />
                  @for (s of slices(); track s.name) {
                    <circle
                      cx="21"
                      cy="21"
                      r="15.915"
                      fill="none"
                      [attr.stroke]="s.color"
                      stroke-width="5"
                      [style.stroke-dasharray]="s.dash"
                      [style.stroke-dashoffset]="s.offset"
                      class="transition-[stroke-dasharray,stroke-dashoffset,opacity] duration-[900ms] ease-[cubic-bezier(.65,0,.35,1)] hover:opacity-80"
                    />
                  }
                </svg>
                <div class="absolute inset-0 grid place-items-center text-center">
                  <div>
                    <p class="text-[22px] font-semibold" [appCountUp]="entries().length"></p>
                    <p class="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">Entries</p>
                  </div>
                </div>
              </div>
              <div class="flex w-full items-center gap-2 text-[13px]">
                <span class="h-2.5 w-2.5 shrink-0 rounded-sm" [style.background-color]="selectedProject()?.color ?? '#64748b'"></span>
                <span class="truncate text-slate-600">{{ selectedProject()?.name ?? 'All projects' }}</span>
                <span class="ml-auto font-semibold tabular-nums">{{ entries().length }}</span>
              </div>
            </div>
          </section>
        </div>

        <!-- Activity (GitHub style) -->
        <section appReveal="7" class="panel">
          <div class="panel-head flex-wrap gap-2">
            <div>
              <h2 class="panel-title">Activity</h2>
              <p class="text-[11.5px] text-slate-500">{{ heatTotal() }} tasks on {{ heatDays() }} days in {{ heatRange() }}</p>
            </div>
            <div class="flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[12px] font-medium">
              @for (y of years(); track y) {
                <button type="button" class="seg" [class.seg-on]="heatRange() === y" (click)="heatRange.set(y)">{{ y }}</button>
              }
            </div>
          </div>
          <div class="overflow-x-auto px-[18px] pb-4 pt-4">
            <div class="flex flex-col pl-8">
              <!-- month labels -->
              <div class="flex gap-[3px] text-[10.5px] text-slate-500">
                @for (col of heatmap(); track $index) {
                  <span class="relative h-4 min-w-[10px] flex-1"><span class="absolute left-0 whitespace-nowrap">{{ col.month }}</span></span>
                }
              </div>
              <div class="relative flex gap-[3px]">
                @for (col of heatmap(); track $index; let c = $index) {
                  <div class="flex min-w-[10px] flex-1 flex-col gap-[3px]">
                    @for (cell of col.days; track cell.day; let r = $index) {
                      <div class="relative aspect-square w-full">
                        @if (c === 0) {
                          <span class="absolute -left-8 top-1/2 -translate-y-1/2 text-[10px] text-slate-500">{{ weekdayLabels[r] }}</span>
                        }
                        @if (!cell.hidden) {
                          <a
                            [routerLink]="'/log'"
                            [queryParams]="{ from: cell.day, to: cell.day }"
                            class="absolute inset-0 rounded-[3px] transition-transform duration-150 hover:scale-[1.3] hover:ring-1 hover:ring-slate-400"
                            [class]="levelClass(cell.count)"
                            [title]="cell.title"
                          ></a>
                        }
                      </div>
                    }
                  </div>
                }
              </div>
              <div class="mt-2.5 flex items-center justify-between gap-3 text-[11px] text-slate-500">
                <span>Click a day to open its work.</span>
                <span class="flex items-center gap-[3px]">
                  Less
                  @for (l of [0, 1, 3, 5, 8]; track l) {
                    <span class="h-[11px] w-[11px] rounded-[2px]" [class]="levelClass(l)"></span>
                  }
                  More
                </span>
              </div>
            </div>
          </div>
        </section>

        <!-- Recent + this month -->
        <div class="grid gap-3 lg:grid-cols-3">
          <section appReveal="9" class="panel lg:col-span-2">
            <div class="panel-head">
              <h2 class="panel-title">Recent work</h2>
              <a routerLink="/log" class="panel-link">Open log</a>
            </div>
            <ul class="divide-y divide-slate-100">
              @for (e of recent(); track e.id; let i = $index) {
                <li [appReveal]="10 + i" class="flex items-start gap-3 px-[18px] py-3 transition-colors hover:bg-slate-50/80">
                  <div class="w-11 shrink-0 text-center">
                    <p class="text-[15px] font-semibold leading-tight">{{ e.date.slice(8) }}</p>
                    <p class="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">{{ shortWeekday(e.date) }}</p>
                  </div>
                  <div class="min-w-0 flex-1">
                    <div class="flex flex-wrap items-center gap-2">
                      @if (e.project) {
                        <span class="rounded px-1.5 py-px text-[11px] font-semibold text-white" [style.background-color]="e.project.color">{{ e.project.name }}</span>
                      }
                      <span class="text-[11.5px] text-slate-400">{{ e.tasks.length }} {{ e.tasks.length === 1 ? 'task' : 'tasks' }} · {{ formatDay(e.date) }}</span>
                    </div>
                    <p class="mt-1 truncate text-[13px] text-slate-600">{{ e.tasks[0]?.text }}</p>
                  </div>
                </li>
              } @empty {
                <li class="px-[18px] py-8 text-center text-[13px] text-slate-400">
                  No work logged yet. <a routerLink="/today" class="font-medium text-violet-600 hover:underline">Log your first day</a>.
                </li>
              }
            </ul>
          </section>

          <section appReveal="8" class="panel">
            <div class="panel-head">
              <h2 class="panel-title">{{ period() === 'week' ? 'This week' : monthName }} by project</h2>
              <span class="text-[11.5px] text-slate-400">tasks</span>
            </div>
            <div class="space-y-3.5 p-[18px]">
              @for (p of monthByProject(); track p.name; let i = $index) {
                <div>
                  <div class="mb-1 flex justify-between text-[13px]">
                    <span class="truncate text-slate-600">{{ p.name }}</span>
                    <span class="font-semibold tabular-nums">{{ p.count }}</span>
                  </div>
                  <div class="h-2 overflow-hidden rounded-full bg-slate-100">
                    <div [appGrow]="i" class="h-full rounded-full" [style.width.%]="p.width" [style.background-color]="p.color"></div>
                  </div>
                </div>
              } @empty {
                <p class="text-[13px] text-slate-400">Nothing logged this {{ period() }} yet.</p>
              }
            </div>
          </section>
        </div>
      }
    </div>
  `,
})
export class DashboardPage implements OnInit {
  private readonly api = inject(ApiService);

  protected readonly formatDay = formatDay;
  protected readonly bucketsShown = BUCKETS_SHOWN;
  protected readonly weekdayLabels = WEEKDAY_LABELS;

  private readonly day = today();
  protected readonly monthName = MONTHS[Number(this.day.slice(5, 7)) - 1];
  protected readonly dateLine = `${weekday(this.day)}, ${formatDay(this.day)}`;
  protected readonly greeting = (() => {
    const h = new Date().getHours();
    return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  })();

  /** Every approved entry; `entries` is this narrowed to the chosen project. */
  private readonly allEntries = signal<Entry[]>([]);
  /** 'all' or a project id (as a string, straight from the select). */
  protected readonly projectFilter = signal<string>('all');
  /** Grouping for the bar chart and the by-project panel. */
  protected readonly period = signal<'week' | 'month'>('week');

  protected readonly entries = computed(() => {
    const f = this.projectFilter();
    return f === 'all' ? this.allEntries() : this.allEntries().filter((e) => String(e.project?.id) === f);
  });
  protected readonly menuOpen = signal(false);
  /** Choices for the project menu: "All projects" first, then each project with its color. */
  protected readonly projectOptions = computed(() => [
    { id: 'all', name: 'All projects', color: 'conic-gradient(#ef4444, #f59e0b, #22c55e, #3b82f6, #a855f7, #ef4444)' },
    ...this.projects().map((p) => ({ id: String(p.id), name: p.name, color: p.color })),
  ]);
  protected readonly selectedProject = computed(() => {
    const f = this.projectFilter();
    return f === 'all' ? null : (this.projects().find((p) => String(p.id) === f) ?? null);
  });
  protected readonly projects = signal<Project[]>([]);
  protected readonly loaded = signal(false);
  protected readonly loadError = signal<string | null>(null);

  ngOnInit(): void {
    forkJoin({ entries: this.api.listEntries({ status: 'APPROVED' }), projects: this.api.listProjects() }).subscribe({
      next: ({ entries, projects }) => {
        this.allEntries.set([...entries].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id));
        this.projects.set(projects);
        this.loaded.set(true);
      },
      error: (err) => {
        this.loadError.set(errorMessage(err));
        this.loaded.set(true);
      },
    });
  }

  /** Tasks logged per day. */
  private readonly tasksByDay = computed(() => {
    const map = new Map<string, number>();
    for (const e of this.entries()) map.set(e.date, (map.get(e.date) ?? 0) + e.tasks.length);
    return map;
  });

  protected readonly kpis = computed(() => {
    const entries = this.entries();
    const monday = weekStart(this.day);
    const month = this.day.slice(0, 7);
    const thisWeek = entries.filter((e) => e.date >= monday && e.date <= this.day);
    const monthDays = new Set(entries.filter((e) => e.date.startsWith(month)).map((e) => e.date));
    return [
      {
        label: 'Tasks this week',
        value: thisWeek.reduce((n, e) => n + e.tasks.length, 0),
        hint: `${thisWeek.length} ${thisWeek.length === 1 ? 'entry' : 'entries'} since Monday`,
        icon: 'M9 11l3 3 8-8M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9',
        tint: 'bg-violet-50 text-violet-600',
      },
      {
        label: 'Days logged',
        value: monthDays.size,
        hint: `in ${this.monthName}`,
        icon: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
        tint: 'bg-emerald-50 text-emerald-600',
      },
      {
        label: 'Day streak',
        value: this.streak(),
        hint: 'working days in a row',
        icon: 'M12 2c1 4 5 6 5 11a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-4 1-7 1-10z',
        tint: 'bg-orange-50 text-orange-600',
      },
      {
        label: 'Total tasks',
        value: entries.reduce((n, e) => n + e.tasks.length, 0),
        hint: `${this.projects().filter((p) => p.isActive).length} active projects`,
        icon: 'M3 3v18h18M7 15l4-4 3 3 5-6',
        tint: 'bg-violet-50 text-violet-600',
      },
    ];
  });

  /** Working days (Mon–Fri) in a row with work, counting back from today (or yesterday if today is empty). */
  private streak(): number {
    const days = this.tasksByDay();
    let d = days.has(this.day) ? this.day : addDays(this.day, -1);
    let count = 0;
    for (let guard = 0; guard < 400; guard++) {
      const dow = new Date(`${d}T00:00:00Z`).getUTCDay();
      if (dow !== 0 && dow !== 6) {
        if (!days.has(d)) break;
        count++;
      }
      d = addDays(d, -1);
    }
    return count;
  }

  /** The last 12 weeks or months, each with its task count and bar height. */
  protected readonly buckets = computed(() => {
    const monthly = this.period() === 'month';
    const current = monthly ? `${this.day.slice(0, 7)}-01` : weekStart(this.day);
    const starts = Array.from({ length: BUCKETS_SHOWN }, (_, i) =>
      monthly ? shiftMonth(current, i - BUCKETS_SHOWN + 1) : addDays(current, (i - BUCKETS_SHOWN + 1) * 7),
    );
    const counts = starts.map((start) => {
      const end = monthly ? addDays(shiftMonth(start, 1), -1) : addDays(start, 6);
      return this.entries()
        .filter((e) => e.date >= start && e.date <= end)
        .reduce((n, e) => n + e.tasks.length, 0);
    });
    const max = Math.max(1, ...counts);
    return starts.map((start, i) => ({
      start,
      count: counts[i],
      height: Math.max(counts[i] ? 4 : 1.5, (counts[i] / max) * 100),
      label: monthly ? MONTHS[Number(start.slice(5, 7)) - 1].slice(0, 3) : formatShortDay(start),
      current: start === current,
    }));
  });

  protected readonly slices = computed<Slice[]>(() => {
    // Every project gets a ring segment (0 when it has no entries), so switching
    // the project filter grows/shrinks segments smoothly instead of swapping them.
    const groups = new Map<string, { id: number | null; name: string; color: string; count: number }>();
    for (const p of this.projects()) groups.set(String(p.id), { id: p.id, name: p.name, color: p.color, count: 0 });
    for (const e of this.entries()) {
      const key = e.project ? String(e.project.id) : 'none';
      const g = groups.get(key) ?? { id: e.project?.id ?? null, name: e.project?.name ?? 'No project', color: e.project?.color ?? '#94a3b8', count: 0 };
      g.count++;
      groups.set(key, g);
    }
    const total = Math.max(1, this.entries().length);
    let start = 0;
    return [...groups.values()]
      .sort((a, b) => b.count - a.count || (a.id ?? 0) - (b.id ?? 0))
      .map((g) => {
        const pct = (g.count / total) * 100;
        const gap = pct >= 99.9 || pct === 0 ? 0 : 0.6;
        const len = Math.max(pct - gap, 0);
        const slice = { ...g, dash: `${len} ${100 - len}`, offset: -start };
        start += pct;
        return slice;
      });
  });

  protected readonly monthByProject = computed(() => {
    const from = this.period() === 'week' ? weekStart(this.day) : `${this.day.slice(0, 7)}-01`;
    const groups = new Map<string, { name: string; color: string; count: number }>();
    for (const e of this.entries()) {
      if (e.date < from || e.date > this.day || !e.project) continue;
      const g = groups.get(e.project.name) ?? { name: e.project.name, color: e.project.color, count: 0 };
      g.count += e.tasks.length;
      groups.set(e.project.name, g);
    }
    const list = [...groups.values()].sort((a, b) => b.count - a.count);
    const max = Math.max(1, ...list.map((g) => g.count));
    return list.map((g) => ({ ...g, width: (g.count / max) * 100 }));
  });

  /** The calendar year shown in the activity heatmap. */
  protected readonly heatRange = signal<number>(new Date().getFullYear());

  /** Years that have work, newest first (always includes this year). */
  protected readonly years = computed(() => {
    const set = new Set(this.entries().map((e) => Number(e.date.slice(0, 4))));
    set.add(Number(this.day.slice(0, 4)));
    return [...set].sort((a, b) => b - a);
  });

  private readonly heatBounds = computed(() => {
    const r = this.heatRange();
    return { from: `${r}-01-01`, to: `${r}-12-31` };
  });

  /** Week columns (Mon..Sun), each with its days and a month label where a month starts. */
  protected readonly heatmap = computed(() => {
    const days = this.tasksByDay();
    const { from, to } = this.heatBounds();
    const cols: { month: string; days: { day: string; count: number; hidden: boolean; title: string }[] }[] = [];
    let lastMonth = '';
    for (let monday = weekStart(from); monday <= to; monday = addDays(monday, 7)) {
      const week = Array.from({ length: 7 }, (_, i) => {
        const day = addDays(monday, i);
        const count = days.get(day) ?? 0;
        const hidden = day < from || day > to || day > this.day;
        return { day, count, hidden, title: `${count || 'No'} ${count === 1 ? 'task' : 'tasks'} on ${weekday(day)}, ${formatDay(day)}` };
      });
      const firstShown = week.find((d) => !d.hidden && d.day >= from) ?? week[0];
      const m = firstShown.day.slice(0, 7);
      let month = '';
      if (m !== lastMonth && (cols.length === 0 ? Number(firstShown.day.slice(8)) <= 21 : true)) {
        month = MONTHS[Number(m.slice(5)) - 1].slice(0, 3);
      }
      if (m !== lastMonth) lastMonth = m;
      cols.push({ month, days: week });
    }
    return cols;
  });

  protected readonly heatTotal = computed(() =>
    this.heatmap().reduce((n, c) => n + c.days.reduce((k, d) => k + (d.hidden ? 0 : d.count), 0), 0),
  );
  protected readonly heatDays = computed(() =>
    this.heatmap().reduce((n, c) => n + c.days.filter((d) => !d.hidden && d.count > 0).length, 0),
  );

  protected readonly recent = computed(() => this.entries().slice(0, 6));

  protected levelClass(count: number): string {
    if (count === 0) return 'bg-slate-100';
    if (count <= 2) return 'bg-violet-200';
    if (count <= 4) return 'bg-violet-400';
    if (count <= 6) return 'bg-violet-600';
    return 'bg-violet-800';
  }

  protected shortWeekday(day: string): string {
    return weekday(day).slice(0, 3);
  }
}

/** First day of the month `n` months from the given first-of-month date (YYYY-MM-01). */
function shiftMonth(first: string, n: number): string {
  const total = Number(first.slice(0, 4)) * 12 + Number(first.slice(5, 7)) - 1 + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}-01`;
}
