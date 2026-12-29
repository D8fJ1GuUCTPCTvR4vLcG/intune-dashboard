import { expect, test } from '@playwright/test';

test('loads without errors and shows the build version', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('requestfailed', (request) => problems.push(request.url()));
  await page.goto('');
  await expect(page.locator('footer')).toContainText(/\d{4}\.\d{2}\.\d{2}\.\d+/);
  expect(problems).toEqual([]);
});
