import { ResultKind } from '../contracts/result.contract.ts';
import type { Result } from '../contracts/result.contract.ts';

export function resultErr<E>(error: E): Result<never, E> {
  return { kind: ResultKind.Err, error };
}
