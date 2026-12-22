import { ErrorCode } from '../contracts/result.contract.ts';
import type { Result } from '../contracts/result.contract.ts';
import { resultErr } from './result-err.ts';
import { resultOk } from './result-ok.ts';

export function guardNonEmptyString(
  raw: string | null | undefined,
  maxLength = 120
): Result<string, ErrorCode> {
  if (raw == null || typeof raw !== 'string') {
    return resultErr(ErrorCode.NullOrUndefined);
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > maxLength) {
    return resultErr(ErrorCode.InvalidInput);
  }
  return resultOk(trimmed);
}
