import assert from 'node:assert/strict';
import test from 'node:test';
import { createUpdateFxSettingsEndpoint } from '../src/composition/endpoint-fx-settings.root.ts';
import { createGetFxStateEndpoint } from '../src/composition/endpoint-fx-state.root.ts';
import { createGetSystemInfoEndpoint } from '../src/composition/endpoint-fx-system.root.ts';
import { createRecordFxTask } from '../src/composition/run-record-fx.root.ts';
import type { CurrencyCode, FxHistoryPoint, FxRepoPort, FxUserSettings } from '../src/contracts/fx.contract.ts';
import { ErrorCode, ResultKind } from '../src/contracts/result.contract.ts';
import { convertFxAmount } from '../src/core/convert-fx-amount.atom.ts';
import { resolveEffectiveRates } from '../src/core/resolve-effective-rates.atom.ts';
import { summarizeFxHistory } from '../src/core/summarize-fx-history.atom.ts';
import { resultOk } from '../src/shared/result-ok.ts';
import { createFxProviderAdapter } from '../src/shell/fx-providers.adapter.ts';
import { createCacheLockAdapter } from '../src/shell/cache-lock.adapter.ts';

const RATES: Readonly<Record<CurrencyCode, number>> = {
  UAH: 1,
  USD: 42,
  EUR: 45,
  GBP: 53,
  PLN: 10.5,
};

function createMemoryRepo(): FxRepoPort {
  const users = new Map<number, FxUserSettings>();
  const history = new Map<string, FxHistoryPoint>();
  return {
    async ensureUser(input) {
      const prev = users.get(input.id);
      if (prev != null) return resultOk(prev);
      const created: FxUserSettings = {
        id: input.id,
        chatId: input.chatId,
        locale: input.locale,
        fxSpreadBps: 0,
        customRates: {},
        dashboardMsgId: null,
        createdAt: 1700000000,
      };
      users.set(input.id, created);
      return resultOk(created);
    },
    async getUserById(userId) {
      return resultOk(users.get(userId) ?? null);
    },
    async updateUserSettings(userId, patch) {
      const prev = users.get(userId)!;
      const next: FxUserSettings = {
        ...prev,
        ...(patch.locale != null ? { locale: patch.locale } : {}),
        ...(patch.fxSpreadBps != null ? { fxSpreadBps: patch.fxSpreadBps } : {}),
        ...(patch.customRatesJson != null ? { customRates: JSON.parse(patch.customRatesJson) } : {}),
      };
      users.set(userId, next);
      return resultOk(next);
    },
    async upsertSnapshot(snapshot) {
      history.set(snapshot.bucketKey, snapshot);
      return resultOk(snapshot);
    },
    async listHistorySince(sinceUnixSec, limit) {
      const list = Array.from(history.values())
        .filter((p) => p.recordedAt >= sinceUnixSec)
        .sort((a, b) => a.recordedAt - b.recordedAt)
        .slice(0, limit);
      return resultOk(list);
    },
    async pruneOldHourlySnapshots(cutoffUnixSec) {
      const old = Array.from(history.values())
        .filter((p) => p.recordedAt < cutoffUnixSec)
        .sort((a, b) => b.recordedAt - a.recordedAt);
      const keptDates = new Set<string>();
      let removed = 0;
      for (const row of old) {
        if (!keptDates.has(row.dateKey)) keptDates.add(row.dateKey);
        else {
          history.delete(row.bucketKey);
          removed += 1;
        }
      }
      return resultOk(removed);
    },
    async getStorageStats() {
      const vals = Array.from(history.values()).sort((a, b) => a.recordedAt - b.recordedAt);
      return resultOk({
        usersCount: users.size,
        historyCount: vals.length,
        dbSizeBytes: null,
        estimatedBytes: users.size * 160 + vals.length * 130,
        sizeMode: 'estimated',
        oldestAt: vals.length > 0 ? vals[0]!.recordedAt : null,
        newestAt: vals.length > 0 ? vals[vals.length - 1]!.recordedAt : null,
      });
    },
  };
}

function createMemoryCache() {
  const map = new Map<string, unknown>();
  return createCacheLockAdapter(
    {
      async get<T>(k: string) {
        return (map.get(k) as T | undefined) ?? null;
      },
      async set(k: string, v: unknown) {
        map.set(k, v);
      },
      async add(k: string, v: unknown) {
        if (map.has(k)) return false;
        map.set(k, v);
        return true;
      },
    },
    { sysErrorsKey: 'sys:errors', sysErrorsTtlSec: 3600, sysErrorsMaxCount: 10 }
  );
}

test('convertFxAmount converts direct and cross-currency pairs with Tier-0 guards', () => {
  const usdToUah = convertFxAmount({ amount: 100, from: 'USD', to: 'UAH', ratesToUah: RATES });
  assert.equal(usdToUah.kind, ResultKind.Ok);
  if (usdToUah.kind === ResultKind.Ok) assert.equal(usdToUah.value.converted, 4200);

  const uahToEur = convertFxAmount({ amount: 450, from: 'UAH', to: 'EUR', ratesToUah: RATES });
  assert.equal(uahToEur.kind, ResultKind.Ok);
  if (uahToEur.kind === ResultKind.Ok) assert.equal(uahToEur.value.converted, 10);

  const usdToEur = convertFxAmount({ amount: 45, from: 'USD', to: 'EUR', ratesToUah: RATES });
  assert.equal(usdToEur.kind, ResultKind.Ok);
  if (usdToEur.kind === ResultKind.Ok) assert.equal(usdToEur.value.converted, 42);

  const bad = convertFxAmount({ amount: -5, from: 'USD', to: 'UAH', ratesToUah: RATES });
  assert.equal(bad.kind, ResultKind.Err);
  if (bad.kind === ResultKind.Err) assert.equal(bad.error, ErrorCode.NullOrUndefined);
});

test('resolveEffectiveRates applies spread and manual overrides cleanly', () => {
  const res = resolveEffectiveRates({
    nbuRatesToUah: RATES,
    baseSource: 'live-nbu',
    fxSpreadBps: 200,
    customRates: { EUR: 47.25 },
  });
  assert.equal(res.kind, ResultKind.Ok);
  if (res.kind !== ResultKind.Ok) return;
  assert.equal(res.value.ratesToUah.USD, 42.84);
  assert.equal(res.value.sourcesByCurrency.USD, 'live-nbu');
  assert.equal(res.value.ratesToUah.EUR, 47.25);
  assert.equal(res.value.sourcesByCurrency.EUR, 'manual');
});

test('summarizeFxHistory computes min, max, avg and delta accurately', () => {
  const now = Math.floor(Date.UTC(2026, 11, 22, 15, 0, 0) / 1000);
  const pts: FxHistoryPoint[] = [
    { bucketKey: '2026-12-20T12', dateKey: '2026-12-20', ratesToUah: { ...RATES, USD: 41.0 }, source: 'live-nbu', recordedAt: now - 2 * 86400 },
    { bucketKey: '2026-12-21T12', dateKey: '2026-12-21', ratesToUah: { ...RATES, USD: 41.5 }, source: 'live-nbu', recordedAt: now - 86400 },
    { bucketKey: '2026-12-22T12', dateKey: '2026-12-22', ratesToUah: { ...RATES, USD: 42.0 }, source: 'live-nbu', recordedAt: now - 3600 },
  ];
  const sum = summarizeFxHistory({ history: pts, currency: 'USD', range: '7d', nowSec: now });
  assert.equal(sum.kind, ResultKind.Ok);
  if (sum.kind !== ResultKind.Ok) return;
  assert.equal(sum.value.min, 41);
  assert.equal(sum.value.max, 42);
  assert.equal(sum.value.avg, 41.5);
  assert.equal(sum.value.deltaAbs, 1);
  assert.ok(sum.value.deltaPct > 2.4);
});

test('recordFxSnapshot upserts hourly rows and prunes >30d duplicates keeping 1 daily close', async () => {
  const repo = createMemoryRepo();
  const cache = createMemoryCache();
  let tick = Math.floor(Date.UTC(2026, 11, 22, 15, 0, 0) / 1000);
  const oldDaySec = tick - 35 * 86400;
  await repo.upsertSnapshot({ bucketKey: '2026-11-17T08', dateKey: '2026-11-17', ratesToUah: RATES, source: 'live-nbu', recordedAt: oldDaySec - 3600 });
  await repo.upsertSnapshot({ bucketKey: '2026-11-17T18', dateKey: '2026-11-17', ratesToUah: { ...RATES, USD: 41.2 }, source: 'live-nbu', recordedAt: oldDaySec });

  const fx = createFxProviderAdapter({
    fetchFn: async () => ({
      ok: true,
      async json() {
        return [
          { cc: 'USD', rate: 42.15 },
          { cc: 'EUR', rate: 45.3 },
          { cc: 'GBP', rate: 53.1 },
          { cc: 'PLN', rate: 10.7 },
        ];
      },
    }),
    cache,
    cacheKey: 'fx:test',
    cacheTtlSec: 3600,
    nbuUrl: 'https://bank.gov.ua/live',
    nbuHistoricalUrlPrefix: 'https://bank.gov.ua/hist?date=',
    frankfurterUrl: 'https://api.frankfurter.dev/latest',
    fallbackRates: RATES,
  });

  const task = createRecordFxTask({ repo, fx, clock: { nowSec: () => tick } });
  const r1 = await task();
  assert.equal(r1.saved, 'yes');
  assert.equal(r1.pruned, 1);

  const hist = await repo.listHistorySince(0, 100);
  assert.equal(hist.kind, ResultKind.Ok);
  if (hist.kind === ResultKind.Ok) {
    assert.equal(hist.value.length, 2); // 1 daily close from 35d ago + 1 fresh hourly row
  }

  const getState = createGetFxStateEndpoint({ repo, fx, clock: { nowSec: () => tick } });
  await assert.rejects(() => getState({}, {}));

  const state = await getState({}, { initData: { user: { id: 77 } } });
  assert.equal(state.ratesToUah.USD, 42.15);
  assert.ok(state.history.length >= 2);

  const updateSettings = createUpdateFxSettingsEndpoint({ repo, fx, clock: { nowSec: () => tick } });
  const updated = await updateSettings(
    { fxSpreadBps: 150, customRates: { EUR: 46 }, locale: 'en' },
    { initData: { user: { id: 77 } } }
  );
  assert.equal(updated.user.locale, 'en');
  assert.equal(updated.user.fxSpreadBps, 150);
  assert.equal(updated.ratesToUah.EUR, 46);
  assert.equal(updated.rateSourcesByCurrency.EUR, 'manual');
  assert.ok(updated.ratesToUah.USD > 42.7);

  const getSys = createGetSystemInfoEndpoint({ repo, cache, clock: { nowSec: () => tick } });
  const sysInfo = await getSys({}, { initData: { user: { id: 77 } } });
  assert.equal(sysInfo.storage.usersCount, 1);
  assert.ok(sysInfo.storage.historyCount >= 2);
  assert.equal(sysInfo.limits.hostCpuExposed, 'no');
  assert.equal(sysInfo.limits.hostRamExposed, 'no');
  assert.ok(sysInfo.measuredLatencyMs >= 1);
});
