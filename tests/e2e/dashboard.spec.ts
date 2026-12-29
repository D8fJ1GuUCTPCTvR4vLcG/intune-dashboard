import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { DEVICES, expectReady, mock, signIn, tile, watchProblems } from './mock';

test('shows correct key figures and follows paging', async ({ page }) => {
  const next = 'https://graph.microsoft.com/v1.0/deviceManagement/managedDevices?$skiptoken=2';
  await mock(page, {
    devices: (url) =>
      url.search.includes('skiptoken') ? { body: { value: DEVICES.slice(2) } } : { body: { value: DEVICES.slice(0, 2), '@odata.nextLink': next } },
  });
  await signIn(page);
  await expectReady(page);
  await expect(tile(page, 'Aktuelle Geräte')).toHaveText('1');
  await expect(tile(page, 'Veraltete Geräte')).toHaveText('3');
  await expect(tile(page, 'hohem Risiko')).toHaveText('1');
  await expect(tile(page, 'Offene Alarme')).toHaveText('1');
});

test('filters every view, keeps them in the URL and survives a reload', async ({ page }) => {
  await mock(page);
  await signIn(page);
  await expectReady(page);
  await page.getByRole('button', { name: /^Firma/ }).click();
  await page.getByRole('checkbox', { name: /Fabrikam AG/ }).check();
  await page.keyboard.press('Escape');
  await expect(tile(page, 'Geräte gesamt')).toHaveText('1');
  await expect(tile(page, 'Aktuelle Geräte')).toHaveText('0');
  await expect(tile(page, 'Offene Alarme')).toHaveText('1');
  await expect(page).toHaveURL(/#\/overview\?company=Fabrikam\+AG$/);

  await page.reload();
  await expect(tile(page, 'Geräte gesamt')).toHaveText('1');
  await page.getByRole('link', { name: 'Verlauf' }).click();
  await expect(page.locator('.trend-value')).toContainText('0 von 1 Geräten');
  await page.getByRole('link', { name: 'Patches' }).click();
  await expect(page.getByRole('row', { name: /KB9000500/ })).toBeVisible();
  await expect(page.getByRole('row', { name: /KB9000600/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Filter zurücksetzen' }).click();
  await expect(page.getByRole('row', { name: /KB9000600/ })).toContainText('2');

  await page.getByRole('button', { name: /^Windows-Version/ }).click();
  await page.getByRole('checkbox', { name: /24H2/ }).check();
  await page.getByRole('link', { name: 'Geräte', exact: true }).click();
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Patchmonate' })).toBeVisible();
});

test('restores a deep link after sign-in', async ({ page }) => {
  await mock(page);
  await signIn(page, '#/devices?build=26200.500&manufacturer=Northwind');
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await expect(page.locator('tbody')).toContainText('TEST-2');
});

test('searches, sorts, opens details by keyboard and escapes untrusted names', async ({ page }) => {
  await mock(page);
  await signIn(page, '#/devices');
  await expect(page.locator('tbody tr')).toHaveCount(4);
  await expect(page.getByRole('button', { name: '=cmd|<img src=x onerror=alert(1)>' })).toBeVisible();
  await expect(page.locator('tbody img')).toHaveCount(0);

  await page.getByRole('button', { name: /^Patchstand/ }).click();
  await page.getByRole('button', { name: /^Patchstand/ }).click();
  await expect(page.locator('tbody tr').first()).toContainText('TEST-4');
  await expect(page.getByRole('columnheader', { name: /Patchstand/ })).toHaveAttribute('aria-sort', 'descending');

  await page.getByRole('searchbox', { name: 'Geräte durchsuchen' }).fill('kb9000500 northwind');
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await page.getByRole('button', { name: 'TEST-2' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toContainText('Testalarm');
  await expect(page.getByRole('dialog')).toContainText('26200.500');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'TEST-2' })).toBeFocused();
});

test('exports the filtered devices as a safe CSV file', async ({ page }) => {
  await mock(page);
  await signIn(page, '#/devices');
  await expect(page.locator('tbody tr')).toHaveCount(4);
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'CSV exportieren' }).click();
  const file = await pending;
  expect(file.suggestedFilename()).toMatch(/^windows-geraete-\d{4}-\d{2}-\d{2}\.csv$/);
  const text = await readFile(await file.path(), 'utf8');
  expect(text.trim().split('\r\n')).toHaveLength(5);
  expect(text).toContain("'=cmd|<img");
});

test('stores a daily snapshot and deletes the history on request', async ({ page }) => {
  await mock(page);
  await signIn(page, '#/trend');
  await expect(page.locator('.trend-value')).toContainText('1 von 4 Geräten');
  await page.getByRole('button', { name: 'Verlauf löschen' }).click();
  await page.getByRole('button', { name: 'Endgültig löschen' }).click();
  await expect(page.getByText('Noch keine Tageswerte vorhanden.')).toBeVisible();
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`meets WCAG 2.2 AA in every view (${colorScheme})`, async ({ page }) => {
    test.slow();
    await page.emulateMedia({ colorScheme });
    await mock(page);
    await signIn(page);
    await expectReady(page);
    for (const name of ['Übersicht', 'Geräte', 'Patches', 'Verlauf', 'Risiko', 'Alarme', 'Berechtigungen']) {
      await page.locator('.tabs').getByRole('link', { name, exact: true }).click();
      await expect(page).toHaveTitle(new RegExp(`^${name}`));
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
      expect(violations.map(({ id, nodes }) => `${name}: ${id} ${nodes[0]?.html ?? ''}`)).toEqual([]);
    }
  });
}

test('demo mode is labelled, needs no network and handles 5,000 devices', async ({ page }) => {
  const problems = watchProblems(page);
  const foreign: string[] = [];
  page.on('request', (request) => {
    if (!request.url().startsWith('http://localhost:4173/')) foreign.push(request.url());
  });
  await page.goto('?demo=1&devices=5000#/devices');
  await expect(page.getByText('Demo-Modus:')).toBeVisible();
  await expect(page.getByText('5.000 von 5.000 Geräten')).toBeVisible();
  const duration = await page.evaluate(async () => {
    const started = performance.now();
    const button = [...document.querySelectorAll<HTMLButtonElement>('thead button')].find((item) => item.textContent.startsWith('Firma'));
    button?.click();
    await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
    return performance.now() - started;
  });
  expect(duration).toBeLessThan(1000);
  for (const name of ['Übersicht', 'Patches', 'Verlauf', 'Risiko', 'Alarme']) {
    await page.locator('.tabs').getByRole('link', { name, exact: true }).click();
    await expect(page.locator('.card').first()).toBeVisible();
    await expect(page.getByText('Demo-Modus:')).toBeVisible();
  }
  await expect(page.locator('footer')).toContainText(/Version \d{4}\.\d{2}\.\d{2}\.\d+/);
  expect(foreign).toEqual([]);
  expect(problems).toEqual([]);
});

test('works on a phone without horizontal scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('?demo=1');
  for (const name of ['Übersicht', 'Geräte', 'Patches', 'Verlauf', 'Risiko', 'Alarme']) {
    await page.locator('.tabs').getByRole('link', { name, exact: true }).click();
    await expect(page.locator('.card').first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  }
});
