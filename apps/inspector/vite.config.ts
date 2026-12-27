import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const dir = fileURLToPath(new URL('.', import.meta.url));
const rootDir = resolve(dir, '../..');

export default defineConfig({
  base: process.env.VITE_BASE_PATH || './',
  resolve: {
    alias: {
      '@opendgbl/core': resolve(rootDir, 'packages/core/src/index.ts'),
      '@opendgbl/scaffold': resolve(rootDir, 'packages/scaffold/src/index.ts'),
      '@opendgbl/exporters': resolve(rootDir, 'packages/exporters/src/index.ts'),
    },
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
    emptyOutDir: true,
  },
});
