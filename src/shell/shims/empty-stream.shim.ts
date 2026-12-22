/**
 * V8-safe shim for `node:stream` used only when tree-shaking `@nodelinq/async`
 * for Telegram Serverless isolates where Node streams do not exist.
 */
export class Readable {
  static [Symbol.hasInstance](): boolean {
    return false;
  }
}
