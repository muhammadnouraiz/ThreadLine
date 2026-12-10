import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { errorMessage } from '../../services/api.service';

@Component({
  selector: 'app-login-page',
  imports: [FormsModule],
  template: `
    <div class="mx-auto mt-16 max-w-sm">
      <h1 class="text-[22px] font-semibold tracking-tight">Threadline</h1>
      <p class="mb-6 text-[13px] text-slate-500">Every thread of work, in one line.</p>

      <form class="card space-y-4" (ngSubmit)="submit()">
        <label class="flex flex-col text-xs text-slate-600">
          Password
          <input
            type="password"
            name="password"
            class="input mt-1"
            autocomplete="current-password"
            autofocus
            [(ngModel)]="password"
          />
        </label>
        @if (error()) {
          <p class="text-[13px] text-red-600">{{ error() }}</p>
        }
        <button type="submit" class="btn-primary w-full" [disabled]="busy() || !password()">
          {{ busy() ? 'Logging in…' : 'Log in' }}
        </button>
      </form>
    </div>
  `,
})
export class LoginPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly password = signal('');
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
