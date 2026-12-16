import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';
const src = fileURLToPath(new URL('./src/', import.meta.url)).replace(/\\/g, '/');
export default defineConfig({
  resolve: { alias: [{ find: /^@\//, replacement: src }] },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 60000 },
});
