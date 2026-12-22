/**
 * @decision DR-006
 * @decision DR-010
 * Pure FX history slicer & stats calculator using @nodelinq/core/bridge.
 */
import '@nodelinq/core/bridge';
import type {
  ForeignCurrencyCode,
  FxHistoryPoint,
  FxHistorySummary,
  HistoryRange,
} from '../contracts/fx.contract.ts';
import { ErrorCode } from '../contracts/result.contract.ts';
import type { Result } from '../contracts/result.contract.ts';
import { resultErr } from '../shared/result-err.ts';
import { resultOk } from '../shared/result-ok.ts';

function rangeWindowSec(range: HistoryRange): number {
  switch (range) {
    case '24h':
      return 86400;
    case '7d':
      return 7 * 86400;
    case '30d':
      return 30 * 86400;
    case '90d':
      return 90 * 86400;
  }
}

function formatPointLabel(unixSec: number, range: HistoryRange): { readonly short: string; readonly full: string } {
  const iso = new Date(unixSec * 1000).toISOString();
  const dd = iso.slice(8, 10);
  const mm = iso.slice(5, 7);
  const hhmm = iso.slice(11, 16);
  const full = `${dd}.${mm} ${hhmm}`;
  const short = range === '24h' ? hhmm : `${dd}.${mm}`;
  return { short, full };
}

export function summarizeFxHistory(input: {
  readonly history: ReadonlyArray<FxHistoryPoint> | null | undefined;
  readonly currency: ForeignCurrencyCode | null | undefined;
  readonly range: HistoryRange | null | undefined;
  readonly nowSec: number | null | undefined;
}): Result<FxHistorySummary, ErrorCode> {
  if (
    input.history == null ||
    input.currency == null ||
    input.range == null ||
    input.nowSec == null ||
    !Number.isFinite(input.nowSec)
  ) {
    return resultErr(ErrorCode.NullOrUndefined);
  }
  const cutoff = input.nowSec - rangeWindowSec(input.range);
  const cur = input.currency;
  const range = input.range;

  const filtered = input.history
    .$.where((p) => p.recordedAt >= cutoff && p.ratesToUah[cur] > 0)
    .orderBy((p) => p.recordedAt).$;

  const points = filtered.$.select((p) => {
    const lbl = formatPointLabel(p.recordedAt, range);
    return {
      bucketKey: p.bucketKey,
      label: lbl.short,
      fullLabel: lbl.full,
      value: Math.round(p.ratesToUah[cur] * 10000) / 10000,
      recordedAt: p.recordedAt,
    };
  }).$;

  if (points.length === 0) {
    return resultOk({
      currency: cur,
      range,
      points: [],
      min: 0,
      max: 0,
      avg: 0,
      latest: 0,
      deltaAbs: 0,
      deltaPct: 0,
    });
  }

  const min = points.$.min((p) => p.value) ?? 0;
  const max = points.$.max((p) => p.value) ?? 0;
  const total = points.$.sum((p) => p.value);
  const avg = Math.round((total / points.length) * 10000) / 10000;
  const first = points[0]!.value;
  const latest = points[points.length - 1]!.value;
  const deltaAbs = Math.round((latest - first) * 10000) / 10000;
  const deltaPct = first > 0 ? Math.round(((latest - first) * 10000) / first) / 100 : 0;

  return resultOk({
    currency: cur,
    range,
    points,
    min,
    max,
    avg,
    latest,
    deltaAbs,
    deltaPct,
  });
}
