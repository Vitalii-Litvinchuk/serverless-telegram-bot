/**
 * @decision DR-010
 * Telegram Serverless endpoint: endpoints/getFxState.js
 */
import { EndpointError } from 'sdk';
import { FxEndpointErrorCode } from '../contracts/fx.contract.ts';
import type { FxStateDTO } from '../contracts/fx.contract.ts';
import { ResultKind } from '../contracts/result.contract.ts';
import { buildFxState, createFxDeps } from './create-fx-deps.root.ts';
import type { FxRuntimeDeps } from './create-fx-deps.root.ts';

export function createGetFxStateEndpoint(deps: Pick<FxRuntimeDeps, 'repo' | 'fx' | 'clock'>) {
  return async function getFxState(
    _input: Record<string, unknown>,
    ctx: { readonly initData?: { readonly user?: { readonly id?: number } } }
  ): Promise<FxStateDTO> {
    const userId = ctx?.initData?.user?.id;
    if (userId == null || !Number.isInteger(userId) || userId <= 0) {
      throw new EndpointError('Unauthorized', { code: FxEndpointErrorCode.Unauthorized });
    }
    const res = await buildFxState(deps, userId, userId, 'no');
    if (res.kind !== ResultKind.Ok) {
      throw new EndpointError('Storage failure', { code: FxEndpointErrorCode.StorageFailure });
    }
    return res.value;
  };
}

export default async function (
  input: Record<string, unknown>,
  ctx: { readonly initData?: { readonly user?: { readonly id?: number } } }
): Promise<FxStateDTO> {
  const deps = await createFxDeps();
  return createGetFxStateEndpoint(deps)(input, ctx);
}
