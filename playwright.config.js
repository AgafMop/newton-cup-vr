import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 180_000,
  expect: { timeout: 60_000 },
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:8080',
    viewport: { width: 1280, height: 720 },
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
  },
  webServer: [
    { command: 'npx http-server -p 8080 -c-1 -s .', port: 8080, reuseExistingServer: true, timeout: 60_000 },
    { command: 'node server/index.js', port: 3998, env: { PORT: '3998', HOST_KEY: 'test-teacher-key' }, reuseExistingServer: true, timeout: 60_000 },   // the lane server for ?test
  ],
});
