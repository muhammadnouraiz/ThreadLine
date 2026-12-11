import { Component, computed, inject, input, output, signal } from '@angular/core';
import { ConfirmService } from '../../core/confirm';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { entryDayLabel, formatDay } from '../../core/dates';
import { Entry, Project } from '../../core/models';
import { linesToTasks, tasksToLines } from '../../core/tasks';
import { ApiService, errorMessage } from '../../services/api.service';
import { ProjectBadge } from '../project-badge/project-badge';
import { TaskEditor } from '../task-editor/task-editor';

const SOURCE_LABELS: Record<Entry['source'], string> = {
  MANUAL: 'Manual',
  CLAUDE_CODE: 'Claude Code',
  ANTIGRAVITY: 'Antigravity',
  IMPORT: 'Imported',
};

/**
 * One entry: date, weekday, project, bullets, with inline edit and delete.
 * Saves through the API itself and tells the parent what changed.
 */
@Component({
  selector: 'app-entry-card',
  host: { class: 'block' },
  imports: [ReactiveFormsModule, ProjectBadge, TaskEditor],
  template: `
    <article class="rounded-lg border border-slate-200 bg-white p-4">
      @if (!editing()) {
        <header class="flex flex-wrap items-center gap-2">
          <span class="text-[13px] font-medium text-slate-900">{{ dayLabel() }}</span>
          <app-project-badge [project]="entry().project" />
          @if (entry().source !== 'MANUAL') {
            <span class="text-xs text-slate-400">{{ sourceLabel() }}</span>
          }
          <span class="ml-auto flex gap-1">
            <button type="button" class="btn-ghost" (click)="startEdit()">Edit</button>
            <button type="button" class="btn-ghost text-red-600 hover:bg-red-50" [disabled]="busy()" (click)="remove()">
              Delete
            </button>
          </span>
        </header>



        <ul class="mt-3 list-disc space-y-1 pl-5 text-[13px] text-slate-700">
          @for (task of entry().tasks; track task.id) {
            <li>
              @for (part of highlightParts(task.text); track $index) {
                @if (part.match) {
                  <mark class="rounded-sm bg-yellow-200 px-0.5 text-slate-900">{{ part.text }}</mark>
                } @else {
                  {{ part.text }}
                }
              }
            </li>
          }
        </ul>
      } @else {
        <form [formGroup]="form" (ngSubmit)="save()" class="space-y-3">
          <div class="flex flex-wrap gap-3">
            <label class="flex flex-col text-xs text-slate-600">
              Date
              <input type="date" formControlName="date" class="input mt-1" />
            </label>
            <label class="flex flex-col text-xs text-slate-600">
              Project
              <select formControlName="projectId" class="input mt-1 min-w-48">
                @for (p of projectOptions(); track p.id) {
                  <option [ngValue]="p.id">{{ p.name }}</option>
                }
              </select>
            </label>
          </div>

          <app-task-editor formControlName="tasks" [rows]="Math.max(3, entry().tasks.length + 1)" (submitted)="save()" />

          @if (error()) {
            <p class="text-[13px] text-red-600">{{ error() }}</p>
          }

          <div class="flex gap-2">
            <button type="submit" class="btn-primary" [disabled]="busy()">Save</button>
            <button type="button" class="btn-secondary" (click)="cancelEdit()">Cancel</button>
          </div>
        </form>
      }

      @if (error() && !editing()) {
        <p class="mt-2 text-[13px] text-red-600">{{ error() }}</p>
      }
    </article>
  `,
})
export class EntryCard {
  private readonly api = inject(ApiService);
  private readonly confirmer = inject(ConfirmService);

  readonly entry = input.required<Entry>();
  readonly projects = input<Project[]>([]);
  /** Search text to highlight in the bullets (case-insensitive). */
  readonly highlight = input('');
  readonly changed = output<Entry>();
  readonly deleted = output<number>();

  protected readonly Math = Math;
  protected readonly editing = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly dayLabel = computed(() => entryDayLabel(this.entry().date, this.entry().endDate));
  protected readonly sourceLabel = computed(() => SOURCE_LABELS[this.entry().source]);
  /** Active projects, plus the entry's own project even if it was made inactive. */
  protected readonly projectOptions = computed(() => {
    const current = this.entry().project?.id;
    return this.projects().filter((p) => p.isActive || p.id === current);
  });

  protected readonly form = new FormGroup({
    date: new FormControl('', { nonNullable: true, validators: Validators.required }),
    projectId: new FormControl<number | null>(null),
    tasks: new FormControl('', { nonNullable: true }),
  });

  /** Splits a bullet into plain and matching parts, so matches render as <mark> without innerHTML. */
  protected highlightParts(text: string): { text: string; match: boolean }[] {
    const term = this.highlight().trim();
    if (!term) return [{ text, match: false }];
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return text
      .split(new RegExp(`(${escaped})`, 'gi'))
      .filter((part) => part.length > 0)
      .map((part) => ({ text: part, match: part.toLowerCase() === term.toLowerCase() }));
  }

  protected startEdit(): void {
    const e = this.entry();
    this.form.setValue({ date: e.date, projectId: e.project?.id ?? null, tasks: tasksToLines(e.tasks) });
    this.error.set(null);
    this.editing.set(true);
  }

  protected cancelEdit(): void {
    this.editing.set(false);
    this.error.set(null);
  }

  protected save(): void {
    const { date, projectId, tasks } = this.form.getRawValue();
    const lines = linesToTasks(tasks);
    if (!date) return this.error.set('Pick a date.');
    if (lines.length === 0) return this.error.set('Add at least one task.');
    if (projectId === null) return this.error.set('Pick a project.');

    this.busy.set(true);
    this.api.updateEntry(this.entry().id, { date, projectId, tasks: lines }).subscribe({
      next: (updated) => {
        this.busy.set(false);
        this.editing.set(false);
        this.error.set(null);
        this.changed.emit(updated);
      },
      error: (err) => {
        this.busy.set(false);
        this.error.set(errorMessage(err));
      },
    });
  }


  protected async remove(): Promise<void> {
    const e = this.entry();
    const what = `${formatDay(e.date)}${e.project ? ` · ${e.project.name}` : ''}`;
    const n = e.tasks.length;
    const ok = await this.confirmer.ask({
      title: 'Delete this entry?',
      message: `${what} and its ${n} ${n === 1 ? 'task' : 'tasks'} will be removed. This cannot be undone.`,
      confirmText: 'Delete',
    });
    if (!ok) return;

    this.busy.set(true);
    this.api.deleteEntry(e.id).subscribe({
      next: () => {
        this.deleted.emit(e.id);
      },
      error: (err) => {
        this.busy.set(false);
        this.error.set(errorMessage(err));
      },
    });
  }
}
