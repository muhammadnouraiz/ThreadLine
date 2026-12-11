import { DatePipe } from '@angular/common';
import { ConfirmService } from '../../core/confirm';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { entryDayLabel } from '../../core/dates';
import { ImportBatch, ImportPreview, ImportResult } from '../../core/models';
import { ApiService, errorMessage } from '../../services/api.service';

const MAX_BYTES = 4 * 1024 * 1024;

/** Upload a .docx report or JSON backup, check the preview, confirm; undo past imports. */
@Component({
  selector: 'app-import-page',
  imports: [DatePipe, RouterLink],
  template: `
    <h1 class="mb-1 text-[22px] font-semibold tracking-tight">Import</h1>
    <p class="mb-6 text-[13px] text-slate-500">
      Upload your Word report (.docx) or a Threadline JSON backup. Nothing is saved until you confirm.
    </p>

    <section class="card mb-6">
      <div class="flex flex-wrap items-center gap-3">
        <input
          #fileInput
          type="file"
          accept=".docx,.json"
          class="text-[13px] file:mr-3 file:rounded-md file:border-0 file:bg-violet-50 file:px-3 file:py-1.5 file:text-[13px] file:font-medium file:text-violet-700 hover:file:bg-violet-100"
          (change)="onFile(fileInput)"
        />
        @if (reading()) {
          <span class="text-[13px] text-slate-500">Reading the file…</span>
        }
      </div>
      <p class="mt-2 text-xs text-slate-500">.docx or .json, up to 4 MB.</p>
      @if (error()) {
        <p class="mt-3 text-[13px] text-red-600">{{ error() }}</p>
      }
    </section>

    @if (result(); as r) {
      <section class="card mb-6 border-green-200 bg-green-50">
        <p class="text-[13px] text-green-800">
          Imported {{ r.created }} {{ r.created === 1 ? 'entry' : 'entries' }}
          @if (r.skipped) {
            ({{ r.skipped }} duplicates skipped)
          }
          @if (r.projectsCreated) {
            and created {{ r.projectsCreated }} {{ r.projectsCreated === 1 ? 'project' : 'projects' }}
          }.
          <a routerLink="/log" class="font-medium underline">See them on the Log</a>
        </p>
      </section>
    }

    @if (preview(); as p) {
      <section class="card mb-6">
        <h2 class="mb-3 text-[13px] font-semibold text-slate-700">Preview · {{ p.fileName }}</h2>

        <dl class="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
          @for (stat of stats(); track stat.label) {
            <div class="rounded-md bg-slate-50 px-3 py-2">
              <dt class="text-xs text-slate-500">{{ stat.label }}</dt>
              <dd class="text-lg font-semibold" [class.text-amber-700]="stat.warn && stat.value > 0">{{ stat.value }}</dd>
            </div>
          }
        </dl>

        <div class="mb-4">
          <h3 class="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Projects</h3>
          <ul class="space-y-1 text-[13px]">
            @for (project of p.projects; track project.name) {
              <li>
                {{ project.name }}
                <span class="text-slate-500">· {{ project.entryCount }} {{ project.entryCount === 1 ? 'entry' : 'entries' }}</span>
                @if (project.isNew) {
                  <span class="ml-1 rounded bg-violet-50 px-1.5 py-0.5 text-xs text-violet-700">new project</span>
                }
                @if (project.summary) {
                  <span class="ml-1 text-xs text-slate-400">has summary</span>
                }
              </li>
            }
          </ul>
        </div>

        @if (p.warnings.length) {
          <div class="mb-4 rounded-md border border-amber-200 bg-amber-50 p-3">
            <h3 class="mb-1 text-xs font-semibold uppercase tracking-wide text-amber-800">Check these</h3>
            <ul class="list-disc space-y-0.5 pl-5 text-[13px] text-amber-900">
              @for (w of p.warnings; track $index) {
                <li>{{ w }}</li>
              }
            </ul>
          </div>
        }

        <div class="max-h-96 overflow-auto rounded-md border border-slate-200">
          <table class="w-full text-left text-[13px]">
            <thead class="sticky top-0 bg-slate-50 text-xs text-slate-500">
              <tr>
                <th class="px-3 py-2 font-medium">Day</th>
                <th class="px-3 py-2 font-medium">Project</th>
                <th class="px-3 py-2 font-medium">Tasks</th>
                <th class="px-3 py-2 font-medium">First task</th>
                <th class="px-3 py-2 font-medium"></th>
              </tr>
            </thead>
            <tbody>
              @for (e of p.entries; track $index) {
                <tr class="border-t border-slate-100 align-top" [class.text-slate-400]="e.duplicate">
                  <td class="whitespace-nowrap px-3 py-2">{{ dayLabel(e.date, e.endDate ?? null) }}</td>
                  <td class="whitespace-nowrap px-3 py-2">{{ e.project ?? 'No project' }}</td>
                  <td class="px-3 py-2">{{ e.tasks.length }}</td>
                  <td class="px-3 py-2">{{ e.tasks[0] }}</td>
                  <td class="whitespace-nowrap px-3 py-2 text-xs">
                    @if (e.duplicate) {
                      duplicate
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>

        <div class="mt-4 flex flex-wrap items-center gap-2">
          <button type="button" class="btn-primary" [disabled]="saving() || p.counts.new === 0" (click)="confirm()">
            {{ p.counts.new === 0 ? 'Nothing new to import' : 'Import ' + p.counts.new + (p.counts.new === 1 ? ' entry' : ' entries') }}
          </button>
          <button type="button" class="btn-secondary" [disabled]="saving()" (click)="clear(fileInput)">Cancel</button>
          @if (saving()) {
            <span class="text-[13px] text-slate-500">Saving…</span>
          }
        </div>
      </section>
    }

    <h2 class="mb-3 text-[13px] font-semibold text-slate-700">Past imports</h2>
    @if (batchError()) {
      <p class="text-[13px] text-red-600">{{ batchError() }}</p>
    } @else if (batches().length === 0) {
      <p class="text-[13px] text-slate-500">No imports yet.</p>
    } @else {
      <div class="space-y-2">
        @for (b of batches(); track b.id) {
          <div class="card flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
            <span class="text-[13px] font-medium">{{ b.fileName }}</span>
            <span class="text-xs text-slate-500">{{ b.uploadedAt | date: 'd MMM y, HH:mm' }}</span>
            <span class="text-xs text-slate-500">
              {{ b.createdCount }} imported · {{ b.skippedCount }} skipped · {{ b.remainingEntries }} still present
            </span>
            <button type="button" class="btn-ghost ml-auto text-red-600 hover:bg-red-50" [disabled]="undoing() === b.id" (click)="undo(b)">
              Undo
            </button>
          </div>
        }
      </div>
    }
  `,
})
export class ImportPage implements OnInit {
  private readonly api = inject(ApiService);
  private readonly confirmer = inject(ConfirmService);

  protected readonly preview = signal<ImportPreview | null>(null);
  protected readonly result = signal<ImportResult | null>(null);
  protected readonly batches = signal<ImportBatch[]>([]);
  protected readonly reading = signal(false);
  protected readonly saving = signal(false);
  protected readonly undoing = signal<number | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly batchError = signal<string | null>(null);

  protected readonly dayLabel = entryDayLabel;

  protected readonly stats = computed(() => {
    const c = this.preview()?.counts;
    if (!c) return [];
    return [
      { label: 'Entries', value: c.entries, warn: false },
      { label: 'New', value: c.new, warn: false },
      { label: 'Duplicates', value: c.duplicates, warn: true },
      { label: 'Projects', value: c.projects, warn: false },
      { label: 'New projects', value: c.newProjects, warn: false },
    ];
  });

  ngOnInit(): void {
    this.loadBatches();
  }

  protected onFile(input: HTMLInputElement): void {
    const file = input.files?.[0];
    this.preview.set(null);
    this.result.set(null);
    this.error.set(null);
    if (!file) return;

    if (!/\.(docx|json)$/i.test(file.name)) return this.error.set('Choose a .docx or .json file.');
    if (file.size > MAX_BYTES) return this.error.set('The file is larger than 4 MB.');

    this.reading.set(true);
    this.api.previewImport(file).subscribe({
      next: (preview) => {
        this.reading.set(false);
        this.preview.set(preview);
      },
      error: (err) => {
        this.reading.set(false);
        this.error.set(errorMessage(err));
        input.value = '';
      },
    });
  }

  protected confirm(): void {
    const preview = this.preview();
    if (!preview) return;
    this.saving.set(true);
    this.error.set(null);
    this.api.confirmImport(preview).subscribe({
      next: (result) => {
        this.saving.set(false);
        this.preview.set(null);
        this.result.set(result);
        this.loadBatches();
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(errorMessage(err));
      },
    });
  }

  protected clear(input: HTMLInputElement): void {
    input.value = '';
    this.preview.set(null);
    this.error.set(null);
  }

  protected async undo(batch: ImportBatch): Promise<void> {
    const n = batch.remainingEntries;
    const ok = await this.confirmer.ask({
      title: `Undo the import of ${batch.fileName}?`,
      message: `This deletes its ${n} ${n === 1 ? 'entry' : 'entries'}, including any edits you made to them after importing. Projects it created are kept.`,
      confirmText: 'Undo import',
    });
    if (!ok) return;

    this.undoing.set(batch.id);
    this.api.undoImport(batch.id).subscribe({
      next: () => {
        this.undoing.set(null);
        this.result.set(null);
        this.loadBatches();
      },
      error: (err) => {
        this.undoing.set(null);
        this.batchError.set(errorMessage(err));
      },
    });
  }

  private loadBatches(): void {
    this.api.listImportBatches().subscribe({
      next: (batches) => {
        this.batchError.set(null);
        this.batches.set(batches);
      },
      error: (err) => this.batchError.set(errorMessage(err)),
    });
  }
}
