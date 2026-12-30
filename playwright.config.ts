import { availableParallelism } from 'node:os';
import { defineConfig, devices } from '@playwright/test';

// The tests format dates themselves, so they need the time zone of the browser, also on a server that uses UTC.
const TIME_ZONE = 'Europe/Berlin';
process.env.TZ = TIME_ZONE;

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 30_000,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // More workers than processor cores only make single tests slower and unstable.
  workers: Math.max(1, Math.min(4, availableParallelism())),
  // Annotations make failures of the workflow readable without its logs.
  reporter: process.env.CI ? [['line'], ['github']] : 'line',
  // Tests expect German texts. tests/e2e/language.spec.ts sets other languages itself.
  use: { baseURL: 'http://localhost:4173/intune-dashboard/', locale: 'de-DE', timezoneId: TIME_ZONE, trace: 'retain-on-failure' },
  projects: [
    { name: 'chrome', use: { ...devices['Desktop Chrome'], channel: 'chrome' } },
    { name: 'msedge', use: { ...devices['Desktop Edge'], channel: 'msedge' } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
  ],
  webServer: {
    command: 'node tests/e2e/server.mjs',
    url: 'http://localhost:4174/intune-dashboard/',
    reuseExistingServer: false,
  },
});
