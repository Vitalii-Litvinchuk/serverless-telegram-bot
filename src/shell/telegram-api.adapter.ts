import type { TelegramApiPort } from '../contracts/fx.contract.ts';
import { ErrorCode } from '../contracts/result.contract.ts';
import { resultErr } from '../shared/result-err.ts';
import { resultOk } from '../shared/result-ok.ts';

export interface TelegramErrorLike {
  readonly code?: number;
  readonly description?: string;
  readonly parameters?: { readonly retry_after?: number };
}

export interface InputFileCtor {
  new (data: Uint8Array, filename: string, options?: { readonly type?: string }): unknown;
}

export type TelegramApiCallFn = Record<string, (params: Record<string, unknown>) => Promise<Record<string, unknown>>>;

function classifyTelegramError(err: unknown): ErrorCode {
  const e = err as TelegramErrorLike | null | undefined;
  const code = e?.code ?? 0;
  const desc = e?.description ?? '';
  if (code === 400 && desc.includes('message is not modified')) {
    return ErrorCode.MessageNotModified;
  }
  if (code === 429) return ErrorCode.RateLimited;
  if (code === 403) return ErrorCode.BlockedByUser;
  return ErrorCode.NetworkFailure;
}

export function extractRetryAfterSec(err: unknown, fallbackSec = 5): number {
  const e = err as TelegramErrorLike | null | undefined;
  const raw = e?.parameters?.retry_after;
  return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? Math.ceil(raw) : fallbackSec;
}

export function createTelegramApiAdapter(
  api: TelegramApiCallFn,
  InputFileCls: InputFileCtor,
  onRateLimit?: (retryAfterSec: number) => void
): TelegramApiPort {
  const encoder = new TextEncoder();

  return {
    async sendMessage(params) {
      try {
        const res = await api['sendMessage']!(params);
        return resultOk({ messageId: Number(res?.['message_id'] ?? 0) });
      } catch (err) {
        const kind = classifyTelegramError(err);
        if (kind === ErrorCode.RateLimited && onRateLimit != null) {
          onRateLimit(extractRetryAfterSec(err));
        }
        return resultErr(kind);
      }
    },

    async editMessageText(params) {
      try {
        await api['editMessageText']!(params);
        return resultOk('edited');
      } catch (err) {
        const kind = classifyTelegramError(err);
        if (kind === ErrorCode.MessageNotModified) return resultOk('not-modified');
        if (kind === ErrorCode.RateLimited && onRateLimit != null) {
          onRateLimit(extractRetryAfterSec(err));
        }
        return resultErr(kind);
      }
    },

    async answerCallbackQuery(callbackQueryId, text) {
      try {
        await api['answerCallbackQuery']!({
          callback_query_id: callbackQueryId,
          ...(text != null && text.length > 0 ? { text } : {}),
        });
        return resultOk(undefined);
      } catch {
        return resultErr(ErrorCode.NetworkFailure);
      }
    },

    async deleteMessage(chatId, messageId) {
      try {
        await api['deleteMessage']!({ chat_id: chatId, message_id: messageId });
        return resultOk(undefined);
      } catch {
        return resultErr(ErrorCode.NetworkFailure);
      }
    },

    async sendDocument(input) {
      try {
        const doc = new InputFileCls(encoder.encode(input.content), input.filename, { type: input.mimeType });
        await api['sendDocument']!({
          chat_id: input.chatId,
          document: doc,
          caption: input.caption,
        });
        return resultOk(undefined);
      } catch (err) {
        return resultErr(classifyTelegramError(err));
      }
    },
  };
}
