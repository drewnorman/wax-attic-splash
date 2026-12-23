import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:4381';

export default defineConfig({
  testDir: './tests',
  // Avoid running multiple WebGL scenes on the same software GPU.
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 12_000 },
  use: {
    baseURL,
    viewport: { width: 960, height: 600 },
    // Keep the CSS viewport intact while reducing SwiftShader's pixel workload.
    deviceScaleFactor: 0.75,
    launchOptions: {
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
      args: ['--enable-unsafe-swiftshader'],
    },
  },
  webServer: {
    command: 'yarn preview --host 127.0.0.1 --port 4381 --ignore-lock',
    url: baseURL,
  },
});
