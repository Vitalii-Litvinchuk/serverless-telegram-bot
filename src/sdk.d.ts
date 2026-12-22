declare module 'sdk' {
  export interface InputFileOptions {
    readonly type?: string;
  }
  export class InputFile {
    constructor(data: Uint8Array, filename: string, options?: InputFileOptions);
    readonly data: Uint8Array;
    readonly filename: string;
    readonly type: string;
  }
  export const api: Record<string, (params: Record<string, unknown>) => Promise<Record<string, unknown>>>;
  export const cache: {
    get<T = unknown>(key: string): Promise<T | null>;
    set(key: string, value: unknown, options?: { readonly ttl?: number }): Promise<void>;
    add(key: string, value: unknown, options?: { readonly ttl?: number }): Promise<boolean>;
    del(key: string): Promise<void>;
  };
  export const kv: {
    get<T = unknown>(key: string, options?: { readonly consistent?: boolean }): Promise<T | null>;
    set(key: string, value: unknown, options?: { readonly ttl?: number }): Promise<void>;
    delete(key: string): Promise<void>;
  };
  export const tasks: {
    enqueue(name: string, input: Record<string, unknown>, options?: { readonly delay?: number; readonly at?: number }): Promise<void>;
  };
  export const fetch: (url: string, init?: RequestInit) => Promise<Response>;
  export const db: {
    select(fields?: Record<string, unknown>): any;
    insert(tbl: unknown): any;
    update(tbl: unknown): any;
    delete(tbl: unknown): any;
    all(query: unknown): Promise<ReadonlyArray<Record<string, unknown>>>;
    get(query: unknown): Promise<Record<string, unknown> | undefined>;
    run(query: unknown): Promise<void>;
  };
  export class EndpointError extends Error {
    readonly parameters?: Readonly<Record<string, unknown>>;
    constructor(description: string, parameters?: Readonly<Record<string, unknown>>);
  }
}

declare module 'sdk/db' {
  export function table(name: string, columns: Record<string, unknown>, extra?: (t: Record<string, any>) => Readonly<Record<string, unknown>>): any;
  export function integer(name: string, opts?: { readonly mode?: string }): any;
  export function text(name: string): any;
  export function index(name: string): { on(...cols: unknown[]): any };
  export function uniqueIndex(name: string): { on(...cols: unknown[]): any };
  export function check(name: string, expr: unknown): unknown;
  export function sql(strings: TemplateStringsArray, ...values: unknown[]): unknown;
  export function eq(col: unknown, val: unknown): unknown;
  export function gt(col: unknown, val: unknown): unknown;
  export function gte(col: unknown, val: unknown): unknown;
  export function lte(col: unknown, val: unknown): unknown;
  export function lt(col: unknown, val: unknown): unknown;
  export function and(...conds: unknown[]): unknown;
  export function desc(col: unknown): unknown;
  export function asc(col: unknown): unknown;
}
