/**
 * @decision DR-006
 * Simplest typed ORM facade over native Telegram Serverless Drizzle-like sdk/db.
 * Every row mapping and cursor stream runs through @nodelinq/core/bridge and @nodelinq/async.
 */
import '@nodelinq/core/bridge';
import { asyncFromBatches } from '@nodelinq/async';
import { ErrorCode } from '../../contracts/result.contract.ts';
import type { Result } from '../../contracts/result.contract.ts';
import { resultErr } from '../../shared/result-err.ts';
import { resultOk } from '../../shared/result-ok.ts';

export interface DbLike {
  select(): any;
  insert(tbl: unknown): any;
  update(tbl: unknown): any;
  delete(tbl: unknown): any;
  get?(query: unknown): Promise<Record<string, unknown> | undefined>;
}

export interface NodelinqOrmFacade {
  findMany<TEntity>(input: {
    readonly table: unknown;
    readonly where?: unknown;
    readonly orderBy?: unknown;
    readonly limit?: number;
    readonly mapRow: (row: Record<string, unknown>) => TEntity;
  }): Promise<Result<ReadonlyArray<TEntity>, ErrorCode>>;
  findFirst<TEntity>(input: {
    readonly table: unknown;
    readonly where: unknown;
    readonly orderBy?: unknown;
    readonly mapRow: (row: Record<string, unknown>) => TEntity;
  }): Promise<Result<TEntity | null, ErrorCode>>;
  insertOne<TEntity>(input: {
    readonly table: unknown;
    readonly values: Record<string, unknown>;
    readonly onConflictUpdate?: { readonly target: unknown; readonly set: Record<string, unknown> };
    readonly mapRow: (row: Record<string, unknown>) => TEntity;
  }): Promise<Result<TEntity, ErrorCode>>;
  updateRows<TEntity>(input: {
    readonly table: unknown;
    readonly set: Record<string, unknown>;
    readonly where: unknown;
    readonly mapRow: (row: Record<string, unknown>) => TEntity;
  }): Promise<Result<ReadonlyArray<TEntity>, ErrorCode>>;
  deleteRows(input: {
    readonly table: unknown;
    readonly where: unknown;
  }): Promise<Result<number, ErrorCode>>;
  streamBatches<TEntity>(input: {
    readonly fetchBatch: (afterId: number, limit: number) => Promise<ReadonlyArray<Record<string, unknown>>>;
    readonly batchSize: number;
    readonly getId: (row: Record<string, unknown>) => number;
    readonly mapRow: (row: Record<string, unknown>) => TEntity;
  }): AsyncIterable<ReadonlyArray<TEntity>>;
}

export function createNodelinqOrm(db: DbLike): NodelinqOrmFacade {
  return {
    async findMany(input) {
      try {
        let q = db.select().from(input.table);
        if (input.where !== undefined) q = q.where(input.where);
        if (input.orderBy !== undefined) q = q.orderBy(input.orderBy);
        if (input.limit !== undefined) q = q.limit(input.limit);
        const rows = (await q.all()) as ReadonlyArray<Record<string, unknown>>;
        return resultOk(rows.$.select((r) => input.mapRow(r)).$);
      } catch (err) {
        console.error('[orm]', err);
        return resultErr(ErrorCode.StorageFailure);
      }
    },

    async findFirst(input) {
      try {
        let q = db.select().from(input.table).where(input.where);
        if (input.orderBy !== undefined) q = q.orderBy(input.orderBy);
        const row = (await q.limit(1).get()) as Record<string, unknown> | undefined;
        if (row == null) return resultOk(null);
        return resultOk(input.mapRow(row));
      } catch (err) {
        console.error('[orm]', err);
        return resultErr(ErrorCode.StorageFailure);
      }
    },

    async insertOne(input) {
      try {
        let q = db.insert(input.table).values(input.values);
        if (input.onConflictUpdate !== undefined) {
          q = q.onConflictDoUpdate(input.onConflictUpdate);
        }
        const rows = (await q.returning()) as ReadonlyArray<Record<string, unknown>>;
        const row = rows[0];
        if (row == null) return resultErr(ErrorCode.StorageFailure);
        return resultOk(input.mapRow(row));
      } catch (err) {
        console.error('[orm]', err);
        return resultErr(ErrorCode.StorageFailure);
      }
    },

    async updateRows(input) {
      try {
        const rows = (await db
          .update(input.table)
          .set(input.set)
          .where(input.where)
          .returning()) as ReadonlyArray<Record<string, unknown>>;
        return resultOk(rows.$.select((r) => input.mapRow(r)).$);
      } catch (err) {
        console.error('[orm]', err);
        return resultErr(ErrorCode.StorageFailure);
      }
    },

    async deleteRows(input) {
      try {
        const rows = (await db.delete(input.table).where(input.where).returning()) as ReadonlyArray<
          Record<string, unknown>
        >;
        return resultOk(rows.length);
      } catch (err) {
        console.error('[orm]', err);
        return resultErr(ErrorCode.StorageFailure);
      }
    },

    streamBatches(input) {
      async function* rawCursor(): AsyncGenerator<ReadonlyArray<Record<string, unknown>>> {
        let afterId = 0;
        const size = Math.max(1, Math.trunc(input.batchSize));
        while (true) {
          const rows = await input.fetchBatch(afterId, size);
          if (rows.length === 0) return;
          yield rows;
          if (rows.length < size) return;
          const tail = rows[rows.length - 1];
          if (tail == null) return;
          afterId = input.getId(tail);
        }
      }
      const seq = asyncFromBatches(rawCursor(), { batchSize: input.batchSize });
      return (async function* mappedBatches() {
        const buffer: ReturnType<typeof input.mapRow>[] = [];
        for await (const rawRow of seq) {
          buffer.push(input.mapRow(rawRow));
          if (buffer.length >= input.batchSize) {
            yield buffer.$.$;
            buffer.length = 0;
          }
        }
        if (buffer.length > 0) {
          yield buffer.$.$;
        }
      })();
    },
  };
}
