import { defineConfig, devices } from '@playwright/test';

// Ensure local Playwright webServer health checks and browser requests bypass any sandbox HTTP proxy
delete process.env.HTTP_PROXY;
delete process.env.HTTPS_PROXY;
delete process.env.http_proxy;
delete process.env.https_proxy;
process.env.NO_PROXY = 'localhost,127.0.0.1';
process.env.no_proxy = 'localhost,127.0.0.1';

const E2E_PORT = 3100;
const E2E_BASE_URL = `http://localhost:${E2E_PORT}`;

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: {
    timeout: 15_000,
  },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: E2E_BASE_URL,
    serviceWorkers: 'allow',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'desktop-chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1280, height: 800 },
        launchOptions: {
          args: ['--use-gl=angle', '--use-angle=swiftshader'],
        },
      },
    },
    {
      name: 'mobile-chromium',
      use: {
        ...devices['Pixel 5'],
        viewport: { width: 390, height: 844 },
        launchOptions: {
          args: ['--use-gl=angle', '--use-angle=swiftshader'],
        },
      },
    },
  ],
  webServer: {
    command: `rm -rf .data/pglite-e2e && NEXT_PUBLIC_FORCE_OFFLINE_MAP=true DATABASE_URL= npm run build && PORT=${E2E_PORT} DATABASE_URL= PGLITE_DATA_DIR=.data/pglite-e2e ALLOW_DEMO_SESSION_SECRET=true OSRM_DISABLE_PUBLIC=true NEXT_PUBLIC_FORCE_OFFLINE_MAP=true npm run start -- -p ${E2E_PORT}`,
    url: `${E2E_BASE_URL}/report`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
