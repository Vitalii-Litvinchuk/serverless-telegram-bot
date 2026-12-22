import { ResultKind } from '../contracts/result.contract.ts';
import type { Result } from '../contracts/result.contract.ts';

export function resultOk<T>(value: T): Result<T, never> {
  return { kind: ResultKind.Ok, value };
}
