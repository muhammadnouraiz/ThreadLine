import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { map } from 'rxjs';
import { AuthService } from './auth.service';

/** Every page except /login: logged out goes to /login, remembering where you were. */
export const authGuard: CanActivateFn = (_route, state) => {
  const router = inject(Router);
  return inject(AuthService)
    .check()
    .pipe(map((ok) => ok || router.createUrlTree(['/login'], { queryParams: { next: state.url } })));
};

/** /login itself: already logged in goes straight to Today. */
export const guestGuard: CanActivateFn = () => {
  const router = inject(Router);
  return inject(AuthService)
    .check()
    .pipe(map((ok) => (ok ? router.createUrlTree(['/']) : true)));
};
