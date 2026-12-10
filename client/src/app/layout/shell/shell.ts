import { Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { enterPage } from '../../core/motion';
import { ApiService } from '../../services/api.service';

interface NavItem {
  path: string;
  label: string;
  /** SVG path data, 24x24 stroke icons. */
  icon: string;
}

const ICONS = {
  dashboard: 'M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z',
  today: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM9 15l2 2 4-4',
  log: 'M4 6h16M4 12h16M4 18h10',
  projects: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  import: 'M12 3v12M7 10l5 5 5-5M5 21h14',
  export: 'M12 21V9M7 14l5-5 5 5M5 3h14',
};

/** App frame after login: sidebar on the left, top bar, and the page. */
@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <div class="flex min-h-screen bg-slate-50 text-slate-900">
      <!-- Sidebar -->
      @if (menuOpen()) {
        <div class="fixed inset-0 z-30 bg-slate-900/30 backdrop-blur-[1px] lg:hidden" (click)="menuOpen.set(false)"></div>
      }
      <aside
        class="fixed inset-y-0 left-0 z-40 flex w-60 flex-col border-r border-slate-200 bg-white transition-transform duration-300 ease-out lg:sticky lg:top-0 lg:h-screen lg:translate-x-0"
        [class.-translate-x-full]="!menuOpen()"
      >
        <a routerLink="/" class="flex items-center gap-2.5 border-b border-slate-200 px-5 py-4" (click)="menuOpen.set(false)">
          <img src="logo.svg" alt="Threadline" class="h-9 w-auto dark:hidden" />
          <img src="logo-dark.svg" alt="Threadline" class="hidden h-9 w-auto dark:block" />
        </a>

        <nav class="flex-1 space-y-5 overflow-y-auto px-3 py-4">
          @for (group of groups; track group.title) {
            <div>
              <p class="mb-1.5 px-3 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-slate-400">{{ group.title }}</p>
              @for (item of group.items; track item.path) {
                <a
                  [routerLink]="item.path"
                  routerLinkActive="!bg-violet-50 !text-violet-700 [&_svg]:!text-violet-600"
                  [routerLinkActiveOptions]="{ exact: item.path === '/' }"
                  (click)="menuOpen.set(false)"
                  class="group flex items-center gap-3 rounded-lg px-3 py-[7px] text-[13px] font-medium text-slate-600 transition-colors duration-200 hover:bg-slate-100 hover:text-slate-900"
                >
                  <svg
                    viewBox="0 0 24 24"
                    class="h-4 w-4 text-slate-400 transition-colors group-hover:text-slate-600"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.8"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  >
                    <path [attr.d]="item.icon" />
                  </svg>
                  {{ item.label }}
                </a>
              }
            </div>
          }
        </nav>

        <div class="flex items-center gap-3 border-t border-slate-200 px-4 py-3">
          <span class="grid h-9 w-9 place-items-center rounded-full bg-violet-600 text-xs font-semibold text-white">NO</span>
          <span class="min-w-0 flex-1">
            <span class="block truncate text-[13px] font-semibold">Nouraiz</span>
            <span class="block text-xs text-slate-400">Signed in</span>
          </span>
          <button type="button" class="rounded-md p-2 text-slate-400 transition hover:bg-red-50 hover:text-red-600" title="Log out" (click)="logout()">
            <svg viewBox="0 0 24 24" class="h-[18px] w-[18px]" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
            </svg>
          </button>
        </div>
      </aside>

      <!-- Main column -->
      <div class="flex min-w-0 flex-1 flex-col">
        <header class="sticky top-0 z-20 border-b border-slate-200 bg-white/85 backdrop-blur">
          <div class="flex items-center gap-3 px-4 py-3 lg:px-8">
            <button type="button" class="rounded-md p-2 text-slate-500 hover:bg-slate-100 lg:hidden" (click)="menuOpen.set(true)" title="Menu">
              <svg viewBox="0 0 24 24" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                <path d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>

            <form class="relative w-full max-w-md" (submit)="search($event, q.value); q.value = ''">
              <svg viewBox="0 0 24 24" class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
              </svg>
              <input
                #q
                type="search"
                placeholder="Search your work…"
                class="w-full rounded-lg border border-slate-200 bg-slate-50 py-[7px] pl-9 pr-3 text-[13px] outline-none transition focus:border-violet-400 focus:bg-white focus:ring-4 focus:ring-violet-100"
              />
            </form>

            <div class="ml-auto flex items-center gap-2">
              <button
                type="button"
                class="grid h-9 w-9 place-items-center rounded-lg border border-slate-200 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
                [title]="dark() ? 'Switch to light theme' : 'Switch to dark theme'"
                [attr.aria-label]="dark() ? 'Switch to light theme' : 'Switch to dark theme'"
                (click)="toggleTheme()"
              >
                @if (dark()) {
                  <svg viewBox="0 0 24 24" class="h-[18px] w-[18px]" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
                } @else {
                  <svg viewBox="0 0 24 24" class="h-[18px] w-[18px]" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></svg>
                }
              </button>
              <a routerLink="/today" class="btn-primary hidden sm:inline-flex">
                <svg viewBox="0 0 24 24" class="mr-1.5 h-4 w-4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14" /></svg>
                Log work
              </a>
            </div>
          </div>
          <div class="flex items-center gap-2 border-t border-slate-100 px-4 py-[7px] text-[12px] text-slate-400 lg:px-8">
            <a routerLink="/" class="hover:text-slate-600">Home</a>
            <span>/</span>
            <span class="font-medium text-slate-700">{{ pageTitle() }}</span>
          </div>
        </header>

        <main #page class="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 lg:px-8">
          <router-outlet />
        </main>
      </div>
    </div>
  `,
})
export class Shell {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly title = inject(Title);
  private readonly api = inject(ApiService);
  private readonly page = viewChild.required<ElementRef<HTMLElement>>('page');

  protected readonly menuOpen = signal(false);
  protected readonly pageTitle = signal('Dashboard');

  protected readonly groups: { title: string; items: NavItem[] }[] = [
    {
      title: 'Workspace',
      items: [
        { path: '/', label: 'Dashboard', icon: ICONS.dashboard },
        { path: '/today', label: 'Log work', icon: ICONS.today },
        { path: '/log', label: 'Work log', icon: ICONS.log },
        { path: '/projects', label: 'Projects', icon: ICONS.projects },
        { path: '/export', label: 'Reports', icon: ICONS.export },
      ],
    },
  ];

  constructor() {
    this.router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe(() => {
      setTimeout(() => this.pageTitle.set(this.title.getTitle().split(' · ')[0] || 'Dashboard'));
      enterPage(this.page().nativeElement);
    });
    // Warm the cache with the lists most pages need, so the first page and the next ones open fast.
    const ignore = { error: () => undefined };
    this.api.listProjects().subscribe(ignore);
    this.api.listEntries({ status: 'APPROVED' }).subscribe(ignore);
  }

  protected search(event: Event, text: string): void {
    event.preventDefault();
    const q = text.trim();
    this.router.navigate(['/log'], { queryParams: q ? { q } : {} });
  }

  /** Dark theme on/off; the choice is kept in localStorage (index.html applies it before the app loads). */
  protected readonly dark = signal(document.documentElement.classList.contains('dark'));

  protected toggleTheme(): void {
    const on = !this.dark();
    this.dark.set(on);
    document.documentElement.classList.toggle('dark', on);
    localStorage.setItem('theme', on ? 'dark' : 'light');
  }

  protected logout(): void {
    this.auth.logout().subscribe(() => this.router.navigate(['/login']));
  }
}
