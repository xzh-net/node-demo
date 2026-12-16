import { defineConfig } from '@playwright/test';

// Electron e2e：单实例锁决定必须串行（并发启动会互踢）。
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
});
