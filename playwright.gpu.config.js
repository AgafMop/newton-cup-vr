// Art reviews on the real GPU (hardware ANGLE/D3D11) — what a PC player sees. SwiftShader (the default config)
// renders the terrain at ~1 s/frame and skips the PC tier, so its images can't judge the art.
//   npx playwright test -c playwright.gpu.config.js      → .superpowers/look-gpu/*.png
import { defineConfig } from '@playwright/test';

const PORT = process.env.LAB_PORT ?? 8083;      // LAB_PORT=8099 npx playwright test …  when another program holds 8083

export default defineConfig({
  testDir: 'tests/look-gpu',
  timeout: 240_000,
  expect: { timeout: 60_000 },
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1600, height: 900 },
    launchOptions: { args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu'] },
  },
  webServer: { command: `npx http-server -p ${PORT} -c-1 -s .`, port: Number(PORT), reuseExistingServer: true, timeout: 60_000 },
});
