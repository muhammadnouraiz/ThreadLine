import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { EntryCard } from '../../components/entry-card/entry-card';
import { TaskEditor } from '../../components/task-editor/task-editor';
import { formatDay, today, weekday } from '../../core/dates';
import { Entry, Project } from '../../core/models';
import { linesToTasks } from '../../core/tasks';
import { ApiService, errorMessage } from '../../services/api.service';

const LAST_PROJECT_KEY = 'threadline.lastProjectId';

function readLastProject(): number | null {
  try {
    const value = Number(localStorage.getItem(LAST_PROJECT_KEY));
    return Number.isInteger(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

function saveLastProject(id: number): void {
  try {
    localStorage.setItem(LAST_PROJECT_KEY, String(id));
  } catch {
    // Storage unavailable; the form simply won't remember the project.
  }
}

@Component({
  selector: 'app-today-page',
  imports: [ReactiveFormsModule, RouterLink, EntryCard, TaskEditor],
  template: `
    <div class="mb-6 flex flex-wrap items-baseline justify-between gap-2">
      <div>
        <h1 class="text-[22px] font-semibold tracking-tight">Today</h1>
        <p class="text-[13px] text-slate-500">{{ todayLabel }}</p>
      </div>
    </div>

    @if (loadError()) {
      <p class="card mb-6 text-[13px] text-red-600">{{ loadError() }}</p>
    }

    <section class="card mb-8">
      <h2 class="mb-3 text-[13px] font-semibold text-slate-700">Add work</h2>

      @if (loaded() && activeProjects().length === 0) {
        <p class="text-[13px] text-slate-600">
          Add a project first on the <a routerLink="/projects" class="font-medium text-violet-600 hover:underline">Projects</a> page.
        </p>
      } @else {
        <form [formGroup]="form" (ngSubmit)="add()" class="space-y-3">
          <div class="flex flex-wrap gap-3">
            <label class="flex flex-col text-xs text-slate-600">
              Date
              <input type="date" formControlName="date" class="input mt-1" />
            </label>
            <label class="flex flex-col text-xs text-slate-600">
              Project
              <select formControlName="projectId" class="input mt-1 min-w-56">
                <option [ngValue]="null" disabled>Choose a project</option>
                @for (p of activeProjects(); track p.id) {
                  <option [ngValue]="p.id">{{ p.name }}</option>
                }
              </select>
            </label>
          </div>

          <app-task-editor formControlName="tasks" (submitted)="add()" />

          @if (formError()) {
            <p class="text-[13px] text-red-600">{{ formError() }}</p>
          }
          @if (notice()) {
            <p class="text-[13px] text-green-700">{{ notice() }}</p>
          }

          <button type="submit" class="btn-primary" [disabled]="saving()">Add entry</button>
        </form>
      }
    </section>

    <h2 class="mb-3 text-[13px] font-semibold text-slate-700">Logged today</h2>
    @if (!loaded()) {
      <div class="space-y-3" aria-busy="true" aria-label="Loading">
        @for (i of [1, 2]; track i) {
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
    } @else if (entries().length === 0) {
      <p class="text-[13px] text-slate-500">Nothing logged for today yet.</p>
    } @else {
      <div class="space-y-3">
        @for (entry of entries(); track entry.id) {
          <app-entry-card [entry]="entry" [projects]="projects()" (changed)="onChanged($event)" (deleted)="onDeleted($event)" />
        }
      </div>
    }
  `,
})
export class TodayPage implements OnInit {
  private readonly api = inject(ApiService);

  private readonly day = today();
  protected readonly todayLabel = `${formatDay(this.day)} • ${weekday(this.day)}`;

  protected readonly projects = signal<Project[]>([]);
  protected readonly entries = signal<Entry[]>([]);
  protected readonly loaded = signal(false);
  protected readonly loadError = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly formError = signal<string | null>(null);
  protected readonly notice = signal<string | null>(null);

  protected readonly activeProjects = computed(() => this.projects().filter((p) => p.isActive));

  protected readonly form = new FormGroup({
    date: new FormControl(this.day, { nonNullable: true, validators: Validators.required }),
    projectId: new FormControl<number | null>(null),
    tasks: new FormControl('', { nonNullable: true }),
  });

  ngOnInit(): void {
    forkJoin({
      projects: this.api.listProjects(),
      entries: this.api.listEntries({ from: this.day, to: this.day }),
    }).subscribe({
      next: ({ projects, entries }) => {
        this.projects.set(projects);
        this.entries.set(entries);
        this.loaded.set(true);

        // Preselect the last project used, if it is still active.
        const last = readLastProject();
        if (last && projects.some((p) => p.id === last && p.isActive)) {
          this.form.controls.projectId.setValue(last);
        }
      },
      error: (err) => {
        this.loaded.set(true);
        this.loadError.set(errorMessage(err));
      },
    });
  }

  protected add(): void {
    if (this.saving()) return;
    const { date, projectId, tasks } = this.form.getRawValue();
    const lines = linesToTasks(tasks);
    this.notice.set(null);
    if (!date) return this.formError.set('Pick a date.');
    if (projectId === null) return this.formError.set('Choose a project.');
    if (lines.length === 0) return this.formError.set('Write at least one task.');

    this.saving.set(true);
    this.formError.set(null);
    this.api.createEntry({ date, projectId, tasks: lines }).subscribe({
      next: (entry) => {
        this.saving.set(false);
        saveLastProject(projectId);
        this.form.controls.tasks.reset('');
        if (entry.date === this.day) {
          this.entries.update((list) => [entry, ...list]);
          this.notice.set(`Added ${lines.length} ${lines.length === 1 ? 'task' : 'tasks'}.`);
        } else {
          this.notice.set(`Added to ${formatDay(entry.date)}. It's on the Log page.`);
        }
      },
      error: (err) => {
        this.saving.set(false);
        this.formError.set(errorMessage(err));
      },
    });
  }

  protected onChanged(updated: Entry): void {
    // An entry moved to another day no longer belongs on Today.
    this.entries.update((list) =>
      updated.date === this.day ? list.map((e) => (e.id === updated.id ? updated : e)) : list.filter((e) => e.id !== updated.id),
    );
  }

  protected onDeleted(id: number): void {
    this.entries.update((list) => list.filter((e) => e.id !== id));
  }
}
