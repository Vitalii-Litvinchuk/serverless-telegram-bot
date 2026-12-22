/**
 * @decision DR-006
 * @decision DR-010
 * Repository adapter over native sdk/db ORM + Nodelinq facade for users & fx_rate_history.
 */
import '@nodelinq/core/bridge';
import type {
  CurrencyCode,
  DbStorageStats,
  FxHistoryPoint,
  FxRepoPort,
  FxUserSettings,
  LocaleCode,
  RateSource,
} from '../../contracts/fx.contract.ts';
import { ErrorCode, ResultKind } from '../../contracts/result.contract.ts';
import { resultErr } from '../../shared/result-err.ts';
import { resultOk } from '../../shared/result-ok.ts';
import { createNodelinqOrm } from './nodelinq-orm.adapter.ts';
import type { DbLike } from './nodelinq-orm.adapter.ts';

export interface FxOrmOps {
  eq(col: unknown, val: unknown): unknown;
  and(...conds: unknown[]): unknown;
  lt(col: unknown, val: unknown): unknown;
  gte(col: unknown, val: unknown): unknown;
  asc(col: unknown): unknown;
  desc(col: unknown): unknown;
}

export interface FxSchemaTables {
  readonly users: Record<string, unknown>;
  readonly fxRateHistory: Record<string, unknown>;
}

function readNum(r: Record<string, unknown>, camel: string, snake: string, fallback: number): number {
  const val = r[camel] ?? r[snake];
  return val == null ? fallback : Number(val);
}

function readNullableNum(r: Record<string, unknown>, camel: string, snake: string): number | null {
  const val = r[camel] ?? r[snake];
  return val == null ? null : Number(val);
}

function readStr(r: Record<string, unknown>, camel: string, snake: string, fallback: string): string {
  const val = r[camel] ?? r[snake];
  return val == null ? fallback : String(val);
}

function toEpochSec(val: unknown): number {
  if (val instanceof Date) return Math.floor(val.getTime() / 1000);
  return typeof val === 'number' ? val : 0;
}

function parseCustomRatesJson(raw: string): Readonly<Partial<Record<CurrencyCode, number>>> {
  if (raw.trim().length === 0 || raw === '{}') return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Partial<Record<CurrencyCode, number>> = {};
    for (const code of ['USD', 'EUR', 'GBP', 'PLN'] as const) {
      const val = parsed[code];
      if (typeof val === 'number' && Number.isFinite(val) && val > 0 && val <= 10000) {
        out[code] = val;
      }
    }
    return out;
  } catch {
    return {};
  }
}

function mapUser(r: Record<string, unknown>): FxUserSettings {
  return {
    id: Number(r['id']),
    chatId: readNum(r, 'chatId', 'chat_id', 0),
    locale: readStr(r, 'locale', 'locale', 'uk') as LocaleCode,
    fxSpreadBps: readNum(r, 'fxSpreadBps', 'fx_spread_bps', 0),
    customRates: parseCustomRatesJson(readStr(r, 'customRatesJson', 'custom_rates_json', '{}')),
    dashboardMsgId: readNullableNum(r, 'dashboardMsgId', 'dashboard_msg_id'),
    createdAt: toEpochSec(r['createdAt'] ?? r['created_at']),
  };
}

function mapHistory(r: Record<string, unknown>): FxHistoryPoint {
  return {
    bucketKey: readStr(r, 'bucketKey', 'bucket_key', ''),
    dateKey: readStr(r, 'dateKey', 'date_key', ''),
    ratesToUah: {
      UAH: 1,
      USD: readNum(r, 'usdX10000', 'usd_x10000', 0) / 10000,
      EUR: readNum(r, 'eurX10000', 'eur_x10000', 0) / 10000,
      GBP: readNum(r, 'gbpX10000', 'gbp_x10000', 0) / 10000,
      PLN: readNum(r, 'plnX10000', 'pln_x10000', 0) / 10000,
    },
    source: readStr(r, 'source', 'source', 'live-nbu') as RateSource,
    recordedAt: readNum(r, 'recordedAt', 'recorded_at', 0),
  };
}

function compactPatch(patch: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(patch)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

function readCount(row: Record<string, unknown> | undefined, field: string): number | null {
  if (row == null) return null;
  const val = row[field] ?? Object.values(row)[0];
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function createFxRepo(
  db: DbLike,
  tables: FxSchemaTables,
  ops: FxOrmOps,
  nowSecFn: () => number = () => Math.floor(Date.now() / 1000),
  rawSql?: (strings: TemplateStringsArray, ...values: unknown[]) => unknown
): FxRepoPort {
  const orm = createNodelinqOrm(db);
  const { users, fxRateHistory } = tables;

  return {
    async ensureUser(input) {
      const existing = await orm.findFirst({
        table: users,
        where: ops.eq(users['id'], input.id),
        mapRow: mapUser,
      });
      if (existing.kind !== ResultKind.Ok) return existing;
      if (existing.value !== null) return resultOk(existing.value);
      return orm.insertOne({
        table: users,
        values: {
          id: input.id,
          chatId: input.chatId,
          locale: input.locale,
          fxSpreadBps: 0,
          customRatesJson: '{}',
          createdAt: new Date(nowSecFn() * 1000),
        },
        mapRow: mapUser,
      });
    },

    getUserById(userId) {
      return orm.findFirst({
        table: users,
        where: ops.eq(users['id'], userId),
        mapRow: mapUser,
      });
    },

    async updateUserSettings(userId, patch) {
      const res = await orm.updateRows({
        table: users,
        set: compactPatch(patch as Record<string, unknown>),
        where: ops.eq(users['id'], userId),
        mapRow: mapUser,
      });
      if (res.kind !== ResultKind.Ok) return res;
      const first = res.value[0];
      return first != null ? resultOk(first) : resultErr(ErrorCode.NotFound);
    },

    upsertSnapshot(snapshot) {
      const values = {
        bucketKey: snapshot.bucketKey,
        dateKey: snapshot.dateKey,
        usdX10000: Math.round(snapshot.ratesToUah.USD * 10000),
        eurX10000: Math.round(snapshot.ratesToUah.EUR * 10000),
        gbpX10000: Math.round(snapshot.ratesToUah.GBP * 10000),
        plnX10000: Math.round(snapshot.ratesToUah.PLN * 10000),
        source: snapshot.source,
        recordedAt: snapshot.recordedAt,
      };
      return orm.insertOne({
        table: fxRateHistory,
        values,
        onConflictUpdate: {
          target: fxRateHistory['bucketKey'],
          set: {
            usdX10000: values.usdX10000,
            eurX10000: values.eurX10000,
            gbpX10000: values.gbpX10000,
            plnX10000: values.plnX10000,
            source: values.source,
            recordedAt: values.recordedAt,
          },
        },
        mapRow: mapHistory,
      });
    },

    listHistorySince(sinceUnixSec, limit) {
      return orm.findMany({
        table: fxRateHistory,
        where: ops.gte(fxRateHistory['recordedAt'], sinceUnixSec),
        orderBy: ops.asc(fxRateHistory['recordedAt']),
        limit,
        mapRow: mapHistory,
      });
    },

    async pruneOldHourlySnapshots(cutoffUnixSec) {
      const oldRes = await orm.findMany({
        table: fxRateHistory,
        where: ops.lt(fxRateHistory['recordedAt'], cutoffUnixSec),
        orderBy: ops.desc(fxRateHistory['recordedAt']),
        mapRow: mapHistory,
      });
      if (oldRes.kind !== ResultKind.Ok) return oldRes;
      const keepBuckets = new Set<string>();
      const dropBuckets: string[] = [];
      for (const row of oldRes.value) {
        if (!keepBuckets.has(row.dateKey)) {
          keepBuckets.add(row.dateKey);
        } else {
          dropBuckets.push(row.bucketKey);
        }
      }
      let deleted = 0;
      for (const bucketKey of dropBuckets) {
        const res = await orm.deleteRows({
          table: fxRateHistory,
          where: ops.eq(fxRateHistory['bucketKey'], bucketKey),
        });
        if (res.kind === ResultKind.Ok) deleted += res.value;
      }
      return resultOk(deleted);
    },

    async getStorageStats() {
      const usersRes = await orm.findMany({ table: users, mapRow: mapUser });
      const histRes = await orm.findMany({
        table: fxRateHistory,
        orderBy: ops.asc(fxRateHistory['recordedAt']),
        mapRow: mapHistory,
      });
      const usersCount = usersRes.kind === ResultKind.Ok ? usersRes.value.length : 0;
      const histRows = histRes.kind === ResultKind.Ok ? histRes.value : [];
      const historyCount = histRows.length;
      const estimatedBytes = usersCount * 160 + historyCount * 130;

      let dbSizeBytes: number | null = null;
      let sizeMode: DbStorageStats['sizeMode'] = 'estimated';

      if (db.get != null && rawSql != null) {
        try {
          const pcRow = await db.get(rawSql`PRAGMA page_count`);
          const psRow = await db.get(rawSql`PRAGMA page_size`);
          const pageCount = readCount(pcRow, 'page_count');
          const pageSize = readCount(psRow, 'page_size');
          if (pageCount != null && pageSize != null && pageSize > 0) {
            dbSizeBytes = pageCount * pageSize;
            sizeMode = 'exact-sqlite';
          }
        } catch {
          dbSizeBytes = null;
          sizeMode = 'estimated';
        }
      }

      return resultOk({
        usersCount,
        historyCount,
        dbSizeBytes,
        estimatedBytes,
        sizeMode,
        oldestAt: histRows.length > 0 ? histRows[0]!.recordedAt : null,
        newestAt: histRows.length > 0 ? histRows[histRows.length - 1]!.recordedAt : null,
      });
    },
  };
}
