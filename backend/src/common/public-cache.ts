import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable, finalize, of, tap } from 'rxjs';

// Writes clear the cache, so this only bounds staleness from direct DB edits.
// Well above Neon's 5-min autosuspend so expiries don't keep the DB awake.
const TTL_MS = 3_600_000;
const MAX_ENTRIES = 100;

// ponytail: in-process cache for a single instance. With >1 replica, writes on
// one leave the others stale for up to TTL_MS; move to a shared cache then.
let store = new Map<string, { expires: number; body: unknown }>();

// Swaps the map instead of emptying it, so a read that started before a write
// stores its stale result in the discarded map.
export function clearPublicCache() {
  store = new Map();
}

// Opt-in per route. Only for unauthenticated GETs with no side effects: the
// response is shared by every caller, keyed by URL.
@Injectable()
export class PublicCacheInterceptor implements NestInterceptor {
  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const key: string = ctx.switchToHttp().getRequest().originalUrl;
    const current = store;
    const hit = current.get(key);
    if (hit && hit.expires > Date.now()) return of(hit.body);

    return next.handle().pipe(
      tap((body) => {
        current.delete(key);
        // Bounded, oldest out first: query strings are caller-controlled.
        if (current.size >= MAX_ENTRIES) {
          current.delete(current.keys().next().value!);
        }
        current.set(key, { expires: Date.now() + TTL_MS, body });
      }),
    );
  }
}

// Controller-level: any non-GET clears the cache, even on error, since a
// failed request may have written part of its changes.
@Injectable()
export class ClearPublicCacheInterceptor implements NestInterceptor {
  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (ctx.switchToHttp().getRequest().method === 'GET') return next.handle();
    return next.handle().pipe(finalize(clearPublicCache));
  }
}
