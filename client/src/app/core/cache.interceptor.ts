import { HttpEvent, HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { Observable, filter, shareReplay, tap } from 'rxjs';

/** How long a cached list stays fresh. Work added from outside the app (Claude Code's /worklog) shows up after this. */
const TTL_MS = 30_000;

const CACHED = /^\/api\/(projects|entries)(\?|$)/;

const cache = new Map<string, { at: number; response: Observable<HttpEvent<unknown>> }>();

/** Forget every cached list. */
export function clearApiCache(): void {
  cache.clear();
}

/**
 * Keeps project and entry lists for a short while, so moving between pages is
 * instant and identical requests made at the same time share one network call.
 * Any change sent to the API (POST, PATCH, DELETE) empties the cache.
 */
export const cacheInterceptor: HttpInterceptorFn = (req, next) => {
  if (req.method !== 'GET') {
    if (req.url.startsWith('/api/')) clearApiCache();
    return next(req).pipe(tap({ complete: clearApiCache }));
  }

  const key = req.urlWithParams;
  if (!CACHED.test(key)) return next(req);

  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.response;

  const response = next(req).pipe(
    filter((e) => e instanceof HttpResponse),
    // A failed request is not kept.
    tap({ error: () => cache.delete(key) }),
    shareReplay(1),
  );
  cache.set(key, { at: Date.now(), response });
  return response;
};
