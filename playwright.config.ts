import { availableParallelism } from 'node:os';
import { defineConfig, devices } from '@playwright/test';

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
  use: { baseURL: 'http://localhost:4173/windows-dashboard/', locale: 'de-DE', timezoneId: 'Europe/Berlin', trace: 'retain-on-failure' },
  projects: [
    { name: 'chrome', use: { ...devices['Desktop Chrome'], channel: 'chrome' } },
    { name: 'msedge', use: { ...devices['Desktop Edge'], channel: 'msedge' } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
  ],
  webServer: {
    command: 'node tests/e2e/server.mjs',
    url: 'http://localhost:4174/windows-dashboard/',
    reuseExistingServer: false,
  },
});
