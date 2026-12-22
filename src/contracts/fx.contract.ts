/**
 * @decision DR-001
 * @decision DR-010
 * Domain contracts and as-const enums for PulseFX (NBU currency rates, history & calculator).
 */
import type { ErrorCode, Result } from './result.contract.ts';

export const CurrencyCode = {
  UAH: 'UAH',
  USD: 'USD',
  EUR: 'EUR',
  GBP: 'GBP',
  PLN: 'PLN',
} as const;

export type CurrencyCode = (typeof CurrencyCode)[keyof typeof CurrencyCode];

export const ForeignCurrencyCode = {
  USD: 'USD',
  EUR: 'EUR',
  GBP: 'GBP',
  PLN: 'PLN',
} as const;

export type ForeignCurrencyCode = (typeof ForeignCurrencyCode)[keyof typeof ForeignCurrencyCode];

export const LocaleCode = {
  Uk: 'uk',
  En: 'en',
} as const;

export type LocaleCode = (typeof LocaleCode)[keyof typeof LocaleCode];

export const RateSource = {
  LiveNbu: 'live-nbu',
  LiveFrankfurter: 'live-frankfurter',
  Cached: 'cached',
  Manual: 'manual',
  FallbackStale: 'fallback-stale',
} as const;

export type RateSource = (typeof RateSource)[keyof typeof RateSource];

export const FxTab = {
  Rates: 'rates',
  Calc: 'calc',
  History: 'history',
  System: 'system',
  Settings: 'settings',
} as const;

export type FxTab = (typeof FxTab)[keyof typeof FxTab];

export const HistoryRange = {
  H24: '24h',
  D7: '7d',
  D30: '30d',
  D90: '90d',
} as const;

export type HistoryRange = (typeof HistoryRange)[keyof typeof HistoryRange];

export const FxEndpointErrorCode = {
  Unauthorized: 'UNAUTHORIZED',
  InvalidInput: 'INVALID_INPUT',
  StorageFailure: 'STORAGE_FAILURE',
  InternalError: 'INTERNAL',
} as const;

export type FxEndpointErrorCode = (typeof FxEndpointErrorCode)[keyof typeof FxEndpointErrorCode];

export interface FxRatesSnapshot {
  readonly ratesToUah: Readonly<Record<CurrencyCode, number>>;
  readonly source: RateSource;
  readonly fetchedAt: number;
}

export interface FxHistoryPoint {
  readonly bucketKey: string;
  readonly dateKey: string;
  readonly ratesToUah: Readonly<Record<CurrencyCode, number>>;
  readonly source: RateSource;
  readonly recordedAt: number;
}

export interface FxHistorySummary {
  readonly currency: ForeignCurrencyCode;
  readonly range: HistoryRange;
  readonly points: ReadonlyArray<{
    readonly bucketKey: string;
    readonly label: string;
    readonly fullLabel: string;
    readonly value: number;
    readonly recordedAt: number;
  }>;
  readonly min: number;
  readonly max: number;
  readonly avg: number;
  readonly latest: number;
  readonly deltaAbs: number;
  readonly deltaPct: number;
}

export interface FxUserSettings {
  readonly id: number;
  readonly chatId: number;
  readonly locale: LocaleCode;
  readonly fxSpreadBps: number;
  readonly customRates: Readonly<Partial<Record<CurrencyCode, number>>>;
  readonly dashboardMsgId: number | null;
  readonly createdAt: number;
}

export interface FxStateDTO {
  readonly user: FxUserSettings;
  readonly nbuRatesToUah: Readonly<Record<CurrencyCode, number>>;
  readonly ratesToUah: Readonly<Record<CurrencyCode, number>>;
  readonly rateSourcesByCurrency: Readonly<Record<CurrencyCode, RateSource>>;
  readonly rateSource: RateSource;
  readonly updatedAt: number;
  readonly history: ReadonlyArray<FxHistoryPoint>;
  readonly changes24h: Readonly<Record<ForeignCurrencyCode, number>>;
}

export interface UpdateFxSettingsInput {
  readonly locale?: LocaleCode;
  readonly fxSpreadBps?: number;
  readonly customRates?: Readonly<Partial<Record<CurrencyCode, number | null>>>;
  readonly forceRefreshFx?: 'yes' | 'no';
}

export interface EffectiveRatesResult {
  readonly ratesToUah: Readonly<Record<CurrencyCode, number>>;
  readonly sourcesByCurrency: Readonly<Record<CurrencyCode, RateSource>>;
}

export interface SystemErrorEntry {
  readonly at: number;
  readonly scope: string;
  readonly message: string;
}

export interface DbStorageStats {
  readonly usersCount: number;
  readonly historyCount: number;
  readonly dbSizeBytes: number | null;
  readonly estimatedBytes: number;
  readonly sizeMode: 'exact-sqlite' | 'estimated';
  readonly oldestAt: number | null;
  readonly newestAt: number | null;
}

export interface FxSystemInfoDTO {
  readonly measuredLatencyMs: number;
  readonly fetchedAt: number;
  readonly storage: DbStorageStats;
  readonly recentErrors: ReadonlyArray<SystemErrorEntry>;
  readonly limits: {
    readonly cpuLimitMs: number;
    readonly moduleLimitBytes: number;
    readonly kvValueLimitBytes: number;
    readonly fetchLimitMb: number;
    readonly hostCpuExposed: 'yes' | 'no';
    readonly hostRamExposed: 'yes' | 'no';
  };
}

export interface FxRepoPort {
  ensureUser(input: {
    readonly id: number;
    readonly chatId: number;
    readonly locale: LocaleCode;
  }): Promise<Result<FxUserSettings, ErrorCode>>;
  getUserById(userId: number): Promise<Result<FxUserSettings | null, ErrorCode>>;
  updateUserSettings(
    userId: number,
    patch: {
      readonly locale?: LocaleCode;
      readonly fxSpreadBps?: number;
      readonly customRatesJson?: string;
      readonly dashboardMsgId?: number;
    }
  ): Promise<Result<FxUserSettings, ErrorCode>>;
  upsertSnapshot(snapshot: FxHistoryPoint): Promise<Result<FxHistoryPoint, ErrorCode>>;
  listHistorySince(sinceUnixSec: number, limit: number): Promise<Result<ReadonlyArray<FxHistoryPoint>, ErrorCode>>;
  pruneOldHourlySnapshots(cutoffUnixSec: number): Promise<Result<number, ErrorCode>>;
  getStorageStats(): Promise<Result<DbStorageStats, ErrorCode>>;
}

export interface FxProviderPort {
  getRatesToUah(nowSec: number, forceRefresh?: 'yes' | 'no'): Promise<Result<FxRatesSnapshot, ErrorCode>>;
  fetchHistoricalDay(dateParam: string, recordedAtSec: number): Promise<FxRatesSnapshot | null>;
}

export interface CacheLockPort {
  acquireLock(key: string, ttlSec: number): Promise<Result<'acquired' | 'busy', ErrorCode>>;
  getCached<T>(key: string): Promise<Result<T | null, ErrorCode>>;
  setCached(key: string, value: unknown, ttlSec: number): Promise<Result<void, ErrorCode>>;
  recordSystemError(entry: SystemErrorEntry): Promise<Result<void, ErrorCode>>;
  getSystemErrors(): Promise<Result<ReadonlyArray<SystemErrorEntry>, ErrorCode>>;
}

export interface TelegramApiPort {
  sendMessage(params: Record<string, unknown>): Promise<Result<{ readonly messageId: number }, ErrorCode>>;
  editMessageText(params: Record<string, unknown>): Promise<Result<'edited' | 'not-modified', ErrorCode>>;
  answerCallbackQuery(callbackQueryId: string, text?: string): Promise<Result<void, ErrorCode>>;
  deleteMessage(chatId: number, messageId: number): Promise<Result<void, ErrorCode>>;
  sendDocument(input: {
    readonly chatId: number;
    readonly filename: string;
    readonly mimeType: string;
    readonly content: string;
    readonly caption: string;
  }): Promise<Result<void, ErrorCode>>;
}

export interface ClockPort {
  nowSec(): number;
}
