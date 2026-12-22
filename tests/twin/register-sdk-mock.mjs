/**
 * Node.js 24 module loader hook so `node --test` resolves Telegram Serverless
 * virtual modules (`sdk`, `sdk/db`) to lightweight no-op stubs while DI injects
 * the real Digital Twin adapters.
 */
import { registerHooks } from 'node:module';

const SDK_STUB = `
export class InputFile { constructor(data, filename, options) { this.data = data; this.filename = filename; this.type = options?.type ?? ''; } }
export class EndpointError extends Error {
  constructor(description, parameters) {
    if (typeof description !== 'string') throw new TypeError('EndpointError description must be a string');
    if (parameters !== undefined && (parameters === null || typeof parameters !== 'object' || Array.isArray(parameters))) {
      throw new TypeError('EndpointError parameters must be a plain object');
    }
    super(description);
    this.parameters = parameters;
  }
}
export const api = {};
export const cache = {};
export const kv = {};
export const tasks = {};
export const db = {};
export const fetch = globalThis.fetch;
`;

const SDK_DB_STUB = `
const noop = () => ({ primaryKey: () => noop(), notNull: () => noop(), default: () => noop(), where: () => noop(), on: () => noop() });
export const table = (name, cols) => ({ __tableName: name, ...cols });
export const integer = () => noop();
export const text = () => noop();
export const index = () => noop();
export const uniqueIndex = () => noop();
export const check = () => noop();
export const sql = () => ({});
export const eq = () => ({});
export const gt = () => ({});
export const gte = () => ({});
export const lte = () => ({});
export const lt = () => ({});
export const and = () => ({});
export const desc = () => ({});
export const asc = () => ({});
`;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'sdk' || specifier === 'sdk/db') {
      return { url: `virtual:${specifier}`, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === 'virtual:sdk') {
      return { format: 'module', source: SDK_STUB, shortCircuit: true };
    }
    if (url === 'virtual:sdk/db') {
      return { format: 'module', source: SDK_DB_STUB, shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});
