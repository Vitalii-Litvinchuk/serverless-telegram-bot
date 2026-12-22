/**
 * Client-side RPC bridge for SolidJS 2.0 Mini App calling Telegram.WebApp.Serverless.call.
 */
import { FxEndpointErrorCode } from '../contracts/fx.contract.ts';
import type { Result } from '../contracts/result.contract.ts';
import { resultErr } from '../shared/result-err.ts';
import { resultOk } from '../shared/result-ok.ts';

export interface TelegramWebAppContext {
  readonly colorScheme: 'light' | 'dark';
  readonly hasServerless: 'yes' | 'no';
  readonly localeHint: 'uk' | 'en';
}

interface TgWebAppGlobal {
  readonly initData?: string;
  readonly colorScheme?: 'light' | 'dark';
  readonly initDataUnsafe?: { readonly user?: { readonly language_code?: string } };
  readonly Serverless?: {
    call(
      endpoint: string,
      payload: Record<string, unknown>,
      callback: (
        err: { readonly message?: string; readonly type?: string; readonly parameters?: { readonly code?: string } } | null,
        res?: unknown
      ) => void
    ): void;
  };
  ready?: () => void;
  expand?: () => void;
}

function getWebApp(): TgWebAppGlobal | null {
  const g = globalThis as unknown as { Telegram?: { WebApp?: TgWebAppGlobal } };
  return g.Telegram?.WebApp ?? null;
}

export function getTelegramWebAppContext(): TelegramWebAppContext {
  const wa = getWebApp();
  wa?.ready?.();
  wa?.expand?.();
  const lang = wa?.initDataUnsafe?.user?.language_code ?? '';
  return {
    colorScheme: wa?.colorScheme === 'dark' ? 'dark' : 'light',
    hasServerless: wa?.Serverless != null ? 'yes' : 'no',
    localeHint: lang.startsWith('en') ? 'en' : 'uk',
  };
}

export async function callServerlessEndpoint<T>(
  endpointName: string,
  payload: Record<string, unknown>,
  localFallback?: (name: string, body: Record<string, unknown>) => Promise<Result<T, FxEndpointErrorCode>>
): Promise<Result<T, FxEndpointErrorCode>> {
  const wa = getWebApp();
  const hasInitData = (wa?.initData ?? '').length > 0;
  if (wa?.Serverless != null && hasInitData) {
    return new Promise<Result<T, FxEndpointErrorCode>>((resolve) => {
      try {
        wa.Serverless!.call(endpointName, payload, (err, res) => {
          if (err != null) {
            const rawCode = err.parameters?.code ?? err.type ?? FxEndpointErrorCode.InternalError;
            resolve(resultErr(rawCode as FxEndpointErrorCode));
            return;
          }
          resolve(resultOk(res as T));
        });
      } catch {
        resolve(resultErr(FxEndpointErrorCode.InternalError));
      }
    });
  }
  if (localFallback != null) {
    return localFallback(endpointName, payload);
  }
  return resultErr(FxEndpointErrorCode.Unauthorized);
}
