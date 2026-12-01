import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { tap } from 'rxjs';
import { environment } from '../environments/environment';
import { AuthService } from './auth.service';

/**
 * Calls to our API carry the session cookie (also when the API is on another subdomain), and a 401 from it means the
 * session is over, so the sign-in screen is shown. Other requests are left alone.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith(`${environment.apiUrl}/api/`)) return next(req);
  const auth = inject(AuthService);
  return next(req.clone({ withCredentials: true })).pipe(
    tap({ error: (e: unknown) => { if (e instanceof HttpErrorResponse && e.status === 401) auth.sessionEnded(); } }),
  );
};
