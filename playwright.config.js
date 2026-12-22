import { defineConfig } from '@playwright/test';

const PORT = process.env.LAB_PORT ?? 8080;

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 180_000,
  expect: { timeout: 60_000 },
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1280, height: 720 },
    launchOptions: { args: process.env.LAB_GPU ? ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }     /* LAB_GPU=1: the real GPU, much faster */,
  },
  webServer: [
    { command: `npx http-server -p ${PORT} -c-1 -s .`, port: Number(PORT), reuseExistingServer: true, timeout: 60_000 },
    { command: 'node server/index.js', port: 3998, env: { PORT: '3998', HOST_KEY: 'test-teacher-key' }, reuseExistingServer: true, timeout: 60_000 },   // the lane server for ?test
  ],
});
