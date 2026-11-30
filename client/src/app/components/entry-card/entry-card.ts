import { Component, computed, inject, input, output, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { entryDayLabel, formatDay } from '../../core/dates';
import { Entry, Project } from '../../core/models';
import { linesToTasks, tasksToLines } from '../../core/tasks';
import { ApiService, errorMessage } from '../../services/api.service';
import { DraftCountService } from '../../services/draft-count.service';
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
  imports: [ReactiveFormsModule, ProjectBadge, TaskEditor],
  template: `
    <article class="rounded-lg border border-gray-200 bg-white p-4">
      @if (!editing()) {
        <header class="flex flex-wrap items-center gap-2">
          <span class="text-sm font-medium text-gray-900">{{ dayLabel() }}</span>
          <app-project-badge [project]="entry().project" />
          @if (entry().status === 'DRAFT') {
            <span class="rounded bg-gray-100 px-2 py-0.5 text-xs text-gray-600">Draft</span>
          }
          @if (entry().source !== 'MANUAL') {
            <span class="text-xs text-gray-400">{{ sourceLabel() }}</span>
          }
          <span class="ml-auto flex gap-1">
            @if (approvable() && entry().status === 'DRAFT') {
              <button
                type="button"
                class="btn-primary px-2.5 py-1 text-xs"
                [disabled]="busy() || !entry().project"
                [title]="entry().project ? 'Approve this entry' : 'Pick a project first'"
                (click)="approve()"
              >
                Approve
              </button>
            }
            <button type="button" class="btn-ghost" (click)="startEdit()">Edit</button>
            <button type="button" class="btn-ghost text-red-600 hover:bg-red-50" [disabled]="busy()" (click)="remove()">
              Delete
            </button>
          </span>
        </header>

        @if (entry().status === 'DRAFT' && (entry().folder || entry().branch)) {
          <p class="mt-1 font-mono text-xs text-gray-400">{{ whereLabel() }}</p>
        }

        @if (approvable() && !entry().project) {
          <label class="mt-3 flex flex-wrap items-center gap-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
            No folder rule matched. Which project is this?
            <select class="input py-1" [disabled]="busy()" (change)="pickProject($event)">
              <option value="" selected disabled>Choose a project</option>
              @for (p of projectOptions(); track p.id) {
                <option [value]="p.id">{{ p.name }}</option>
              }
            </select>
          </label>
        }

        <ul class="mt-3 list-disc space-y-1 pl-5 text-sm text-gray-700">
          @for (task of entry().tasks; track task.id) {
            <li>
              @for (part of highlightParts(task.text); track $index) {
                @if (part.match) {
                  <mark class="rounded-sm bg-yellow-200 px-0.5 text-gray-900">{{ part.text }}</mark>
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
            <label class="flex flex-col text-xs text-gray-600">
              Date
              <input type="date" formControlName="date" class="input mt-1" />
            </label>
            <label class="flex flex-col text-xs text-gray-600">
              Project
              <select formControlName="projectId" class="input mt-1 min-w-48">
                @if (entry().status === 'DRAFT') {
                  <option [ngValue]="null">No project</option>
                }
                @for (p of projectOptions(); track p.id) {
                  <option [ngValue]="p.id">{{ p.name }}</option>
                }
              </select>
            </label>
          </div>

          <app-task-editor formControlName="tasks" [rows]="Math.max(3, entry().tasks.length + 1)" (submitted)="save()" />

          @if (error()) {
            <p class="text-sm text-red-600">{{ error() }}</p>
          }

          <div class="flex gap-2">
            <button type="submit" class="btn-primary" [disabled]="busy()">Save</button>
            <button type="button" class="btn-secondary" (click)="cancelEdit()">Cancel</button>
          </div>
        </form>
      }

      @if (error() && !editing()) {
        <p class="mt-2 text-sm text-red-600">{{ error() }}</p>
      }
    </article>
  `,
})
export class EntryCard {
  private readonly api = inject(ApiService);
  private readonly drafts = inject(DraftCountService);

  readonly entry = input.required<Entry>();
  readonly projects = input<Project[]>([]);
  /** Inbox mode: shows Approve and a quick project picker for drafts. */
  readonly approvable = input(false);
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
  /** "d:/work/hive-learning · dev" for drafts sent by Claude Code. */
  protected readonly whereLabel = computed(() =>
    [this.entry().folder, this.entry().branch].filter(Boolean).join(' · '),
  );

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
    if (projectId === null && this.entry().status === 'APPROVED') return this.error.set('Pick a project.');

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

  protected approve(): void {
    this.busy.set(true);
    this.error.set(null);
    this.api.approveEntry(this.entry().id).subscribe({
      next: (updated) => {
        this.busy.set(false);
        this.drafts.refresh();
        this.changed.emit(updated);
      },
      error: (err) => {
        this.busy.set(false);
        this.error.set(errorMessage(err));
      },
    });
  }

  protected pickProject(event: Event): void {
    const projectId = Number((event.target as HTMLSelectElement).value);
    if (!projectId) return;
    this.busy.set(true);
    this.error.set(null);
    this.api.updateEntry(this.entry().id, { projectId }).subscribe({
      next: (updated) => {
        this.busy.set(false);
        this.changed.emit(updated);
      },
      error: (err) => {
        this.busy.set(false);
        this.error.set(errorMessage(err));
      },
    });
  }

  protected remove(): void {
    const e = this.entry();
    const what = `${formatDay(e.date)}${e.project ? ` · ${e.project.name}` : ''}`;
    if (!confirm(`Delete the entry for ${what} and its ${e.tasks.length} tasks?`)) return;

    this.busy.set(true);
    this.api.deleteEntry(e.id).subscribe({
      next: () => {
        if (e.status === 'DRAFT') this.drafts.refresh();
        this.deleted.emit(e.id);
      },
      error: (err) => {
        this.busy.set(false);
        this.error.set(errorMessage(err));
      },
    });
  }
}
