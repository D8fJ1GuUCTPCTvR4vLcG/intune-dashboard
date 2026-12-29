import { defineConfig, devices } from '@playwright/test';

/** Builds the production bundle and serves it with the GitHub Pages base path. */
const server = (outDir: string, port: number, clientId: string) => ({
  command: `npx vite build --outDir ${outDir} && npx vite preview --outDir ${outDir} --port ${port}`,
  url: `http://localhost:${port}/windows-dashboard/`,
  env: { VITE_ENTRA_CLIENT_ID: clientId },
  reuseExistingServer: false,
});

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 30_000,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  workers: process.env.CI ? 2 : 4,
  reporter: 'line',
  use: { baseURL: 'http://localhost:4173/windows-dashboard/', locale: 'de-DE', timezoneId: 'Europe/Berlin', trace: 'retain-on-failure' },
  projects: [
    { name: 'chrome', use: { ...devices['Desktop Chrome'], channel: 'chrome' } },
    { name: 'msedge', use: { ...devices['Desktop Edge'], channel: 'msedge' } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
  ],
  webServer: [server('dist-e2e', 4173, '11111111-1111-4111-8111-111111111111'), server('dist-e2e-noid', 4174, '')],
});
