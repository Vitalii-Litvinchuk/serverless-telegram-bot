import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'tgcloud');

/**
 * Bundles PulseFX TypeScript entrypoints into flat Telegram Serverless ESM modules.
 */
export async function buildTgCloud() {
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const entryPoints = {
    schema: path.join(ROOT, 'src', 'shell', 'orm', 'fx-schema.adapter.ts'),
    'handlers/message': path.join(ROOT, 'src', 'composition', 'handle-fx-message.root.ts'),
    'handlers/callback_query': path.join(ROOT, 'src', 'composition', 'handle-fx-callback.root.ts'),
    'tasks/recordFxSnapshot': path.join(ROOT, 'src', 'composition', 'run-record-fx.root.ts'),
    'endpoints/getFxState': path.join(ROOT, 'src', 'composition', 'endpoint-fx-state.root.ts'),
    'endpoints/updateFxSettings': path.join(ROOT, 'src', 'composition', 'endpoint-fx-settings.root.ts'),
    'endpoints/getSystemInfo': path.join(ROOT, 'src', 'composition', 'endpoint-fx-system.root.ts'),
  };

  await build({
    entryPoints,
    outdir: OUT_DIR,
    bundle: true,
    splitting: false,
    format: 'esm',
    platform: 'neutral',
    target: 'es2024',
    external: ['sdk', 'sdk/db'],
    define: {
      'process.env.NODE_ENV': '"production"',
      'process.env': '{}',
      Buffer: '__tgBuffer',
      Iterator: '__tgIterator',
    },
    banner: {
      js: 'const __tgBuffer = typeof globalThis.Buffer !== "undefined" ? globalThis.Buffer : { isBuffer: () => false };\nconst __tgIterator = typeof globalThis.Iterator !== "undefined" ? globalThis.Iterator : undefined;',
    },
    alias: {
      'node:stream': path.join(ROOT, 'src', 'shell', 'shims', 'empty-stream.shim.ts'),
      stream: path.join(ROOT, 'src', 'shell', 'shims', 'empty-stream.shim.ts'),
      'node:util': path.join(ROOT, 'src', 'shell', 'shims', 'empty-util.shim.ts'),
      util: path.join(ROOT, 'src', 'shell', 'shims', 'empty-util.shim.ts'),
    },
    minify: true,
    treeShaking: true,
    logLevel: 'info',
    mainFields: ['module', 'main'],
    conditions: ['import', 'module', 'default'],
  });
}

await buildTgCloud();
