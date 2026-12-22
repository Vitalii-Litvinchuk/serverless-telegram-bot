/**
 * V8-safe shim for `node:util` used only when tree-shaking `@nodelinq/async`
 * for Telegram Serverless isolates.
 */
export function inspect(value: unknown): string {
  return String(value);
}
