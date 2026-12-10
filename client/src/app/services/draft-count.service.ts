import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter, fromEvent } from 'rxjs';
import { AuthService } from '../core/auth.service';
import { ApiService } from './api.service';

/**
 * The number of drafts waiting in the Inbox, shown in the header.
 * Refreshed on every page change, when the browser tab regains focus (a
 * /worklog may have arrived meanwhile), and whenever a page calls refresh().
 */
@Injectable({ providedIn: 'root' })
export class DraftCountService {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);

  readonly count = signal(0);

  constructor() {
    const destroyRef = inject(DestroyRef);
    inject(Router)
      .events.pipe(
        filter((e) => e instanceof NavigationEnd),
        takeUntilDestroyed(destroyRef),
      )
      .subscribe(() => this.refresh());
    fromEvent(window, 'focus')
      .pipe(takeUntilDestroyed(destroyRef))
      .subscribe(() => this.refresh());
  }

  refresh(): void {
    // Logged out (or not yet known): nothing to count, and asking would only 401.
    if (!this.auth.loggedIn()) return;
    this.api.listEntries({ status: 'DRAFT' }).subscribe({
      next: (drafts) => this.count.set(drafts.length),
      error: () => {
        // Keep the last known count; the page itself shows any error.
      },
    });
  }
}
