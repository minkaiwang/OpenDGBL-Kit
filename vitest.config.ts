import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const rootDir = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@opendgbl/core': resolve(rootDir, 'packages/core/src/index.ts'),
      '@opendgbl/scaffold': resolve(rootDir, 'packages/scaffold/src/index.ts'),
      '@opendgbl/exporters': resolve(rootDir, 'packages/exporters/src/index.ts'),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts', 'packages/*/tests/**/*.test.ts'],
  },
});
