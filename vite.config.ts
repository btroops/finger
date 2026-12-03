import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.{ts,tsx}'],
    // jsdom 用例要模拟整篇逐字输入，并行跑时单个文件容易超过 vitest 默认的 5s
    testTimeout: 20_000,
    hookTimeout: 20_000,
  },
});
