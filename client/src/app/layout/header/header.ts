import { Component, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { DraftCountService } from '../../services/draft-count.service';

/** Shared header: name, page links, Import / Export buttons. */
@Component({
  selector: 'app-header',
  imports: [RouterLink, RouterLinkActive],
  template: `
    <header class="border-b border-gray-200 bg-white">
      <div class="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
        <a routerLink="/" class="text-lg font-semibold tracking-tight text-gray-900">Threadline</a>

        <nav class="flex flex-wrap gap-1 text-sm">
          @for (link of links; track link.path) {
            <a
              [routerLink]="link.path"
              routerLinkActive="bg-indigo-50 text-indigo-700"
              [routerLinkActiveOptions]="{ exact: link.path === '/' }"
              class="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium text-gray-600 hover:text-gray-900"
              >{{ link.label }}
              @if (link.path === '/inbox' && drafts.count() > 0) {
                <span class="rounded-full bg-indigo-600 px-1.5 py-px text-xs font-semibold leading-4 text-white">{{ drafts.count() }}</span>
              }
            </a>
          }
        </nav>

        <div class="ml-auto flex gap-2">
          <a routerLink="/import" routerLinkActive="ring-2 ring-indigo-200" class="btn-secondary">Import</a>
          <a routerLink="/export" routerLinkActive="ring-2 ring-indigo-200" class="btn-primary">Export</a>
          <button type="button" class="btn-ghost" (click)="logout()">Log out</button>
        </div>
      </div>
    </header>
  `,
})
export class Header {
  protected readonly drafts = inject(DraftCountService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected logout(): void {
    this.auth.logout().subscribe(() => {
      this.drafts.count.set(0);
      this.router.navigate(['/login']);
    });
  }

  protected readonly links = [
    { path: '/', label: 'Today' },
    { path: '/inbox', label: 'Inbox' },
    { path: '/log', label: 'Log' },
    { path: '/projects', label: 'Projects' },
  ];
}
