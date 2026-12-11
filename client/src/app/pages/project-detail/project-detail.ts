import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { EntryCard } from '../../components/entry-card/entry-card';
import { WeekGroup } from '../../components/week-group/week-group';
import { formatDay, weekStart } from '../../core/dates';
import { Entry, Project } from '../../core/models';
import { Reveal } from '../../core/motion';
import { ApiService, errorMessage } from '../../services/api.service';

/** One project: its name, description, a few totals, then its work log by week. */
@Component({
  selector: 'app-project-detail',
  imports: [RouterLink, EntryCard, WeekGroup, Reveal],
  template: `
    <a routerLink="/projects" class="mb-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-slate-500 transition hover:text-slate-800">
      <svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6" /></svg>
      All projects
    </a>

    @if (loadError()) {
      <p class="card text-[13px] text-red-600">{{ loadError() }}</p>
    } @else if (!project()) {
      <div class="space-y-4">
        <div class="skeleton h-16 w-80 rounded-xl"></div>
        <div class="skeleton h-24 rounded-xl"></div>
        <div class="skeleton h-40 rounded-xl"></div>
      </div>
    } @else {
      @let p = project()!;
      <!-- Heading -->
      <header appReveal="0" class="flex items-start gap-4">
        <svg viewBox="0 0 24 24" class="h-14 w-14 shrink-0 drop-shadow-sm" [attr.fill]="p.color">
          <path d="M3 6.5A2.5 2.5 0 0 1 5.5 4h4.1a2 2 0 0 1 1.4.6L12.6 6H18.5A2.5 2.5 0 0 1 21 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z" />
          <path d="M3 9h18v8.5a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z" fill="#fff" fill-opacity=".18" />
        </svg>
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-2">
            <h1 class="text-[22px] font-semibold tracking-tight">{{ p.name }}</h1>
            @if (!p.isActive) {
              <span class="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500">Inactive</span>
            }
          </div>
          <p class="mt-0.5 text-[13px] text-slate-500">
            {{ entries().length }} {{ entries().length === 1 ? 'entry' : 'entries' }} · {{ taskCount() }} tasks
            @if (range(); as r) {
              · {{ r }}
            }
          </p>
        </div>
      </header>

      <!-- Description -->
      <section appReveal="1" class="card mt-5">
        <h2 class="tile-label mb-2">Description</h2>
        @if (summaryLines().length) {
          <ul class="space-y-1.5 text-[13px] leading-relaxed text-slate-700">
            @for (line of summaryLines(); track $index) {
              <li class="flex gap-2">
                <span class="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full" [style.background-color]="p.color"></span>
                {{ line }}
              </li>
            }
          </ul>
        } @else {
          <p class="text-[13px] text-slate-400">
            No description yet. Add one from the <a routerLink="/projects" class="font-medium text-violet-600 hover:underline">Projects</a> page (Edit).
          </p>
        }
        @if (p.folderRules.length) {
          <div class="mt-3 flex flex-wrap gap-1.5 border-t border-slate-100 pt-3">
            @for (rule of p.folderRules; track rule) {
              <span class="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11.5px] text-slate-600">{{ rule }}</span>
            }
          </div>
        }
      </section>

      <!-- Work log -->
      <h2 appReveal="2" class="mb-3 mt-7 text-[15px] font-semibold">Work log</h2>
      @if (!loaded()) {
        <div class="skeleton h-32 rounded-xl"></div>
      } @else if (entries().length === 0) {
        <p class="card text-center text-[13px] text-slate-400">
          No work logged for {{ p.name }} yet. <a routerLink="/today" class="font-medium text-violet-600 hover:underline">Log work</a>
        </p>
      } @else {
        @for (week of weeks(); track week.monday; let i = $index) {
          <div [appReveal]="3 + i">
            <app-week-group [monday]="week.monday" [count]="week.entries.length">
              @for (entry of week.entries; track entry.id) {
                <app-entry-card [entry]="entry" [projects]="projects()" (changed)="onChanged($event)" (deleted)="onDeleted($event)" />
              }
            </app-week-group>
          </div>
        }
      }
    }
  `,
})
export class ProjectDetailPage {
  private readonly api = inject(ApiService);
  private readonly title = inject(Title);

  /** Route parameter (component input binding). */
  readonly id = input.required<string>();

  protected readonly project = signal<Project | null>(null);
  protected readonly projects = signal<Project[]>([]);
  protected readonly entries = signal<Entry[]>([]);
  protected readonly loaded = signal(false);
  protected readonly loadError = signal<string | null>(null);

  constructor() {
    effect(() => {
      const id = Number(this.id());
      this.project.set(null);
      this.loaded.set(false);
      this.loadError.set(null);
      if (!Number.isInteger(id) || id <= 0) {
        this.loadError.set('That project does not exist.');
        return;
      }
      forkJoin({
        projects: this.api.listProjects(),
        entries: this.api.listEntries({ status: 'APPROVED', project: id }),
      }).subscribe({
        next: ({ projects, entries }) => {
          const p = projects.find((x) => x.id === id);
          if (!p) {
            this.loadError.set('That project does not exist. It may have been deleted.');
            return;
          }
          this.projects.set(projects);
          this.project.set(p);
          this.entries.set(sortEntries(entries));
          this.loaded.set(true);
          this.title.setTitle(`${p.name} · Threadline`);
        },
        error: (err) => this.loadError.set(errorMessage(err)),
      });
    });
  }

  protected readonly summaryLines = computed(() =>
    (this.project()?.summary ?? '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean),
  );

  protected readonly taskCount = computed(() => this.entries().reduce((n, e) => n + e.tasks.length, 0));

  /** "02 Sep 2026 – 10 Dec 2026", or null with no entries. */
  protected readonly range = computed(() => {
    const list = this.entries();
    if (!list.length) return null;
    const first = list[list.length - 1].date;
    const last = list[0].date;
    return first === last ? formatDay(first) : `${formatDay(first)} – ${formatDay(last)}`;
  });

  protected readonly weeks = computed(() => {
    const byWeek = new Map<string, Entry[]>();
    for (const e of this.entries()) {
      const monday = weekStart(e.date);
      byWeek.set(monday, [...(byWeek.get(monday) ?? []), e]);
    }
    return [...byWeek.entries()].sort(([a], [b]) => (a < b ? 1 : -1)).map(([monday, entries]) => ({ monday, entries }));
  });

  protected onChanged(updated: Entry): void {
    // Moved to another project: it no longer belongs on this page.
    if (updated.project?.id !== this.project()?.id) return this.onDeleted(updated.id);
    this.entries.update((list) => sortEntries(list.map((e) => (e.id === updated.id ? updated : e))));
  }

  protected onDeleted(id: number): void {
    this.entries.update((list) => list.filter((e) => e.id !== id));
  }
}

function sortEntries(list: Entry[]): Entry[] {
  return [...list].sort((a, b) => (a.date === b.date ? b.createdAt.localeCompare(a.createdAt) : a.date < b.date ? 1 : -1));
}
