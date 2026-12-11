import { Component, OnInit, inject, signal } from '@angular/core';
import { ConfirmService, run } from '../../core/confirm';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Project, ProjectInput } from '../../core/models';
import { ApiService, errorMessage } from '../../services/api.service';

@Component({
  selector: 'app-projects-page',
  imports: [ReactiveFormsModule, RouterLink],
  template: `
    <div class="mb-6 flex flex-wrap items-center gap-3">
      <h1 class="text-[22px] font-semibold tracking-tight">Projects</h1>
      <div class="ml-auto flex items-center gap-2">
        <div class="flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
          <button type="button" class="seg" [class.seg-on]="view() === 'grid'" (click)="setView('grid')" title="Folder view" aria-label="Folder view">
            <svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z" /></svg>
          </button>
          <button type="button" class="seg" [class.seg-on]="view() === 'rows'" (click)="setView('rows')" title="Row view" aria-label="Row view">
            <svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" /></svg>
          </button>
        </div>
        <button type="button" class="btn-primary" (click)="openNew()">
          <svg viewBox="0 0 24 24" class="mr-1.5 h-4 w-4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14" /></svg>
          Add project
        </button>
      </div>
    </div>

    @if (loadError()) {
      <p class="card mb-6 text-[13px] text-red-600">{{ loadError() }}</p>
    }

    @if (formOpen()) {
    <section class="card mb-8" id="project-form">
      <h2 class="mb-3 text-[13px] font-semibold text-slate-700">
        {{ editing() ? 'Edit ' + editing()!.name : 'Add a project' }}
      </h2>

      <form [formGroup]="form" (ngSubmit)="save()" class="space-y-4">
        <div class="flex flex-wrap items-end gap-3">
          <label class="flex grow flex-col text-xs text-slate-600">
            Name
            <input type="text" formControlName="name" class="input mt-1" placeholder="Hive Learning" maxlength="100" />
          </label>
          @if (editing()) {
            <label class="flex items-center gap-2 pb-2 text-[13px] text-slate-700">
              <input type="checkbox" formControlName="isActive" class="h-4 w-4 rounded border-slate-300" />
              Active
            </label>
          }
        </div>

        <label class="flex flex-col text-xs text-slate-600">
          Summary (printed in the Word report; optional)
          <textarea formControlName="summary" rows="3" class="input mt-1" placeholder="What this project is and what you did on it."></textarea>
        </label>

        <label class="flex flex-col text-xs text-slate-600">
          Folder rules (one keyword per line; a folder path containing it belongs to this project)
          <textarea formControlName="folderRules" rows="3" class="input mt-1 font-mono" placeholder="hive-learning"></textarea>
        </label>

        @if (formError()) {
          <p class="text-[13px] text-red-600">{{ formError() }}</p>
        }

        <div class="flex gap-2">
          <button type="submit" class="btn-primary" [disabled]="saving()">{{ editing() ? 'Save changes' : 'Add project' }}</button>
          <button type="button" class="btn-secondary" (click)="closeForm()">Cancel</button>
        </div>
      </form>
    </section>
    }

    @if (!loaded()) {
      <div class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5" aria-busy="true" aria-label="Loading">
        @for (i of [1, 2, 3, 4, 5]; track i) {
          <div class="flex flex-col items-center gap-2 px-3 py-4">
            <div class="skeleton h-12 w-14 rounded-lg"></div>
            <div class="skeleton h-3.5 w-24"></div>
          </div>
        }
      </div>
    } @else if (projects().length === 0 && !loadError()) {
      <p class="text-[13px] text-slate-500">No projects yet.</p>
    } @else {
      @if (view() === 'grid') {
      <div class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        @for (p of projects(); track p.id) {
          <div class="group relative" [class.opacity-60]="!p.isActive">
            <a
              [routerLink]="['/projects', p.id]"
              class="flex flex-col items-center gap-2 rounded-xl border border-transparent px-3 py-4 text-center transition hover:border-slate-200 hover:bg-white hover:shadow-sm"
              [title]="'Open ' + p.name"
            >
              <svg viewBox="0 0 24 24" class="h-14 w-14 drop-shadow-sm transition-transform duration-200 group-hover:-translate-y-0.5" [attr.fill]="p.color">
                <path d="M3 6.5A2.5 2.5 0 0 1 5.5 4h4.1a2 2 0 0 1 1.4.6L12.6 6H18.5A2.5 2.5 0 0 1 21 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z" />
                <path d="M3 9h18v8.5a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z" fill="#fff" fill-opacity=".18" />
              </svg>
              <span class="line-clamp-2 text-[13px] font-medium leading-snug text-slate-700">{{ p.name }}</span>
            </a>
            <span class="absolute right-1.5 top-1.5 flex gap-0.5 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
              <button type="button" class="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700" title="Edit" (click)="edit(p)">
                <svg viewBox="0 0 24 24" class="h-3.5 w-3.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" /></svg>
              </button>
              <button type="button" class="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600" title="Delete" (click)="remove(p)">
                <svg viewBox="0 0 24 24" class="h-3.5 w-3.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" /></svg>
              </button>
            </span>
            @if (rowError()?.id === p.id) {
              <p class="mt-1 text-center text-[12px] text-red-600">{{ rowError()!.message }}</p>
            }
          </div>
        }
      </div>
      } @else {
      <ul class="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
        @for (p of projects(); track p.id) {
          <li class="group flex items-center gap-3 px-4 py-2.5 transition hover:bg-slate-50" [class.opacity-60]="!p.isActive">
            <a [routerLink]="['/projects', p.id]" class="flex min-w-0 flex-1 items-center gap-3" [title]="'Open ' + p.name">
              <svg viewBox="0 0 24 24" class="h-7 w-7 shrink-0" [attr.fill]="p.color">
                <path d="M3 6.5A2.5 2.5 0 0 1 5.5 4h4.1a2 2 0 0 1 1.4.6L12.6 6H18.5A2.5 2.5 0 0 1 21 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z" />
                <path d="M3 9h18v8.5a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z" fill="#fff" fill-opacity=".18" />
              </svg>
              <span class="truncate text-[13.5px] font-medium text-slate-700">{{ p.name }}</span>
              @if (!p.isActive) {
                <span class="text-[11px] text-slate-400">Inactive</span>
              }
            </a>
            <span class="text-[12px] tabular-nums text-slate-400">{{ p.entryCount }} {{ p.entryCount === 1 ? 'entry' : 'entries' }}</span>
            <span class="flex gap-0.5">
              <button type="button" class="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700" title="Edit" (click)="edit(p)">
                <svg viewBox="0 0 24 24" class="h-3.5 w-3.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" /></svg>
              </button>
              <button type="button" class="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600" title="Delete" (click)="remove(p)">
                <svg viewBox="0 0 24 24" class="h-3.5 w-3.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" /></svg>
              </button>
            </span>
            @if (rowError()?.id === p.id) {
              <span class="text-[12px] text-red-600">{{ rowError()!.message }}</span>
            }
          </li>
        }
      </ul>
      }
    }
  `,
})
export class ProjectsPage implements OnInit {
  private readonly api = inject(ApiService);
  private readonly confirmer = inject(ConfirmService);

  protected readonly projects = signal<Project[]>([]);
  protected readonly loaded = signal(false);
  protected readonly loadError = signal<string | null>(null);
  protected readonly editing = signal<Project | null>(null);
  protected readonly formOpen = signal(false);
  protected readonly view = signal<'grid' | 'rows'>(localStorage.getItem('projects-view') === 'rows' ? 'rows' : 'grid');
  protected readonly saving = signal(false);
  protected readonly formError = signal<string | null>(null);
  protected readonly rowError = signal<{ id: number; message: string } | null>(null);

  protected readonly form = new FormGroup({
    name: new FormControl('', { nonNullable: true }),
    summary: new FormControl('', { nonNullable: true }),
    isActive: new FormControl(true, { nonNullable: true }),
    folderRules: new FormControl('', { nonNullable: true }),
  });

  ngOnInit(): void {
    this.api.listProjects().subscribe({
      next: (projects) => {
        this.projects.set(projects);
        this.loaded.set(true);
        this.resetForm();
      },
      error: (err) => {
        this.loaded.set(true);
        this.loadError.set(errorMessage(err));
      },
    });
  }

  protected setView(v: 'grid' | 'rows'): void {
    this.view.set(v);
    localStorage.setItem('projects-view', v);
  }

  protected openNew(): void {
    this.resetForm();
    this.formOpen.set(true);
  }

  protected closeForm(): void {
    this.resetForm();
    this.formOpen.set(false);
  }

  protected edit(p: Project): void {
    this.editing.set(p);
    this.formOpen.set(true);
    this.formError.set(null);
    this.form.setValue({
      name: p.name,
      summary: p.summary ?? '',
      isActive: p.isActive,
      folderRules: p.folderRules.join('\n'),
    });
    setTimeout(() => document.getElementById('project-form')?.scrollIntoView({ behavior: 'smooth' }));
  }

  protected resetForm(): void {
    this.editing.set(null);
    this.formError.set(null);
    this.form.reset({ name: '', summary: '', isActive: true, folderRules: '' });
  }

  protected save(): void {
    const v = this.form.getRawValue();
    const name = v.name.trim();
    if (!name) return this.formError.set('Give the project a name.');

    const current = this.editing();
    const input: ProjectInput = {
      name,
      summary: v.summary.trim() || null,
      folderRules: v.folderRules
        .split(/\r?\n/)
        .map((k) => k.trim())
        .filter(Boolean),
    };
    if (current) input.isActive = v.isActive;

    this.saving.set(true);
    this.formError.set(null);
    const request = current ? this.api.updateProject(current.id, input) : this.api.createProject(input);
    request.subscribe({
      next: (saved) => {
        this.saving.set(false);
        this.projects.update((list) =>
          current ? list.map((p) => (p.id === saved.id ? saved : p)) : [...list, saved],
        );
        this.closeForm();
      },
      error: (err) => {
        this.saving.set(false);
        this.formError.set(errorMessage(err));
      },
    });
  }

  protected async remove(p: Project): Promise<void> {
    const n = p.entryCount;
    const ok = await this.confirmer.ask({
      title: `Delete ${p.name}?`,
      message: n
        ? `The project and all ${n} of its ${n === 1 ? 'entry' : 'entries'} (with their tasks) will be permanently deleted. This cannot be undone.`
        : 'The project and its folder rules will be permanently deleted. This cannot be undone.',
      confirmText: 'Delete project',
      withPassword: (password) => run(this.api.deleteProject(p.id, password)),
    });
    if (!ok) return;
    this.rowError.set(null);
    this.projects.update((list) => list.filter((x) => x.id !== p.id));
    if (this.editing()?.id === p.id) this.closeForm();
  }

}
