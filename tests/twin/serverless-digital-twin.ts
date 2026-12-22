/**
 * Full local Telegram Serverless Digital Twin for deterministic E2E testing.
 */
import { SUBPULSE_CONFIG } from '../../src/config/subpulse.config.ts';
import type { ClockPort } from '../../src/contracts/ports.contract.ts';
import { createCacheLockAdapter } from '../../src/shell/cache-lock.adapter.ts';
import { createFxProviderAdapter } from '../../src/shell/fx-providers.adapter.ts';
import { createKvWizardAdapter } from '../../src/shell/kv-wizard.adapter.ts';
import { createSqliteRepo } from '../../src/shell/orm/sqlite-repo.adapter.ts';
import { createTasksQueueAdapter } from '../../src/shell/tasks-queue.adapter.ts';
import { createTelegramApiAdapter } from '../../src/shell/telegram-api.adapter.ts';
import { createSqliteOrmTwin } from './sqlite-orm-twin.ts';

export class FakeInputFile {
  readonly data: Uint8Array;
  readonly filename: string;
  readonly type: string;
  constructor(data: Uint8Array, filename: string, options?: { readonly type?: string }) {
    this.data = data;
    this.filename = filename;
    this.type = options?.type ?? 'application/octet-stream';
  }
}

export function createServerlessDigitalTwin(opts?: {
  readonly startNowSec?: number;
  readonly ownerUserId?: number;
  readonly fetchHandler?: (url: string) => Promise<{ ok: boolean; json(): Promise<unknown> }>;
  readonly apiInterceptor?: (method: string, params: Record<string, unknown>) => void;
}) {
  let currentNowSec = opts?.startNowSec ?? Math.floor(Date.UTC(2026, 0, 15, 7, 0, 0) / 1000);
  let nextMsgId = 1;
  let lastRetryAfterSec = 5;
  const clock: ClockPort = { nowSec: () => currentNowSec };

  const ormTwin = createSqliteOrmTwin();
  const kvMap = new Map<string, { value: unknown; expiresAt: number }>();
  const cacheMap = new Map<string, { value: unknown; expiresAt: number }>();
  const enqueuedTasks: Array<{ name: string; input: Record<string, unknown>; delay?: number }> = [];
  const apiCalls: Array<{ method: string; params: Record<string, unknown> }> = [];
  const sentDocs: Array<{ filename: string; content: string; type: string }> = [];

  const kv = {
    async get<T = unknown>(key: string): Promise<T | null> {
      const entry = kvMap.get(key);
      if (entry == null || entry.expiresAt <= currentNowSec) return null;
      return entry.value as T;
    },
    async set(key: string, value: unknown, options?: { readonly ttl?: number }) {
      kvMap.set(key, { value, expiresAt: currentNowSec + (options?.ttl ?? 600) });
    },
    async delete(key: string) {
      kvMap.delete(key);
    },
  };

  const cache = {
    async get<T = unknown>(key: string): Promise<T | null> {
      const entry = cacheMap.get(key);
      if (entry == null || entry.expiresAt <= currentNowSec) return null;
      return entry.value as T;
    },
    async set(key: string, value: unknown, options?: { readonly ttl?: number }) {
      cacheMap.set(key, { value, expiresAt: currentNowSec + (options?.ttl ?? 60) });
    },
    async add(key: string, value: unknown, options?: { readonly ttl?: number }): Promise<boolean> {
      const entry = cacheMap.get(key);
      if (entry != null && entry.expiresAt > currentNowSec) return false;
      cacheMap.set(key, { value, expiresAt: currentNowSec + (options?.ttl ?? 5) });
      return true;
    },
  };

  const rawApi: Record<string, (params: Record<string, unknown>) => Promise<Record<string, unknown>>> = {
    async sendMessage(params) {
      apiCalls.push({ method: 'sendMessage', params });
      opts?.apiInterceptor?.('sendMessage', params);
      return { message_id: nextMsgId++ };
    },
    async editMessageText(params) {
      apiCalls.push({ method: 'editMessageText', params });
      opts?.apiInterceptor?.('editMessageText', params);
      return { message_id: Number(params['message_id'] ?? 1) };
    },
    async answerCallbackQuery(params) {
      apiCalls.push({ method: 'answerCallbackQuery', params });
      opts?.apiInterceptor?.('answerCallbackQuery', params);
      return { ok: true };
    },
    async deleteMessage(params) {
      apiCalls.push({ method: 'deleteMessage', params });
      opts?.apiInterceptor?.('deleteMessage', params);
      return { ok: true };
    },
    async sendDocument(params) {
      apiCalls.push({ method: 'sendDocument', params });
      opts?.apiInterceptor?.('sendDocument', params);
      const doc = params['document'] as FakeInputFile;
      sentDocs.push({
        filename: doc.filename,
        type: doc.type,
        content: new TextDecoder().decode(doc.data),
      });
      return { ok: true };
    },
  };

  const tasksRaw = {
    async enqueue(name: string, input: Record<string, unknown>, options?: { readonly delay?: number }) {
      enqueuedTasks.push({ name, input, delay: options?.delay });
    },
  };

  const cachePort = createCacheLockAdapter(cache, {
    sysErrorsKey: SUBPULSE_CONFIG.sysErrorsCacheKey,
    sysErrorsTtlSec: SUBPULSE_CONFIG.sysErrorsCacheTtlSec,
    sysErrorsMaxCount: SUBPULSE_CONFIG.sysErrorsMaxCount,
  });

  const fx = createFxProviderAdapter({
    fetchFn:
      opts?.fetchHandler ??
      (async (url) => {
        if (url.includes('bank.gov.ua')) {
          return {
            ok: true,
            async json() {
              return [
                { cc: 'USD', rate: 41.2 },
                { cc: 'EUR', rate: 44.8 },
                { cc: 'GBP', rate: 52.4 },
              ];
            },
          };
        }
        return { ok: false, async json() { return {}; } };
      }),
    cache: cachePort,
    cacheKey: SUBPULSE_CONFIG.fxCacheKey,
    cacheTtlSec: SUBPULSE_CONFIG.fxCacheTtlSec,
    nbuUrl: SUBPULSE_CONFIG.nbuEndpointUrl,
    frankfurterUrl: SUBPULSE_CONFIG.frankfurterEndpointUrl,
    fallbackRates: SUBPULSE_CONFIG.fallbackRatesToUah,
  });

  const repo = createSqliteRepo(ormTwin.db, ormTwin.tables, ormTwin.ops, clock.nowSec);
  const wizard = createKvWizardAdapter(kv);
  const api = createTelegramApiAdapter(rawApi, FakeInputFile, (sec) => {
    lastRetryAfterSec = sec;
  });
  const tasks = createTasksQueueAdapter(tasksRaw, {
    minDelaySec: SUBPULSE_CONFIG.minTaskDelaySec,
    maxDelaySec: SUBPULSE_CONFIG.maxSnoozeDelaySec,
  });

  return {
    deps: {
      repo,
      wizard,
      cache: cachePort,
      fx,
      api,
      tasks,
      clock,
      ownerUserId: opts?.ownerUserId ?? 999,
      miniAppUrl: 'https://app123.tgcloud.ai/',
      getLastRetryAfterSec: () => lastRetryAfterSec,
    },
    apiCalls,
    sentDocs,
    enqueuedTasks,
    advanceTime(sec: number) {
      currentNowSec += sec;
    },
    setTime(unixSec: number) {
      currentNowSec = unixSec;
    },
    clearCache() {
      cacheMap.clear();
    },
    close() {
      ormTwin.sqlite.close();
    },
  };
}
