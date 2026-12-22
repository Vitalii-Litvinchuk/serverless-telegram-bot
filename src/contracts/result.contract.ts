/**
 * @decision DR-001
 * Erasable-syntax-safe Result<T, E> and ErrorCode definitions.
 */
export const ResultKind = {
  Ok: 'ok',
  Err: 'err',
} as const;

export type ResultKind = (typeof ResultKind)[keyof typeof ResultKind];

export const ErrorCode = {
  NullOrUndefined: 'NULL_OR_UNDEFINED',
  InvalidInput: 'INVALID_INPUT',
  InvalidCallback: 'INVALID_CALLBACK',
  CallbackTooLong: 'CALLBACK_TOO_LONG',
  NotFound: 'NOT_FOUND',
  VersionConflict: 'VERSION_CONFLICT',
  Unauthorized: 'UNAUTHORIZED',
  Locked: 'LOCKED',
  RateLimited: 'RATE_LIMITED',
  BlockedByUser: 'BLOCKED_BY_USER',
  MessageNotModified: 'MESSAGE_NOT_MODIFIED',
  StorageFailure: 'STORAGE_FAILURE',
  NetworkFailure: 'NETWORK_FAILURE',
  InvalidArchiveState: 'INVALID_ARCHIVE_STATE',
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

export type Result<T, E = ErrorCode> =
  | { readonly kind: typeof ResultKind.Ok; readonly value: T }
  | { readonly kind: typeof ResultKind.Err; readonly error: E };
