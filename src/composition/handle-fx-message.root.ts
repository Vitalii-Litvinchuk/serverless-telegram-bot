/**
 * @decision DR-010
 * Telegram Serverless handlers/message.js — clean NBU FX card & quick calculator reply.
 */
import { FOREIGN_CURRENCIES } from '../config/fx.config.ts';
import type { FxStateDTO, LocaleCode } from '../contracts/fx.contract.ts';
import { ResultKind } from '../contracts/result.contract.ts';
import { convertFxAmount } from '../core/convert-fx-amount.atom.ts';
import { buildFxState, createFxDeps } from './create-fx-deps.root.ts';
import type { FxRuntimeDeps } from './create-fx-deps.root.ts';

export interface IncomingMessage {
  readonly message_id?: number;
  readonly text?: string;
  readonly chat?: { readonly id?: number };
  readonly from?: { readonly id?: number; readonly language_code?: string };
}

function detectLocale(langCode: string | undefined): LocaleCode {
  return langCode != null && langCode.toLowerCase().startsWith('en') ? 'en' : 'uk';
}

export function renderFxCard(state: FxStateDTO, miniAppUrl: string, customAmount?: number) {
  const isUk = state.user.locale === 'uk';
  const lines: string[] = [isUk ? '<b>PulseFX · Курси НБУ → ₴</b>' : '<b>PulseFX · NBU Rates → ₴</b>', ''];
  for (const cur of FOREIGN_CURRENCIES) {
    const rate = state.ratesToUah[cur];
    const delta = state.changes24h[cur];
    const arrow = delta > 0 ? '▲' : delta < 0 ? '▼' : '·';
    const dStr = delta === 0 ? '0.00' : `${delta > 0 ? '+' : ''}${delta.toFixed(2)}`;
    lines.push(`<b>${cur}</b>: <code>${rate.toFixed(2)} ₴</code>  (${arrow} ${dStr})`);
  }
  if (customAmount != null && customAmount > 0) {
    lines.push('');
    lines.push(isUk ? `<b>Конвертація ${customAmount}:</b>` : `<b>Convert ${customAmount}:</b>`);
    const usd = convertFxAmount({ amount: customAmount, from: 'USD', to: 'UAH', ratesToUah: state.ratesToUah });
    const eur = convertFxAmount({ amount: customAmount, from: 'EUR', to: 'UAH', ratesToUah: state.ratesToUah });
    if (usd.kind === ResultKind.Ok) lines.push(`${customAmount} USD = <code>${usd.value.converted.toFixed(2)} ₴</code>`);
    if (eur.kind === ResultKind.Ok) lines.push(`${customAmount} EUR = <code>${eur.value.converted.toFixed(2)} ₴</code>`);
  }
  if (state.rateSource === 'fallback-stale') {
    lines.push('');
    lines.push(isUk ? '⚠️ Резервний курс (НБУ тимчасово недоступний).' : '⚠️ Fallback rate (NBU temporarily unavailable).');
  }
  return {
    text: lines.join('\n'),
    parse_mode: 'HTML',
    reply_markup: {
      inline_keyboard: [
        [{ text: isUk ? '📱 Відкрити PulseFX' : '📱 Open PulseFX', web_app: { url: miniAppUrl } }],
        [
          { text: '🔄 Оновити', callback_data: 'fx:ref' },
          { text: '$100 → ₴', callback_data: 'fx:q:100' },
          { text: isUk ? 'EN' : 'UK', callback_data: 'fx:lang' },
        ],
      ],
    },
  };
}

export function createFxMessageHandler(deps: Pick<FxRuntimeDeps, 'repo' | 'fx' | 'api' | 'clock' | 'miniAppUrl'>) {
  return async function handleMessage(msg: IncomingMessage): Promise<void> {
    const userId = msg.from?.id;
    const chatId = msg.chat?.id ?? userId;
    if (userId == null || chatId == null) return;
    await deps.repo.ensureUser({ id: userId, chatId, locale: detectLocale(msg.from?.language_code) });
    const stateRes = await buildFxState(deps, userId, chatId, 'no');
    if (stateRes.kind !== ResultKind.Ok) return;
    const rawNum = Number((msg.text ?? '').trim().replace(',', '.').replace(/[^0-9.]/g, ''));
    const customAmount = Number.isFinite(rawNum) && rawNum > 0 && rawNum <= 10000000 ? rawNum : undefined;
    const card = renderFxCard(stateRes.value, deps.miniAppUrl, customAmount);
    await deps.api.sendMessage({ chat_id: chatId, ...card });
  };
}

export default async function (msg: IncomingMessage): Promise<void> {
  const deps = await createFxDeps();
  await createFxMessageHandler(deps)(msg);
}
