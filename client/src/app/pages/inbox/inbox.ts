import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { forkJoin } from 'rxjs';
import { EntryCard } from '../../components/entry-card/entry-card';
import { Entry, Project } from '../../core/models';
import { ApiService, errorMessage } from '../../services/api.service';
import { DraftCountService } from '../../services/draft-count.service';

/** Drafts from Claude Code (and manual drafts): fix, set a project, approve or delete. */
@Component({
  selector: 'app-inbox-page',
  imports: [EntryCard],
  template: `
    <div class="mb-6 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 class="text-2xl font-semibold">Inbox</h1>
        <p class="text-sm text-gray-500">Drafts sent by /worklog wait here until you approve them.</p>
      </div>
      @if (drafts().length > 0) {
        <button type="button" class="btn-primary" [disabled]="approvingAll() || readyCount() === 0" (click)="approveAll()">
          {{ approvingAll() ? 'Approving…' : 'Approve all (' + readyCount() + ')' }}
        </button>
      }
    </div>

    @if (error()) {
      <p class="card mb-6 text-sm text-red-600">{{ error() }}</p>
    }
    @if (notice()) {
      <p class="card mb-6 border-green-200 bg-green-50 text-sm text-green-800">{{ notice() }}</p>
    }

    @if (!loaded()) {
      <p class="text-sm text-gray-500">Loading…</p>
    } @else if (drafts().length === 0 && !error()) {
      <p class="text-sm text-gray-500">The inbox is empty. Type /worklog in a Claude Code session to send today's work here.</p>
    } @else {
      @if (missingCount() > 0) {
        <p class="mb-4 text-sm text-amber-800">
          {{ missingCount() }} {{ missingCount() === 1 ? 'draft needs' : 'drafts need' }} a project before approving.
        </p>
      }
      <div class="space-y-3">
        @for (entry of drafts(); track entry.id) {
          <app-entry-card
            [entry]="entry"
            [projects]="projects()"
            [approvable]="true"
            (changed)="onChanged($event)"
            (deleted)="onDeleted($event)"
          />
        }
      </div>
    }
  `,
})
export class InboxPage implements OnInit {
  private readonly api = inject(ApiService);
  private readonly draftCount = inject(DraftCountService);

  protected readonly drafts = signal<Entry[]>([]);
  protected readonly projects = signal<Project[]>([]);
  protected readonly loaded = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly notice = signal<string | null>(null);
  protected readonly approvingAll = signal(false);

  protected readonly readyCount = computed(() => this.drafts().filter((d) => d.project).length);
  protected readonly missingCount = computed(() => this.drafts().length - this.readyCount());

  ngOnInit(): void {
    this.load();
  }

  protected onChanged(updated: Entry): void {
    this.notice.set(null);
    if (updated.status === 'APPROVED') {
      this.drafts.update((list) => list.filter((e) => e.id !== updated.id));
      this.notice.set(`Approved ${updated.project?.name ?? 'the entry'} for ${updated.date}. It's on the Log now.`);
    } else {
      this.drafts.update((list) => list.map((e) => (e.id === updated.id ? updated : e)));
    }
  }

  protected onDeleted(id: number): void {
    this.drafts.update((list) => list.filter((e) => e.id !== id));
  }

  protected approveAll(): void {
    const ready = this.readyCount();
    if (!confirm(`Approve ${ready} ${ready === 1 ? 'draft' : 'drafts'}? Drafts without a project stay in the inbox.`)) return;

    this.approvingAll.set(true);
    this.notice.set(null);
    this.api.approveAll().subscribe({
      next: ({ approved, skipped }) => {
        this.approvingAll.set(false);
        this.notice.set(
          `Approved ${approved} ${approved === 1 ? 'draft' : 'drafts'}.` +
            (skipped ? ` ${skipped} without a project ${skipped === 1 ? 'is' : 'are'} still here.` : ''),
        );
        this.draftCount.refresh();
        this.load();
      },
      error: (err) => {
        this.approvingAll.set(false);
        this.error.set(errorMessage(err));
      },
    });
  }

  private load(): void {
    forkJoin({
      drafts: this.api.listEntries({ status: 'DRAFT' }),
      projects: this.api.listProjects(),
    }).subscribe({
      next: ({ drafts, projects }) => {
        this.drafts.set(drafts);
        this.projects.set(projects);
        this.loaded.set(true);
        this.error.set(null);
      },
      error: (err) => {
        this.loaded.set(true);
        this.error.set(errorMessage(err));
      },
    });
  }
}
