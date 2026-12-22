/**
 * @decision DR-010
 * Telegram Serverless endpoint: endpoints/updateFxSettings.js
 */
import { EndpointError } from 'sdk';
import { FOREIGN_CURRENCIES, FX_CONFIG } from '../config/fx.config.ts';
import { FxEndpointErrorCode } from '../contracts/fx.contract.ts';
import type { CurrencyCode, FxStateDTO, UpdateFxSettingsInput } from '../contracts/fx.contract.ts';
import { ResultKind } from '../contracts/result.contract.ts';
import { buildFxState, createFxDeps } from './create-fx-deps.root.ts';
import type { FxRuntimeDeps } from './create-fx-deps.root.ts';

function normalizeCustomRates(
  existing: Readonly<Partial<Record<CurrencyCode, number>>>,
  patch: Readonly<Partial<Record<CurrencyCode, number | null>>>
): Readonly<Partial<Record<CurrencyCode, number>>> {
  const out: Partial<Record<CurrencyCode, number>> = { ...existing };
  for (const cur of FOREIGN_CURRENCIES) {
    if (!(cur in patch)) continue;
    const val = patch[cur];
    if (val === null) {
      delete out[cur];
    } else if (typeof val === 'number' && Number.isFinite(val) && val > 0 && val <= FX_CONFIG.maxCustomRate) {
      out[cur] = Math.round(val * 10000) / 10000;
    }
  }
  return out;
}

export function createUpdateFxSettingsEndpoint(deps: Pick<FxRuntimeDeps, 'repo' | 'fx' | 'clock'>) {
  return async function updateFxSettings(
    input: UpdateFxSettingsInput,
    ctx: { readonly initData?: { readonly user?: { readonly id?: number } } }
  ): Promise<FxStateDTO> {
    const userId = ctx?.initData?.user?.id;
    if (userId == null || !Number.isInteger(userId) || userId <= 0) {
      throw new EndpointError('Unauthorized', { code: FxEndpointErrorCode.Unauthorized });
    }
    const userRes = await deps.repo.ensureUser({ id: userId, chatId: userId, locale: 'uk' });
    if (userRes.kind !== ResultKind.Ok) {
      throw new EndpointError('Storage failure', { code: FxEndpointErrorCode.StorageFailure });
    }
    const patch: {
      locale?: 'uk' | 'en';
      fxSpreadBps?: number;
      customRatesJson?: string;
    } = {};
    if (input.locale === 'uk' || input.locale === 'en') {
      patch.locale = input.locale;
    }
    if (typeof input.fxSpreadBps === 'number' && Number.isFinite(input.fxSpreadBps)) {
      patch.fxSpreadBps = Math.min(Math.max(Math.round(input.fxSpreadBps), 0), FX_CONFIG.maxFxSpreadBps);
    }
    if (input.customRates != null) {
      const merged = normalizeCustomRates(userRes.value.customRates, input.customRates);
      patch.customRatesJson = JSON.stringify(merged);
    }
    if (Object.keys(patch).length > 0) {
      const upd = await deps.repo.updateUserSettings(userId, patch);
      if (upd.kind !== ResultKind.Ok) {
        throw new EndpointError('Storage failure', { code: FxEndpointErrorCode.StorageFailure });
      }
    }
    const stateRes = await buildFxState(
      deps,
      userId,
      userId,
      input.forceRefreshFx === 'yes' ? 'yes' : 'no'
    );
    if (stateRes.kind !== ResultKind.Ok) {
      throw new EndpointError('Storage failure', { code: FxEndpointErrorCode.StorageFailure });
    }
    return stateRes.value;
  };
}

export default async function (
  input: UpdateFxSettingsInput,
  ctx: { readonly initData?: { readonly user?: { readonly id?: number } } }
): Promise<FxStateDTO> {
  const deps = await createFxDeps();
  return createUpdateFxSettingsEndpoint(deps)(input, ctx);
}
