import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, catchError, map, of, tap } from 'rxjs';

/** Login state. The session itself is an httpOnly cookie the page cannot read. */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);

  /** null until the server has been asked. */
  readonly loggedIn = signal<boolean | null>(null);

  /** Asks the server once, then answers from memory. */
  check(): Observable<boolean> {
    const known = this.loggedIn();
    if (known !== null) return of(known);
    return this.http.get<{ loggedIn: boolean }>('/api/auth/me').pipe(
      map((r) => r.loggedIn),
      catchError(() => of(false)),
      tap((v) => this.loggedIn.set(v)),
    );
  }

  login(password: string): Observable<void> {
    return this.http.post<{ loggedIn: boolean }>('/api/auth/login', { password }).pipe(
      tap(() => this.loggedIn.set(true)),
      map(() => undefined),
    );
  }

  logout(): Observable<void> {
    return this.http.post('/api/auth/logout', {}).pipe(
      catchError(() => of(null)),
      tap(() => this.loggedIn.set(false)),
      map(() => undefined),
    );
  }

  /** Called when any request comes back 401: the session ended. */
  markLoggedOut(): void {
    this.loggedIn.set(false);
  }
}
