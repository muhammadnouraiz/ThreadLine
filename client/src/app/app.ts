import { Component, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { RouterOutlet } from '@angular/router';

type HealthState = 'checking' | 'ok' | 'down';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  templateUrl: './app.html',
})
export class App {
  private readonly http = inject(HttpClient);

  protected readonly health = signal<HealthState>('checking');

  constructor() {
    // Phase 0 check: the browser reaches the API through the dev proxy.
    this.http.get<{ status: string }>('/api/health').subscribe({
      next: (res) => this.health.set(res.status === 'ok' ? 'ok' : 'down'),
      error: () => this.health.set('down'),
    });
  }
}
