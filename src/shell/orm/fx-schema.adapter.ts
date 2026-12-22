/**
 * @decision DR-010
 * Compact Telegram Serverless SQLite schema (sdk/db) for PulseFX.
 * One wide row per snapshot (~130B incl. indexes -> ~94 KB/30d hourly + ~47 KB/yr daily).
 */
import { index, integer, sql, table, text, uniqueIndex } from 'sdk/db';

export const users = table(
  'fx_users',
  {
    id: integer('id').primaryKey(),
    chatId: integer('chat_id').notNull(),
    locale: text('locale').notNull().default('uk'),
    fxSpreadBps: integer('fx_spread_bps').notNull().default(0),
    customRatesJson: text('custom_rates_json').notNull().default('{}'),
    dashboardMsgId: integer('dashboard_msg_id'),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  () => ({})
);

export const fxRateHistory = table(
  'fx_rate_history',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    bucketKey: text('bucket_key').notNull(),
    dateKey: text('date_key').notNull(),
    usdX10000: integer('usd_x10000').notNull(),
    eurX10000: integer('eur_x10000').notNull(),
    gbpX10000: integer('gbp_x10000').notNull(),
    plnX10000: integer('pln_x10000').notNull(),
    source: text('source').notNull().default('live-nbu'),
    recordedAt: integer('recorded_at').notNull(),
  },
  (t) => ({
    uqFxBucket: uniqueIndex('uq_fx_history_bucket').on(t['bucketKey']),
    idxFxDate: index('idx_fx_history_date').on(t['dateKey']),
    idxFxRecorded: index('idx_fx_history_recorded').on(t['recordedAt']),
  })
);
