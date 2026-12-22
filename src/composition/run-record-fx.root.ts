/**
 * @decision DR-010
 * Hourly cron task (0 * * * *) recording NBU FX snapshot into SQLite & pruning >30d hourly rows.
 */
import { FX_CONFIG } from '../config/fx.config.ts';
import { ResultKind } from '../contracts/result.contract.ts';
import { createFxDeps, formatBucketKey, formatDateKey } from './create-fx-deps.root.ts';
import type { FxRuntimeDeps } from './create-fx-deps.root.ts';

export function createRecordFxTask(deps: Pick<FxRuntimeDeps, 'repo' | 'fx' | 'clock'>) {
  return async function recordFxSnapshot(): Promise<{ readonly saved: 'yes' | 'no'; readonly pruned: number }> {
    const nowSec = deps.clock.nowSec();
    const fxRes = await deps.fx.getRatesToUah(nowSec, 'yes');
    if (fxRes.kind !== ResultKind.Ok || fxRes.value.source === 'fallback-stale') {
      return { saved: 'no', pruned: 0 };
    }
    const upRes = await deps.repo.upsertSnapshot({
      bucketKey: formatBucketKey(nowSec),
      dateKey: formatDateKey(nowSec),
      ratesToUah: fxRes.value.ratesToUah,
      source: fxRes.value.source,
      recordedAt: nowSec,
    });
    const cutoff = nowSec - FX_CONFIG.hourlyRetentionDays * 86400;
    const prunedRes = await deps.repo.pruneOldHourlySnapshots(cutoff);
    return {
      saved: upRes.kind === ResultKind.Ok ? 'yes' : 'no',
      pruned: prunedRes.kind === ResultKind.Ok ? prunedRes.value : 0,
    };
  };
}

export default async function (): Promise<{ readonly saved: 'yes' | 'no'; readonly pruned: number }> {
  const deps = await createFxDeps();
  return createRecordFxTask(deps)();
}
