/**
 * @decision DR-010
 * Telegram Serverless endpoint: endpoints/getSystemInfo.js
 * Reports honest SQLite size (PRAGMA or row estimate), measured handler latency,
 * V8 isolate documented limits, and cached error ring buffer.
 */
import { EndpointError } from 'sdk';
import { FxEndpointErrorCode } from '../contracts/fx.contract.ts';
import type { FxSystemInfoDTO } from '../contracts/fx.contract.ts';
import { ResultKind } from '../contracts/result.contract.ts';
import { createFxDeps } from './create-fx-deps.root.ts';
import type { FxRuntimeDeps } from './create-fx-deps.root.ts';

export function createGetSystemInfoEndpoint(deps: Pick<FxRuntimeDeps, 'repo' | 'cache' | 'clock'>) {
  return async function getSystemInfo(
    _input: Record<string, unknown>,
    ctx: { readonly initData?: { readonly user?: { readonly id?: number } } }
  ): Promise<FxSystemInfoDTO> {
    const userId = ctx?.initData?.user?.id;
    if (userId == null || !Number.isInteger(userId) || userId <= 0) {
      throw new EndpointError('Unauthorized', { code: FxEndpointErrorCode.Unauthorized });
    }
    const startedMs = Date.now();
    const statsRes = await deps.repo.getStorageStats();
    const errsRes = await deps.cache.getSystemErrors();
    if (statsRes.kind !== ResultKind.Ok) {
      throw new EndpointError('Storage failure', { code: FxEndpointErrorCode.StorageFailure });
    }
    const measuredLatencyMs = Math.max(1, Date.now() - startedMs);
    return {
      measuredLatencyMs,
      fetchedAt: deps.clock.nowSec(),
      storage: statsRes.value,
      recentErrors: errsRes.kind === ResultKind.Ok ? errsRes.value : [],
      limits: {
        cpuLimitMs: 3000,
        moduleLimitBytes: 1048576,
        kvValueLimitBytes: 65536,
        fetchLimitMb: 30,
        hostCpuExposed: 'no',
        hostRamExposed: 'no',
      },
    };
  };
}

export default async function (
  input: Record<string, unknown>,
  ctx: { readonly initData?: { readonly user?: { readonly id?: number } } }
): Promise<FxSystemInfoDTO> {
  const deps = await createFxDeps();
  return createGetSystemInfoEndpoint(deps)(input, ctx);
}
