/**
 * @decision DR-010
 * Pure cross-currency converter using effective rates anchored to UAH (₴).
 */
import type { CurrencyCode } from '../contracts/fx.contract.ts';
import { ErrorCode } from '../contracts/result.contract.ts';
import type { Result } from '../contracts/result.contract.ts';
import { resultErr } from '../shared/result-err.ts';
import { resultOk } from '../shared/result-ok.ts';

export function convertFxAmount(input: {
  readonly amount: number | null | undefined;
  readonly from: CurrencyCode | null | undefined;
  readonly to: CurrencyCode | null | undefined;
  readonly ratesToUah: Readonly<Record<CurrencyCode, number>> | null | undefined;
}): Result<{ readonly converted: number; readonly unitRate: number }, ErrorCode> {
  if (
    input.amount == null ||
    !Number.isFinite(input.amount) ||
    input.amount < 0 ||
    input.from == null ||
    input.to == null ||
    input.ratesToUah == null
  ) {
    return resultErr(ErrorCode.NullOrUndefined);
  }
  const fromRate = input.from === 'UAH' ? 1 : input.ratesToUah[input.from];
  const toRate = input.to === 'UAH' ? 1 : input.ratesToUah[input.to];
  if (!Number.isFinite(fromRate) || !Number.isFinite(toRate) || fromRate <= 0 || toRate <= 0) {
    return resultErr(ErrorCode.InvalidInput);
  }
  const unitRate = fromRate / toRate;
  const converted = input.amount * unitRate;
  return resultOk({
    converted: Math.round(converted * 100) / 100,
    unitRate: Math.round(unitRate * 10000) / 10000,
  });
}
