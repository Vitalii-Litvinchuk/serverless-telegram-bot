/**
 * @decision DR-010
 * Configuration constants for PulseFX (NBU API, hourly SQLite retention, limits, URLs).
 */
import type { CurrencyCode, ForeignCurrencyCode } from '../contracts/fx.contract.ts';

export const FOREIGN_CURRENCIES: ReadonlyArray<ForeignCurrencyCode> = ['USD', 'EUR', 'GBP', 'PLN'];
export const ALL_CURRENCIES: ReadonlyArray<CurrencyCode> = ['UAH', 'USD', 'EUR', 'GBP', 'PLN'];

export const FX_CONFIG = {
  fxCacheKey: 'fx:uah:v2',
  fxCacheTtlSec: 3600,
  sysErrorsCacheKey: 'sys:errors:v2',
  sysErrorsCacheTtlSec: 604800,
  sysErrorsMaxCount: 20,
  nbuEndpointUrl: 'https://bank.gov.ua/NBUStatService/v1/statdirectory/exchange?json',
  nbuHistoricalUrlPrefix: 'https://bank.gov.ua/NBUStatService/v1/statdirectory/exchange?date=',
  frankfurterEndpointUrl: 'https://api.frankfurter.dev/v1/latest?base=EUR&symbols=USD,GBP',
  fallbackRatesToUah: {
    UAH: 1,
    USD: 41.5,
    EUR: 44.5,
    GBP: 52.0,
    PLN: 10.6,
  } as Readonly<Record<CurrencyCode, number>>,
  hourlyRetentionDays: 30,
  historyWindowDays: 90,
  historyQueryLimit: 900,
  backfillDays: 7,
  maxFxSpreadBps: 1000,
  maxCustomRate: 10000,
  miniAppUrl: 'https://app8963551636.tgcloud.ai/',
} as const;
