import { defineConfig } from 'vitest/config';

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify('0000.00.00.0') },
  test: { include: ['tests/unit/**/*.test.ts'], environment: 'node', restoreMocks: true },
});
