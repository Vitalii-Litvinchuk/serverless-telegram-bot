/**
 * @decision DR-007
 * @decision DR-010
 * Pure effective-rate resolver: manual override > NBU * (1 + fxSpreadBps/10000) > fallback.
 */
import type { CurrencyCode, EffectiveRatesResult, RateSource } from '../contracts/fx.contract.ts';
import { ErrorCode } from '../contracts/result.contract.ts';
import type { Result } from '../contracts/result.contract.ts';
import { resultErr } from '../shared/result-err.ts';
import { resultOk } from '../shared/result-ok.ts';

const CURRENCIES: ReadonlyArray<CurrencyCode> = ['UAH', 'USD', 'EUR', 'GBP', 'PLN'];

export function resolveEffectiveRates(input: {
  readonly nbuRatesToUah: Readonly<Record<CurrencyCode, number>> | null | undefined;
  readonly baseSource: RateSource | null | undefined;
  readonly fxSpreadBps: number;
  readonly customRates: Readonly<Partial<Record<CurrencyCode, number>>> | null | undefined;
}): Result<EffectiveRatesResult, ErrorCode> {
  if (input.nbuRatesToUah == null || input.baseSource == null) {
    return resultErr(ErrorCode.NullOrUndefined);
  }
  const safeSpread = Math.min(Math.max(Number.isFinite(input.fxSpreadBps) ? input.fxSpreadBps : 0, 0), 1000);
  const multiplier = 1 + safeSpread / 10000;
  const overrides = input.customRates ?? {};

  const outRates: Record<CurrencyCode, number> = { UAH: 1, USD: 1, EUR: 1, GBP: 1, PLN: 1 };
  const outSources: Record<CurrencyCode, RateSource> = {
    UAH: input.baseSource,
    USD: input.baseSource,
    EUR: input.baseSource,
    GBP: input.baseSource,
    PLN: input.baseSource,
  };

  for (const cur of CURRENCIES) {
    if (cur === 'UAH') {
      outRates.UAH = 1;
      outSources.UAH = input.baseSource;
      continue;
    }
    const manual = overrides[cur];
    if (typeof manual === 'number' && Number.isFinite(manual) && manual > 0 && manual <= 10000) {
      outRates[cur] = Math.round(manual * 10000) / 10000;
      outSources[cur] = 'manual';
      continue;
    }
    const raw = input.nbuRatesToUah[cur];
    const scaled = raw * multiplier;
    outRates[cur] = Math.round(scaled * 10000) / 10000;
    outSources[cur] = input.baseSource;
  }

  return resultOk({ ratesToUah: outRates, sourcesByCurrency: outSources });
}
