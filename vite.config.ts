import { defineConfig } from 'vite';
import solidPlugin from '@solidjs/vite-plugin';
import path from 'node:path';

export default defineConfig({
  plugins: [solidPlugin()],
  resolve: {
    alias: {
      'node:util': path.resolve(process.cwd(), 'src/shell/shims/empty-util.shim.ts'),
      'node:stream': path.resolve(process.cwd(), 'src/shell/shims/empty-stream.shim.ts'),
    },
  },
  define: {
    'process.env.NODE_ENV': '"production"',
    'process.env': '{}',
    Buffer: 'globalThis.__tgBuffer',
    Iterator: 'globalThis.__tgIterator',
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
  },
  server: {
    port: 5173,
    strictPort: false,
  },
});
