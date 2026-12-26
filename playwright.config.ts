import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  outputDir: './e2e-artifacts/test-results',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  // 3D-сцена в headless рендерится на CPU (SwiftShader) — кадры медленные
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: [
    ['list'],
    ['html', { outputFolder: './e2e-artifacts/report', open: 'never' }],
    ['junit', { outputFile: './e2e-artifacts/junit.xml' }],
  ],
  use: {
    ...devices['Desktop Chrome'],
    baseURL: 'http://localhost:5180',
    // E2E_GPU=1: рисовать на видеокарте (Windows), наборы идут в разы быстрее; без неё SwiftShader
    ...(process.env.E2E_GPU ? { launchOptions: { args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] } } : {}),
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
    viewport: { width: 1280, height: 720 },
  },
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:5180',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
