import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ProjectBadge } from '../../components/project-badge/project-badge';
import { Project, ProjectInput } from '../../core/models';
import { ApiService, errorMessage } from '../../services/api.service';

/** Colors offered to new projects in turn, so each starts out distinct. */
const PALETTE = ['#4f46e5', '#0891b2', '#16a34a', '#d97706', '#dc2626', '#9333ea', '#db2777', '#475569'];

@Component({
  selector: 'app-projects-page',
  imports: [ReactiveFormsModule, ProjectBadge],
  template: `
    <h1 class="mb-6 text-2xl font-semibold">Projects</h1>

    @if (loadError()) {
      <p class="card mb-6 text-sm text-red-600">{{ loadError() }}</p>
    }

    <section class="card mb-8" id="project-form">
      <h2 class="mb-3 text-sm font-semibold text-gray-700">
        {{ editing() ? 'Edit ' + editing()!.name : 'Add a project' }}
      </h2>

      <form [formGroup]="form" (ngSubmit)="save()" class="space-y-4">
        <div class="flex flex-wrap items-end gap-3">
          <label class="flex grow flex-col text-xs text-gray-600">
            Name
            <input type="text" formControlName="name" class="input mt-1" placeholder="Hive Learning" maxlength="100" />
          </label>
          <label class="flex flex-col text-xs text-gray-600">
            Color
            <input type="color" formControlName="color" class="mt-1 h-9 w-16 cursor-pointer rounded-md border border-gray-300 bg-white p-1" />
          </label>
          @if (editing()) {
            <label class="flex items-center gap-2 pb-2 text-sm text-gray-700">
              <input type="checkbox" formControlName="isActive" class="h-4 w-4 rounded border-gray-300" />
              Active
            </label>
          }
        </div>

        <label class="flex flex-col text-xs text-gray-600">
          Summary (printed in the Word report; optional)
          <textarea formControlName="summary" rows="3" class="input mt-1" placeholder="What this project is and what you did on it."></textarea>
        </label>

        <label class="flex flex-col text-xs text-gray-600">
          Folder rules (one keyword per line; a folder path containing it belongs to this project)
          <textarea formControlName="folderRules" rows="3" class="input mt-1 font-mono" placeholder="hive-learning"></textarea>
        </label>

        @if (formError()) {
          <p class="text-sm text-red-600">{{ formError() }}</p>
        }

        <div class="flex gap-2">
          <button type="submit" class="btn-primary" [disabled]="saving()">{{ editing() ? 'Save changes' : 'Add project' }}</button>
          @if (editing()) {
            <button type="button" class="btn-secondary" (click)="resetForm()">Cancel</button>
          }
        </div>
      </form>
    </section>

    @if (!loaded()) {
      <p class="text-sm text-gray-500">Loading…</p>
    } @else if (projects().length === 0 && !loadError()) {
      <p class="text-sm text-gray-500">No projects yet.</p>
    } @else {
      <div class="space-y-3">
        @for (p of projects(); track p.id) {
          <article class="card" [class.opacity-60]="!p.isActive">
            <div class="flex flex-wrap items-center gap-2">
              <app-project-badge [project]="p" />
              @if (!p.isActive) {
                <span class="text-xs text-gray-500">Inactive</span>
              }
              <span class="text-xs text-gray-500">{{ p.entryCount }} {{ p.entryCount === 1 ? 'entry' : 'entries' }}</span>
              <span class="ml-auto flex gap-1">
                <button type="button" class="btn-ghost" (click)="edit(p)">Edit</button>
                <button type="button" class="btn-ghost text-red-600 hover:bg-red-50" (click)="remove(p)">Delete</button>
              </span>
            </div>
            @if (p.summary) {
              <p class="mt-2 whitespace-pre-line text-sm text-gray-700">{{ p.summary }}</p>
            }
            @if (p.folderRules.length) {
              <p class="mt-2 flex flex-wrap gap-1">
                @for (rule of p.folderRules; track rule) {
                  <code class="rounded bg-gray-100 px-1.5 py-0.5 text-xs text-gray-700">{{ rule }}</code>
                }
              </p>
            }
            @if (rowError()?.id === p.id) {
              <p class="mt-2 text-sm text-red-600">{{ rowError()!.message }}</p>
            }
          </article>
        }
      </div>
    }
  `,
})
export class ProjectsPage implements OnInit {
  private readonly api = inject(ApiService);

  protected readonly projects = signal<Project[]>([]);
  protected readonly loaded = signal(false);
  protected readonly loadError = signal<string | null>(null);
  protected readonly editing = signal<Project | null>(null);
  protected readonly saving = signal(false);
  protected readonly formError = signal<string | null>(null);
  protected readonly rowError = signal<{ id: number; message: string } | null>(null);

  private readonly nextColor = computed(() => PALETTE[this.projects().length % PALETTE.length]);

  protected readonly form = new FormGroup({
    name: new FormControl('', { nonNullable: true }),
    color: new FormControl(PALETTE[0], { nonNullable: true }),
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

  protected edit(p: Project): void {
    this.editing.set(p);
    this.formError.set(null);
    this.form.setValue({
      name: p.name,
      color: p.color,
      summary: p.summary ?? '',
      isActive: p.isActive,
      folderRules: p.folderRules.join('\n'),
    });
    document.getElementById('project-form')?.scrollIntoView({ behavior: 'smooth' });
  }

  protected resetForm(): void {
    this.editing.set(null);
    this.formError.set(null);
    this.form.reset({ name: '', color: this.nextColor(), summary: '', isActive: true, folderRules: '' });
  }

  protected save(): void {
    const v = this.form.getRawValue();
    const name = v.name.trim();
    if (!name) return this.formError.set('Give the project a name.');

    const input: ProjectInput = {
      name,
      color: v.color,
      summary: v.summary.trim() || null,
      folderRules: v.folderRules
        .split(/\r?\n/)
        .map((k) => k.trim())
        .filter(Boolean),
    };
    const current = this.editing();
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
        this.resetForm();
      },
      error: (err) => {
        this.saving.set(false);
        this.formError.set(errorMessage(err));
      },
    });
  }

  protected remove(p: Project): void {
    if (!confirm(`Delete the project ${p.name}?`)) return;
    this.rowError.set(null);
    this.api.deleteProject(p.id).subscribe({
      next: () => {
        this.projects.update((list) => list.filter((x) => x.id !== p.id));
        if (this.editing()?.id === p.id) this.resetForm();
      },
      error: (err) => this.rowError.set({ id: p.id, message: errorMessage(err) }),
    });
  }
}
