import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { AuthService } from './auth.service';

/** Any 401 from the API (session expired or logged out elsewhere) sends you to /login. */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  return next(req).pipe(
    catchError((err: unknown) => {
      const isLoginCall = req.url.startsWith('/api/auth/');
      if (err instanceof HttpErrorResponse && err.status === 401 && !isLoginCall) {
        auth.markLoggedOut();
        if (!router.url.startsWith('/login')) {
          router.navigate(['/login'], { queryParams: { next: router.url } });
        }
      }
      return throwError(() => err);
    }),
  );
};
