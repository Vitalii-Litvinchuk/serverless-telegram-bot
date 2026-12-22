/**
 * @decision DR-006
 * @decision DR-007
 * @decision DR-010
 * Keyless FX provider failover (NBU live + historical ?date=YYYYMMDD -> Frankfurter -> fallback).
 */
import '@nodelinq/core/bridge';
import { async$ } from '@nodelinq/async';
import { RateSource } from '../contracts/fx.contract.ts';
import type { CacheLockPort, CurrencyCode, FxProviderPort, FxRatesSnapshot } from '../contracts/fx.contract.ts';
import { ResultKind } from '../contracts/result.contract.ts';
import { resultOk } from '../shared/result-ok.ts';

export type FetchLike = (url: string) => Promise<{
  readonly ok: boolean;
  json(): Promise<unknown>;
}>;

interface NbuRow {
  readonly cc?: string;
  readonly rate?: number;
}

export function createFxProviderAdapter(input: {
  readonly fetchFn: FetchLike;
  readonly cache: CacheLockPort;
  readonly cacheKey: string;
  readonly cacheTtlSec: number;
  readonly nbuUrl: string;
  readonly nbuHistoricalUrlPrefix: string;
  readonly frankfurterUrl: string;
  readonly fallbackRates: Readonly<Record<CurrencyCode, number>>;
}): FxProviderPort {
  async function loadNbuByUrl(url: string, recordedAtSec: number): Promise<FxRatesSnapshot | null> {
    try {
      const res = await input.fetchFn(url);
      if (!res.ok) return null;
      const list = (await res.json()) as ReadonlyArray<NbuRow>;
      if (!Array.isArray(list)) return null;
      const selected = list.$.where(
        (row) => row.cc === 'USD' || row.cc === 'EUR' || row.cc === 'GBP' || row.cc === 'PLN'
      ).$;
      let usd = 0;
      let eur = 0;
      let gbp = 0;
      let pln = 0;
      for (const row of selected) {
        if (row.cc === 'USD') usd = Number(row.rate ?? 0);
        if (row.cc === 'EUR') eur = Number(row.rate ?? 0);
        if (row.cc === 'GBP') gbp = Number(row.rate ?? 0);
        if (row.cc === 'PLN') pln = Number(row.rate ?? 0);
      }
      if (usd <= 0 || eur <= 0) return null;
      return {
        ratesToUah: {
          UAH: 1,
          USD: usd,
          EUR: eur,
          GBP: gbp > 0 ? gbp : input.fallbackRates.GBP,
          PLN: pln > 0 ? pln : input.fallbackRates.PLN,
        },
        source: RateSource.LiveNbu,
        fetchedAt: recordedAtSec,
      };
    } catch {
      return null;
    }
  }

  async function loadFromFrankfurter(nowSec: number): Promise<FxRatesSnapshot | null> {
    try {
      const res = await input.fetchFn(input.frankfurterUrl);
      if (!res.ok) return null;
      const body = (await res.json()) as { readonly rates?: Record<string, number> };
      const usdPerEur = Number(body?.rates?.['USD'] ?? 0);
      const gbpPerEur = Number(body?.rates?.['GBP'] ?? 0);
      if (usdPerEur <= 0) return null;
      const eurToUah = input.fallbackRates.EUR;
      return {
        ratesToUah: {
          UAH: 1,
          EUR: eurToUah,
          USD: Math.round((eurToUah / usdPerEur) * 10000) / 10000,
          GBP: gbpPerEur > 0 ? Math.round((eurToUah / gbpPerEur) * 10000) / 10000 : input.fallbackRates.GBP,
          PLN: input.fallbackRates.PLN,
        },
        source: RateSource.LiveFrankfurter,
        fetchedAt: nowSec,
      };
    } catch {
      return null;
    }
  }

  return {
    async getRatesToUah(nowSec, forceRefresh = 'no') {
      if (forceRefresh !== 'yes') {
        const cachedRes = await input.cache.getCached<FxRatesSnapshot>(input.cacheKey);
        if (cachedRes.kind === ResultKind.Ok && cachedRes.value !== null) {
          return resultOk({
            ratesToUah: cachedRes.value.ratesToUah,
            source: RateSource.Cached,
            fetchedAt: cachedRes.value.fetchedAt,
          });
        }
      }

      type FxLoader = () => Promise<FxRatesSnapshot | null>;
      const providers: ReadonlyArray<FxLoader> = [
        () => loadNbuByUrl(input.nbuUrl, nowSec),
        () => loadFromFrankfurter(nowSec),
      ];
      const liveSeq = async$<FxLoader>(providers)
        .select(async (fn: FxLoader) => fn(), { concurrency: 1 })
        .where((x) => x !== null);
      const firstLive = await liveSeq.firstOrDefault();

      if (firstLive != null) {
        await input.cache.setCached(input.cacheKey, firstLive, input.cacheTtlSec);
        return resultOk(firstLive);
      }

      return resultOk({
        ratesToUah: input.fallbackRates,
        source: RateSource.FallbackStale,
        fetchedAt: nowSec,
      });
    },

    fetchHistoricalDay(dateParam, recordedAtSec) {
      return loadNbuByUrl(`${input.nbuHistoricalUrlPrefix}${dateParam}&json`, recordedAtSec);
    },
  };
}
