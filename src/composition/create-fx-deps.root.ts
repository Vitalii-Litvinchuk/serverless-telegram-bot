/**
 * @decision DR-010
 * Shared runtime DI bootstrap for PulseFX Telegram Serverless handlers, tasks, and endpoints.
 */
import '@nodelinq/core/bridge';
import { api, cache, db, EndpointError, fetch, InputFile, kv } from 'sdk';
import { and, asc, desc, eq, gte, lt, sql } from 'sdk/db';
import { FOREIGN_CURRENCIES, FX_CONFIG } from '../config/fx.config.ts';
import type {
  CacheLockPort,
  ClockPort,
  ForeignCurrencyCode,
  FxHistoryPoint,
  FxProviderPort,
  FxRepoPort,
  FxStateDTO,
  RateSource,
  TelegramApiPort,
} from '../contracts/fx.contract.ts';
import { ResultKind } from '../contracts/result.contract.ts';
import type { ErrorCode, Result } from '../contracts/result.contract.ts';
import { resolveEffectiveRates } from '../core/resolve-effective-rates.atom.ts';
import { resultOk } from '../shared/result-ok.ts';
import { createCacheLockAdapter } from '../shell/cache-lock.adapter.ts';
import { createFxProviderAdapter } from '../shell/fx-providers.adapter.ts';
import { createFxRepo } from '../shell/orm/fx-repo.adapter.ts';
import { fxRateHistory, users } from '../shell/orm/fx-schema.adapter.ts';
import { createTelegramApiAdapter } from '../shell/telegram-api.adapter.ts';

export interface FxRuntimeDeps {
  readonly repo: FxRepoPort;
  readonly cache: CacheLockPort;
  readonly fx: FxProviderPort;
  readonly api: TelegramApiPort;
  readonly clock: ClockPort;
  readonly miniAppUrl: string;
}

export function formatBucketKey(unixSec: number): string {
  return new Date(unixSec * 1000).toISOString().slice(0, 13);
}

export function formatDateKey(unixSec: number): string {
  return new Date(unixSec * 1000).toISOString().slice(0, 10);
}

export function formatNbuDateParam(unixSec: number): string {
  return new Date(unixSec * 1000).toISOString().slice(0, 10).replaceAll('-', '');
}

function computeChanges24h(
  history: ReadonlyArray<FxHistoryPoint>,
  latestRates: Readonly<Record<string, number>>,
  nowSec: number
): Readonly<Record<ForeignCurrencyCode, number>> {
  const out: Record<ForeignCurrencyCode, number> = { USD: 0, EUR: 0, GBP: 0, PLN: 0 };
  if (history.length === 0) return out;
  const target = nowSec - 86400;
  let ref = history[0]!;
  for (const pt of history) {
    if (pt.recordedAt <= target) ref = pt;
  }
  for (const cur of FOREIGN_CURRENCIES) {
    const prev = ref.ratesToUah[cur];
    const curr = latestRates[cur] ?? prev;
    if (prev > 0 && curr > 0) {
      out[cur] = Math.round((curr - prev) * 10000) / 10000;
    }
  }
  return out;
}

export async function createFxDeps(): Promise<FxRuntimeDeps> {
  const clock: ClockPort = { nowSec: () => Math.floor(Date.now() / 1000) };
  const cachePort = createCacheLockAdapter(cache, {
    sysErrorsKey: FX_CONFIG.sysErrorsCacheKey,
    sysErrorsTtlSec: FX_CONFIG.sysErrorsCacheTtlSec,
    sysErrorsMaxCount: FX_CONFIG.sysErrorsMaxCount,
  });
  const fx = createFxProviderAdapter({
    fetchFn: (url) => fetch(url),
    cache: cachePort,
    cacheKey: FX_CONFIG.fxCacheKey,
    cacheTtlSec: FX_CONFIG.fxCacheTtlSec,
    nbuUrl: FX_CONFIG.nbuEndpointUrl,
    nbuHistoricalUrlPrefix: FX_CONFIG.nbuHistoricalUrlPrefix,
    frankfurterUrl: FX_CONFIG.frankfurterEndpointUrl,
    fallbackRates: FX_CONFIG.fallbackRatesToUah,
  });
  const repo = createFxRepo(
    db,
    { users, fxRateHistory },
    { eq, and, lt, gte, asc, desc },
    clock.nowSec,
    sql
  );
  const apiPort = createTelegramApiAdapter(api, InputFile);
  void kv;
  void EndpointError;

  return {
    repo,
    cache: cachePort,
    fx,
    api: apiPort,
    clock,
    miniAppUrl: FX_CONFIG.miniAppUrl,
  };
}

export async function buildFxState(
  deps: {
    readonly repo: FxRepoPort;
    readonly fx: FxProviderPort;
    readonly clock: ClockPort;
  },
  userId: number,
  chatIdHint?: number,
  forceRefreshFx: 'yes' | 'no' = 'no'
): Promise<Result<FxStateDTO, ErrorCode>> {
  const ensured = await deps.repo.ensureUser({
    id: userId,
    chatId: chatIdHint ?? userId,
    locale: 'uk',
  });
  if (ensured.kind !== ResultKind.Ok) return ensured;
  const user = ensured.value;
  const nowSec = deps.clock.nowSec();

  const fxRes = await deps.fx.getRatesToUah(nowSec, forceRefreshFx);
  const nbuRates = fxRes.kind === ResultKind.Ok ? fxRes.value.ratesToUah : FX_CONFIG.fallbackRatesToUah;
  const baseSource: RateSource = fxRes.kind === ResultKind.Ok ? fxRes.value.source : 'fallback-stale';
  const updatedAt = fxRes.kind === ResultKind.Ok ? fxRes.value.fetchedAt : nowSec;

  if (baseSource === 'live-nbu' || baseSource === 'live-frankfurter') {
    await deps.repo.upsertSnapshot({
      bucketKey: formatBucketKey(nowSec),
      dateKey: formatDateKey(nowSec),
      ratesToUah: nbuRates,
      source: baseSource,
      recordedAt: nowSec,
    });
  }

  const sinceSec = nowSec - FX_CONFIG.historyWindowDays * 86400;
  let historyRes = await deps.repo.listHistorySince(sinceSec, FX_CONFIG.historyQueryLimit);
  let history = historyRes.kind === ResultKind.Ok ? historyRes.value : [];

  if (history.length < 3) {
    for (let d = FX_CONFIG.backfillDays; d >= 1; d -= 1) {
      const daySec = nowSec - d * 86400;
      const snap = await deps.fx.fetchHistoricalDay(formatNbuDateParam(daySec), daySec);
      if (snap != null) {
        await deps.repo.upsertSnapshot({
          bucketKey: `${formatDateKey(daySec)}T12`,
          dateKey: formatDateKey(daySec),
          ratesToUah: snap.ratesToUah,
          source: snap.source,
          recordedAt: daySec,
        });
      }
    }
    historyRes = await deps.repo.listHistorySince(sinceSec, FX_CONFIG.historyQueryLimit);
    history = historyRes.kind === ResultKind.Ok ? historyRes.value : history;
  }

  const effRes = resolveEffectiveRates({
    nbuRatesToUah: nbuRates,
    baseSource,
    fxSpreadBps: user.fxSpreadBps,
    customRates: user.customRates,
  });
  const rates = effRes.kind === ResultKind.Ok ? effRes.value.ratesToUah : nbuRates;
  const sourcesByCurrency =
    effRes.kind === ResultKind.Ok
      ? effRes.value.sourcesByCurrency
      : { UAH: baseSource, USD: baseSource, EUR: baseSource, GBP: baseSource, PLN: baseSource };

  return resultOk({
    user,
    nbuRatesToUah: nbuRates,
    ratesToUah: rates,
    rateSourcesByCurrency: sourcesByCurrency,
    rateSource: baseSource,
    updatedAt,
    history,
    changes24h: computeChanges24h(history, nbuRates, nowSec),
  });
}
