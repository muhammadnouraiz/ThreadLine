import { Component, inject } from '@angular/core';
import { ConfirmDialog } from './core/confirm';
import { RouterOutlet } from '@angular/router';
import { AuthService } from './core/auth.service';
import { Shell } from './layout/shell/shell';

/** Logged in: sidebar + top bar around the pages. Logged out: just the login page. */
@Component({
  selector: 'app-root',
  imports: [RouterOutlet, Shell, ConfirmDialog],
  template: `
    @if (auth.loggedIn()) {
      <app-shell />
    } @else {
      <div class="min-h-screen bg-slate-50 text-slate-900">
        <router-outlet />
      </div>
    }
    <app-confirm-dialog />
  `,
})
export class App {
  protected readonly auth = inject(AuthService);
}
