import { ErrorCode } from '../contracts/result.contract.ts';
import type { Result } from '../contracts/result.contract.ts';
import { resultErr } from './result-err.ts';
import { resultOk } from './result-ok.ts';

export function guardPositiveInt(value: number | null | undefined): Result<number, ErrorCode> {
  if (value == null || typeof value !== 'number' || !Number.isInteger(value) || value <= 0) {
    return resultErr(ErrorCode.InvalidInput);
  }
  return resultOk(value);
}
