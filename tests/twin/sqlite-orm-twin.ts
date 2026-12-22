/**
 * Minimal Drizzle-like ORM Digital Twin powered by native Node.js 24 `node:sqlite`.
 * Matches `sdk/db` semantics (`PRAGMA foreign_keys = OFF`, returning, eq/and/gt/lte/asc/desc).
 */
import { DatabaseSync } from 'node:sqlite';
import type { SQLInputValue } from 'node:sqlite';

export interface TwinCol {
  readonly __table: string;
  readonly __col: string;
}

export interface TwinCond {
  readonly sql: string;
  readonly params: ReadonlyArray<SQLInputValue>;
}

export function twinOps() {
  return {
    eq(col: unknown, val: unknown): TwinCond {
      const c = col as TwinCol;
      return { sql: `"${c.__col}" = ?`, params: [val as SQLInputValue] };
    },
    gt(col: unknown, val: unknown): TwinCond {
      const c = col as TwinCol;
      return { sql: `"${c.__col}" > ?`, params: [val as SQLInputValue] };
    },
    lte(col: unknown, val: unknown): TwinCond {
      const c = col as TwinCol;
      return { sql: `"${c.__col}" <= ?`, params: [val as SQLInputValue] };
    },
    and(...conds: unknown[]): TwinCond {
      const list = conds as TwinCond[];
      return {
        sql: list.map((c) => `(${c.sql})`).join(' AND '),
        params: list.flatMap((c) => c.params),
      };
    },
    asc(col: unknown): { readonly sql: string } {
      const c = col as TwinCol;
      return { sql: `"${c.__col}" ASC` };
    },
    desc(col: unknown): { readonly sql: string } {
      const c = col as TwinCol;
      return { sql: `"${c.__col}" DESC` };
    },
  };
}

function toSnakeCase(camel: string): string {
  return camel.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`);
}

function toSqlValue(v: unknown): SQLInputValue {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return Math.floor(v.getTime() / 1000);
  if (typeof v === 'string' || typeof v === 'number' || typeof v === 'bigint') return v;
  return String(v);
}

function assertTimestampDate(key: string, val: unknown): void {
  if ((key === 'createdAt' || key === 'recordedAt') && val !== undefined && !(val instanceof Date)) {
    throw new TypeError(`Column ${key} uses mode:'timestamp' and expects a Date instance (got ${typeof val})`);
  }
}

export function createSqliteOrmTwin() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = OFF;');
  sqlite.exec(`
    CREATE TABLE users (
      id INTEGER PRIMARY KEY,
      chat_id INTEGER NOT NULL,
      base_currency TEXT NOT NULL DEFAULT 'UAH',
      locale TEXT NOT NULL DEFAULT 'uk',
      tz_name TEXT NOT NULL DEFAULT 'Europe/Kyiv',
      tz_offset_min INTEGER NOT NULL DEFAULT 120,
      remind_hour INTEGER NOT NULL DEFAULT 9,
      fx_spread_bps INTEGER NOT NULL DEFAULT 0,
      custom_rates_json TEXT NOT NULL DEFAULT '{}',
      notifications_paused INTEGER NOT NULL DEFAULT 0,
      dashboard_msg_id INTEGER,
      created_at INTEGER NOT NULL DEFAULT (unixepoch())
    );
    CREATE TABLE subscriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'other',
      amount_minor INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'USD',
      cycle TEXT NOT NULL DEFAULT 'monthly',
      next_billing_at INTEGER NOT NULL,
      remind_days_before INTEGER NOT NULL DEFAULT 2,
      last_reminded_cycle INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active',
      archived_at INTEGER,
      version INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL DEFAULT (unixepoch())
    );
    CREATE TABLE payment_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      sub_id INTEGER NOT NULL,
      amount_minor INTEGER NOT NULL,
      currency TEXT NOT NULL,
      action TEXT NOT NULL,
      prev_next_billing_at INTEGER,
      prev_cycle TEXT,
      reverted_at INTEGER,
      recorded_at INTEGER NOT NULL DEFAULT (unixepoch())
    );
  `);

  const makeTable = (name: string, cols: readonly string[]) => {
    const obj: Record<string, unknown> = { __tableName: name };
    for (const key of cols) {
      obj[key] = { __table: name, __col: toSnakeCase(key) };
    }
    return obj;
  };

  const tables = {
    users: makeTable('users', [
      'id',
      'chatId',
      'baseCurrency',
      'locale',
      'tzName',
      'tzOffsetMin',
      'remindHour',
      'fxSpreadBps',
      'customRatesJson',
      'notificationsPaused',
      'dashboardMsgId',
      'createdAt',
    ]),
    subscriptions: makeTable('subscriptions', [
      'id',
      'userId',
      'title',
      'category',
      'amountMinor',
      'currency',
      'cycle',
      'nextBillingAt',
      'remindDaysBefore',
      'lastRemindedCycle',
      'status',
      'archivedAt',
      'version',
      'createdAt',
    ]),
    paymentLogs: makeTable('payment_logs', [
      'id',
      'userId',
      'subId',
      'amountMinor',
      'currency',
      'action',
      'prevNextBillingAt',
      'prevCycle',
      'revertedAt',
      'recordedAt',
    ]),
  };

  const db = {
    select() {
      let tbl = '';
      let cond: TwinCond | undefined;
      let order: { readonly sql: string } | undefined;
      let limitVal: number | undefined;
      const chain = {
        from(t: Record<string, unknown>) {
          tbl = String(t['__tableName']);
          return chain;
        },
        where(c: TwinCond) {
          cond = c;
          return chain;
        },
        orderBy(o: { readonly sql: string }) {
          order = o;
          return chain;
        },
        limit(n: number) {
          limitVal = n;
          return chain;
        },
        async all() {
          let q = `SELECT * FROM "${tbl}"`;
          const params: SQLInputValue[] = [];
          if (cond != null) {
            q += ` WHERE ${cond.sql}`;
            params.push(...cond.params);
          }
          if (order != null) q += ` ORDER BY ${order.sql}`;
          if (limitVal != null) q += ` LIMIT ${limitVal}`;
          return sqlite.prepare(q).all(...params) as Record<string, unknown>[];
        },
        async get() {
          const rows = await chain.all();
          return rows[0];
        },
      };
      return chain;
    },
    insert(t: Record<string, unknown>) {
      const tbl = String(t['__tableName']);
      let vals: Record<string, unknown> = {};
      const chain = {
        values(v: Record<string, unknown>) {
          vals = v;
          return chain;
        },
        async returning() {
          const keys = Object.keys(vals);
          for (const k of keys) assertTimestampDate(k, vals[k]);
          const cols = keys.map((k) => `"${toSnakeCase(k)}"`).join(', ');
          const marks = keys.map(() => '?').join(', ');
          const params: SQLInputValue[] = keys.map((k) => toSqlValue(vals[k]));
          const q = `INSERT INTO "${tbl}" (${cols}) VALUES (${marks}) RETURNING *`;
          const row = sqlite.prepare(q).get(...params) as Record<string, unknown> | undefined;
          return row != null ? [row] : [];
        },
      };
      return chain;
    },
    update(t: Record<string, unknown>) {
      const tbl = String(t['__tableName']);
      let setObj: Record<string, unknown> = {};
      let cond: TwinCond | undefined;
      const chain = {
        set(s: Record<string, unknown>) {
          setObj = s;
          return chain;
        },
        where(c: TwinCond) {
          cond = c;
          return chain;
        },
        async returning() {
          const keys = Object.keys(setObj);
          for (const k of keys) assertTimestampDate(k, setObj[k]);
          const assigns = keys.map((k) => `"${toSnakeCase(k)}" = ?`).join(', ');
          const params: SQLInputValue[] = keys.map((k) => toSqlValue(setObj[k]));
          let q = `UPDATE "${tbl}" SET ${assigns}`;
          if (cond != null) {
            q += ` WHERE ${cond.sql}`;
            params.push(...cond.params);
          }
          q += ' RETURNING *';
          return sqlite.prepare(q).all(...params) as Record<string, unknown>[];
        },
      };
      return chain;
    },
    delete(t: Record<string, unknown>) {
      const tbl = String(t['__tableName']);
      let cond: TwinCond | undefined;
      const chain = {
        where(c: TwinCond) {
          cond = c;
          return chain;
        },
        async returning() {
          let q = `DELETE FROM "${tbl}"`;
          const params: SQLInputValue[] = [];
          if (cond != null) {
            q += ` WHERE ${cond.sql}`;
            params.push(...cond.params);
          }
          q += ' RETURNING *';
          return sqlite.prepare(q).all(...params) as Record<string, unknown>[];
        },
      };
      return chain;
    },
  };

  return { sqlite, db, tables, ops: twinOps() };
}
