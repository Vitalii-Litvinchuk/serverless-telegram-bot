/**
 * @decision DR-010
 * Telegram Serverless handlers/callback_query.js — handles refresh, quick convert & language toggle.
 */
import { ResultKind } from '../contracts/result.contract.ts';
import { buildFxState, createFxDeps } from './create-fx-deps.root.ts';
import type { FxRuntimeDeps } from './create-fx-deps.root.ts';
import { renderFxCard } from './handle-fx-message.root.ts';

export interface IncomingCallbackQuery {
  readonly id: string;
  readonly data?: string;
  readonly from: { readonly id: number };
  readonly message?: { readonly message_id?: number; readonly chat?: { readonly id?: number } };
}

export function createFxCallbackHandler(deps: Pick<FxRuntimeDeps, 'repo' | 'fx' | 'api' | 'clock' | 'miniAppUrl'>) {
  return async function handleCallback(cq: IncomingCallbackQuery): Promise<void> {
    const userId = cq.from.id;
    const chatId = cq.message?.chat?.id ?? userId;
    const msgId = cq.message?.message_id;
    const data = cq.data ?? '';

    let toast = '';
    let forceRefresh: 'yes' | 'no' = 'no';
    let quickAmount: number | undefined;

    if (data === 'fx:ref') {
      forceRefresh = 'yes';
      toast = 'Курси оновлено';
    } else if (data === 'fx:q:100') {
      quickAmount = 100;
    } else if (data === 'fx:lang') {
      const userRes = await deps.repo.ensureUser({ id: userId, chatId, locale: 'uk' });
      if (userRes.kind === ResultKind.Ok) {
        const nextLocale = userRes.value.locale === 'uk' ? 'en' : 'uk';
        await deps.repo.updateUserSettings(userId, { locale: nextLocale });
        toast = nextLocale === 'uk' ? 'Мова: Українська' : 'Language: English';
      }
    }

    const stateRes = await buildFxState(deps, userId, chatId, forceRefresh);
    if (stateRes.kind === ResultKind.Ok && msgId != null) {
      const card = renderFxCard(stateRes.value, deps.miniAppUrl, quickAmount);
      await deps.api.editMessageText({ chat_id: chatId, message_id: msgId, ...card });
    }
    await deps.api.answerCallbackQuery(cq.id, toast.length > 0 ? toast : undefined);
  };
}

export default async function (cq: IncomingCallbackQuery): Promise<void> {
  const deps = await createFxDeps();
  await createFxCallbackHandler(deps)(cq);
}
