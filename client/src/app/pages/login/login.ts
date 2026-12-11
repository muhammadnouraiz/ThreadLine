import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { Reveal } from '../../core/motion';
import { errorMessage } from '../../services/api.service';

@Component({
  selector: 'app-login-page',
  imports: [FormsModule, Reveal],
  template: `
    <div class="grid min-h-screen lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      <!-- Brand panel -->
      <aside class="relative hidden overflow-hidden bg-[#120b2e] text-[#fff] lg:flex lg:flex-col lg:justify-between lg:p-14">
        <div class="pointer-events-none absolute inset-0">
          <div class="absolute -left-32 -top-32 h-[28rem] w-[28rem] rounded-full bg-[#7c3aed]/35 blur-[110px]"></div>
          <div class="absolute -bottom-40 right-[-6rem] h-[30rem] w-[30rem] rounded-full bg-[#6366f1]/25 blur-[120px]"></div>
          <!-- threads -->
          <svg class="absolute inset-0 h-full w-full opacity-[0.18]" viewBox="0 0 600 800" preserveAspectRatio="none" fill="none" stroke="#ffffff" stroke-width="1.2">
            @for (t of threads; track $index) {
              <path [attr.d]="t" class="thread" [style.animation-delay.s]="$index * 0.35" />
            }
          </svg>
        </div>

        <img appReveal="0" src="logo-dark.svg" alt="Threadline" class="relative h-11 w-auto self-start" />

        <div class="relative max-w-md">
          <h1 appReveal="1" class="text-[40px] font-bold leading-[1.1] tracking-tight">Every thread of work, in one line.</h1>
          <p appReveal="2" class="mt-5 text-[16px] leading-relaxed text-[rgba(255,255,255,0.72)]">
            Log what you did each day, keep it grouped by project, and turn it into your report in one click.
          </p>
          <ul class="mt-8 space-y-3.5 text-[15px] text-[rgba(255,255,255,0.9)]">
            @for (f of features; track f; let i = $index) {
              <li [appReveal]="3 + i" class="flex items-center gap-3">
                <span class="h-1.5 w-1.5 rounded-full bg-[#a78bfa] shadow-[0_0_10px_2px_rgba(167,139,250,0.6)]"></span>
                {{ f }}
              </li>
            }
          </ul>
        </div>

        <p appReveal="8" class="relative text-[12.5px] text-[rgba(255,255,255,0.4)]">Threadline · personal work log</p>
      </aside>

      <!-- Sign-in -->
      <main class="flex items-center justify-center bg-white px-6 py-12">
        <div class="w-full max-w-[400px]">
          <img src="logo.svg" alt="Threadline" class="mb-10 h-9 w-auto dark:hidden lg:hidden" />
          <img src="logo-dark.svg" alt="Threadline" class="mb-10 hidden h-9 w-auto dark:block dark:lg:hidden" />

          <h2 appReveal="1" class="text-[28px] font-bold tracking-tight text-slate-900">Sign in</h2>
          <p appReveal="2" class="mt-1.5 text-[14px] text-slate-500">Welcome back. Enter your password to open your work log.</p>

          <form appReveal="3" class="mt-8 space-y-5" (ngSubmit)="submit()">
            @if (error()) {
              <div #err class="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13px] font-medium text-red-700">{{ error() }}</div>
            }
            <label class="block">
              <span class="text-[13px] font-medium text-slate-700">Password</span>
              <span class="relative mt-1.5 block">
                <svg viewBox="0 0 24 24" class="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-slate-400" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <rect x="4.5" y="10.5" width="15" height="10" rx="2" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
                </svg>
                <input
                  [type]="show() ? 'text' : 'password'"
                  name="password"
                  autocomplete="current-password"
                  autofocus
                  placeholder="Your password"
                  class="h-12 w-full rounded-xl border border-slate-200 bg-white pl-11 pr-16 text-[14px] text-slate-900 outline-none transition focus:border-violet-400 focus:ring-4 focus:ring-violet-100"
                  [class.!border-red-300]="error()"
                  [ngModel]="password()"
                  (ngModelChange)="password.set($event); error.set(null)"
                />
                <button type="button" class="absolute right-2 top-1/2 -translate-y-1/2 rounded-md px-2.5 py-1 text-[12.5px] font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-800" (click)="show.set(!show())">
                  {{ show() ? 'Hide' : 'Show' }}
                </button>
              </span>
            </label>

            <button
              type="submit"
              class="group flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#7c3aed] to-[#4f46e5] text-[15px] font-semibold text-[#fff] shadow-lg shadow-violet-600/25 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-violet-600/30 active:translate-y-0 disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none"
              [disabled]="busy() || !password()"
            >
              @if (busy()) {
                <svg viewBox="0 0 24 24" class="h-4 w-4 animate-spin" fill="none" stroke="currentColor" stroke-width="3"><path d="M12 3a9 9 0 1 0 9 9" /></svg>
                Signing in…
              } @else {
                Sign in
                <svg viewBox="0 0 24 24" class="h-4 w-4 transition-transform group-hover:translate-x-0.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
              }
            </button>
          </form>

          <p appReveal="4" class="mt-10 text-center text-[12px] text-slate-400">Private workspace. Only the owner can sign in.</p>
        </div>
      </main>
    </div>
  `,
  styles: `
    .thread {
      stroke-dasharray: 1400;
      stroke-dashoffset: 1400;
      animation: draw 3.2s cubic-bezier(0.65, 0, 0.35, 1) forwards;
    }
    @keyframes draw {
      to {
        stroke-dashoffset: 0;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .thread {
        animation: none;
        stroke-dashoffset: 0;
      }
    }
  `,
})
export class LoginPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly password = signal('');
  protected readonly show = signal(false);

  protected readonly features = ['Daily work, grouped by project', 'Logged straight from Claude Code', 'Dashboard, search and activity', 'Word report export in one click'];

  /** Flowing lines behind the brand panel ("threads"). */
  protected readonly threads = Array.from({ length: 7 }, (_, i) => {
    const y = 120 + i * 85;
    return `M-20 ${y} C 150 ${y - 90}, 300 ${y + 110}, 620 ${y - 30}`;
  });
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected submit(): void {
    if (!this.password() || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    this.auth.login(this.password()).subscribe({
      next: () => {
        // Only return to a page inside the app.
        const next = this.route.snapshot.queryParamMap.get('next') ?? '/';
        this.router.navigateByUrl(next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/login') ? next : '/');
      },
      error: (err) => {
        this.busy.set(false);
        this.password.set('');
        this.error.set(errorMessage(err));
      },
    });
  }
}
