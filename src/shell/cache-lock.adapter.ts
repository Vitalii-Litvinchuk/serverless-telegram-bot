/**
 * @decision DR-004
 * Atomic cache.add locks (TTL 5s), FX cache, and sys:errors ring buffer adapter.
 */
import '@nodelinq/core/bridge';
import type { CacheLockPort, SystemErrorEntry } from '../contracts/fx.contract.ts';
import { ErrorCode } from '../contracts/result.contract.ts';
import { resultErr } from '../shared/result-err.ts';
import { resultOk } from '../shared/result-ok.ts';

export interface CacheLike {
  get<T = unknown>(key: string): Promise<T | null>;
  set(key: string, value: unknown, options?: { readonly ttl?: number }): Promise<void>;
  add(key: string, value: unknown, options?: { readonly ttl?: number }): Promise<boolean>;
}

export function createCacheLockAdapter(
  cache: CacheLike,
  opts: {
    readonly sysErrorsKey: string;
    readonly sysErrorsTtlSec: number;
    readonly sysErrorsMaxCount: number;
  }
): CacheLockPort {
  return {
    async acquireLock(key, ttlSec) {
      try {
        const ok = await cache.add(key, 1, { ttl: ttlSec });
        return resultOk(ok ? 'acquired' : 'busy');
      } catch {
        return resultErr(ErrorCode.StorageFailure);
      }
    },
    async getCached<T>(key: string) {
      try {
        const val = await cache.get<T>(key);
        return resultOk(val ?? null);
      } catch {
        return resultErr(ErrorCode.StorageFailure);
      }
    },
    async setCached(key, value, ttlSec) {
      try {
        await cache.set(key, value, { ttl: ttlSec });
        return resultOk(undefined);
      } catch {
        return resultErr(ErrorCode.StorageFailure);
      }
    },
    async recordSystemError(entry) {
      try {
        const prev = (await cache.get<ReadonlyArray<SystemErrorEntry>>(opts.sysErrorsKey)) ?? [];
        const next = [entry, ...prev].$.take(opts.sysErrorsMaxCount).$;
        await cache.set(opts.sysErrorsKey, next, { ttl: opts.sysErrorsTtlSec });
        return resultOk(undefined);
      } catch {
        return resultErr(ErrorCode.StorageFailure);
      }
    },
    async getSystemErrors() {
      try {
        const prev = (await cache.get<ReadonlyArray<SystemErrorEntry>>(opts.sysErrorsKey)) ?? [];
        return resultOk(prev);
      } catch {
        return resultErr(ErrorCode.StorageFailure);
      }
    },
  };
}
