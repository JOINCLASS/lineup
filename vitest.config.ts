import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { globalSetup: ['tests/globalSetup.ts'], maxWorkers: 4, root: '.', testTimeout: 30000, hookTimeout: 30000, include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx', 'tests/e2e/*.spec.ts', 'src/**/*.test.ts'] },
});
