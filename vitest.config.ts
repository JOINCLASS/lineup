import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { maxWorkers: 4, root: '.', testTimeout: 30000, hookTimeout: 30000, include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx', 'src/**/*.test.ts'] },
});
