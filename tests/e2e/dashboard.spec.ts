import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { strFromU8, unzipSync } from 'fflate';
import { DEVICES, expectReady, mock, signIn, tile, watchProblems, withLenovo } from './mock';

const rows = (page: Page) => page.locator('table.devices tbody tr');
const card = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const search = (page: Page) => page.getByRole('searchbox', { name: 'Geräte durchsuchen' });
const open = (page: Page, name: string) => page.locator('.nav').getByRole('link', { name }).click();
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

test('shows correct key figures and follows paging', async ({ page }) => {
  const problems = watchProblems(page);
  const next = 'https://graph.microsoft.com/v1.0/deviceManagement/managedDevices?$skiptoken=2';
  await mock(page, {
    devices: (url) =>
      url.search.includes('skiptoken') ? { body: { value: DEVICES.slice(2) } } : { body: { value: DEVICES.slice(0, 2), '@odata.nextLink': next } },
  });
  await signIn(page);
  await expectReady(page);
  await expect(tile(page, 'Aktuell mit Sicherheitsupdate')).toHaveText('50 %');
  await expect(tile(page, '1 Monat zurück')).toHaveText('1');
  await expect(tile(page, '2 Monate zurück')).toHaveText('1');
  await expect(tile(page, '3+ Monate zurück')).toHaveText('0');
  await expect(tile(page, 'Nicht synchronisiert')).toHaveText('4');
  await expect(tile(page, 'Noch Windows 10')).toHaveText('0');
  await expect(tile(page, 'Nicht unterstützte Version')).toHaveText('1');
  await expect(tile(page, 'Kritisches Update-Risiko')).toHaveText('0');
  await expect(page.locator('.badge.live')).toBeVisible();
  await expect(page.locator('.nav').getByRole('link', { name: 'Sicherheit' })).toContainText('1 offener Sicherheitsalarm');
  await expect(card(page, 'Verlauf')).toContainText('Aktuell 50 %');
  expect(problems).toEqual([]);
});

test('tiles, bars and charts filter each other and keep their own values', async ({ page }) => {
  await mock(page);
  await signIn(page);
  await expectReady(page);
  await page.getByRole('button', { name: /^1 Monat zurück/ }).first().click();
  await expect(rows(page)).toHaveCount(1);
  await expect(tile(page, 'Geräte gesamt')).toHaveText('4');
  await expect(card(page, 'Patchstand').getByRole('button', { name: /^Aktuell/ })).toContainText('2');
  await expect(card(page, 'Firmen').getByRole('button')).toHaveCount(2);
  await card(page, 'Patchstand').getByRole('button', { name: /^2 Monate zurück/ }).click();
  await expect(rows(page)).toHaveCount(2);
  await expect(page).toHaveURL(/#\/overview\?status=behind1&status=behind2$/);

  await page.getByRole('button', { name: /^Geräte gesamt/ }).click();
  await expect(rows(page)).toHaveCount(4);
  await page.getByRole('button', { name: /^Windows 11 24H2: 1 Gerät,/ }).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(page.getByRole('button', { name: /^Windows 11 25H2: 3 Geräte/ })).toBeVisible();
  await page.getByRole('button', { name: 'Filter Windows-Version Windows 11 24H2 entfernen' }).click();
  await page.getByRole('button', { name: /^Mai 2026: 1 Gerät,/ }).click();
  await expect(rows(page)).toContainText('TEST-2');
  await page.getByRole('button', { name: 'Filter zurücksetzen' }).click();
  await page.getByRole('button', { name: /Windows-11-Gerät hat eine nicht mehr unterstützte Version/ }).click();
  await expect(rows(page)).toContainText('TEST-4');
  await expect(rows(page)).toHaveCount(1);
});

test('every chart has a table view', async ({ page }) => {
  await mock(page);
  await signIn(page);
  await expectReady(page);
  for (const [name, text] of [
    ['Verlauf', '50'],
    ['Windows-Versionen', '75 %'],
    ['Installierter Patchmonat', 'Mai 2026'],
    ['Firmen', 'Fabrikam AG'],
  ] as const) {
    await card(page, name).getByRole('button', { name: /als Tabelle anzeigen/ }).click();
    await expect(card(page, name).getByRole('table')).toContainText(name === 'Verlauf' ? 'Gesamt' : text);
  }
});

test('filters every view, keeps them in the URL and survives a reload', async ({ page }) => {
  await mock(page);
  await signIn(page);
  await expectReady(page);
  await page.getByRole('button', { name: /^Firma .*(Firmen|AG|ausgewählt)/ }).click();
  await page.getByRole('checkbox', { name: /Fabrikam AG/ }).check();
  await page.keyboard.press('Escape');
  await expect(tile(page, 'Geräte gesamt')).toHaveText('1');
  await expect(tile(page, 'Aktuell mit')).toHaveText('0 %');
  await expect(page).toHaveURL(/#\/overview\?company=Fabrikam\+AG$/);

  await page.reload();
  await expect(tile(page, 'Geräte gesamt')).toHaveText('1');
  await open(page, 'Updates');
  await expect(page.getByRole('row', { name: /KB9000500/ })).toBeVisible();
  await expect(page.getByRole('row', { name: /KB9000600/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Filter zurücksetzen' }).click();
  await expect(page.getByRole('row', { name: /KB9000600/ })).toContainText('2');

  await page.getByRole('button', { name: 'Weitere Filter' }).click();
  await page.getByRole('button', { name: /^Windows-Version/ }).click();
  await page.getByRole('checkbox', { name: /24H2/ }).check();
  await page.keyboard.press('Escape');
  await open(page, 'Übersicht');
  await expect(rows(page)).toHaveCount(1);
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Windows-Builds' })).toBeVisible();
});

test('links of the earlier version still work', async ({ page }) => {
  await mock(page);
  await signIn(page, '#/devices?build=26200.500&manufacturer=Northwind');
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText('TEST-2');
  await expect(page.locator('#devices')).toBeInViewport();
  await page.goto('#/trend');
  await expect(page.locator('#trend')).toBeInViewport();
  await page.goto('#/risk');
  await expect(page.getByRole('heading', { name: 'Bedrohungsstatus (Intune)' })).toBeInViewport();
});

test('searches, sorts, opens details by keyboard and escapes untrusted names', async ({ page }) => {
  await mock(page);
  await signIn(page);
  await expect(rows(page)).toHaveCount(4);
  await expect(page.getByRole('button', { name: '=cmd|<img src=x onerror=alert(1)>' })).toBeVisible();
  await expect(page.locator('tbody img')).toHaveCount(0);

  await page.getByRole('columnheader', { name: /Patchstand/ }).getByRole('button').click();
  await expect(rows(page).first()).toContainText('onerror');
  await expect(page.getByRole('columnheader', { name: /Patchstand/ })).toHaveAttribute('aria-sort', 'descending');

  await page.keyboard.press('Control+k');
  await expect(search(page)).toBeFocused();
  await page.keyboard.type('kb:9000500 hersteller:northwind -test-1');
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).locator('mark')).toHaveText(['Northwind', '9000500']);
  await page.getByRole('button', { name: 'TEST-2' }).focus();
  await page.keyboard.press('Enter');
  const drawer = page.getByRole('dialog');
  for (const text of ['Testalarm', '26200.500', 'Das neueste monatliche Sicherheitsupdate fehlt', 'Testmandant', 'Hauptbenutzer (Entra ID)']) await expect(drawer).toContainText(text);
  await expect(drawer.getByRole('link', { name: 'KB9000500' })).toHaveAttribute('href', 'https://support.microsoft.com/help/9000500');
  await expect(drawer.getByRole('link', { name: /Intune Admin Center/ })).toHaveAttribute('href', /mdmDeviceId\/device-2$/);
  await page.keyboard.press('Escape');
  await expect(drawer).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'TEST-2' })).toBeFocused();
});

test('shows the build catalog', async ({ page }) => {
  await mock(page);
  await signIn(page);
  await expectReady(page);
  await page.getByRole('button', { name: 'Windows-Build-Katalog' }).click();
  await expect(page.getByRole('dialog').getByRole('row', { name: /Windows 11 25H2/ })).toContainText('KB9000600');
  await page.getByRole('button', { name: 'Schließen' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('exports the filtered devices as safe CSV and Excel files', async ({ page }) => {
  await mock(page);
  await signIn(page, '#/overview?status=current&status=behind2');
  await expect(rows(page)).toHaveCount(3);
  const save = async (name: string) => {
    await page.getByRole('button', { name: 'Exportieren' }).click();
    const pending = page.waitForEvent('download');
    await page.getByRole('button', { name }).click();
    const file = await pending;
    return { name: file.suggestedFilename(), content: await readFile(await file.path()) };
  };
  const csv = await save('CSV (Semikolon)');
  expect(csv.name).toMatch(/^windows-geraete-\d{4}-\d{2}-\d{2}\.csv$/);
  const text = csv.content.toString('utf8');
  expect(text.trim().split('\r\n')).toHaveLength(4);
  expect(text).toContain("'=cmd|<img");
  const excel = await save('Excel (.xlsx)');
  expect(excel.name).toMatch(/\.xlsx$/);
  const files = unzipSync(excel.content);
  expect(strFromU8(files['xl/worksheets/sheet1.xml'] ?? new Uint8Array())).toContain("'=cmd|&lt;img");
  expect(strFromU8(files['xl/worksheets/sheet2.xml'] ?? new Uint8Array())).toContain('Filter: Patchstand');
});

test('stores a daily snapshot and deletes the history on request', async ({ page }) => {
  await mock(page);
  await signIn(page);
  await expect(card(page, 'Verlauf')).toContainText('Bisher liegt ein Tageswert vor');
  await page.getByRole('button', { name: 'Verlauf löschen' }).click();
  await page.getByRole('button', { name: 'Endgültig löschen' }).click();
  await expect(page.getByText('Noch keine Tageswerte vorhanden.')).toBeVisible();
});

test('remembers the theme', async ({ page }) => {
  await page.goto('?demo=1');
  const button = page.getByRole('button', { name: /^Design/ });
  await button.click();
  await button.click();
  await expect(button).toHaveAccessibleName('Design: Dunkel');
  await page.reload();
  await expect(button).toHaveAccessibleName('Design: Dunkel');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`meets WCAG 2.2 AA in every view (${colorScheme})`, async ({ page }) => {
    test.slow();
    await page.emulateMedia({ colorScheme });
    await mock(page, withLenovo());
    await signIn(page);
    await expect(tile(page, 'Geräte gesamt')).toHaveText('13');
    const check = async (name: string) => {
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
      expect(violations.map(({ id, nodes }) => `${name}: ${id} ${nodes[0]?.html ?? ''}`)).toEqual([]);
    };
    for (const name of ['Übersicht', 'Updates', 'BIOS', 'Sicherheit', 'Berechtigungen']) {
      await open(page, name);
      await expect(page).toHaveTitle(new RegExp(`^${name}`));
      if (name === 'BIOS') await expect(page.locator('.progress')).toHaveCount(0);
      await check(name);
    }
    await open(page, 'Übersicht');
    await search(page).fill('test');
    await expect(rows(page).locator('mark').first()).toBeVisible();
    await page.getByRole('button', { name: 'Weitere Filter' }).click();
    await page.getByRole('button', { name: /^Firma .*(Firmen|AG|ausgewählt)/ }).click();
    await check('filters');
    await page.keyboard.press('Escape');
    await rows(page).first().getByRole('button').click();
    await check('drawer');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Windows-Build-Katalog' }).click();
    await check('catalog');
  });
}

test('demo mode is labelled, needs no network and handles 5,000 devices', async ({ page }) => {
  test.slow();
  const problems = watchProblems(page);
  const foreign: string[] = [];
  page.on('request', (request) => {
    if (!request.url().startsWith('http://localhost:4173/')) foreign.push(request.url());
  });
  await page.goto('?demo=1&devices=5000');
  await expect(page.locator('.demo')).toContainText('Demo-Modus:');
  await expect(tile(page, 'Geräte gesamt')).toHaveText('5.000');
  const durations = await page.evaluate(async () => {
    const result: number[] = [];
    for (const selector of ['.tile[aria-pressed]:nth-child(3)', '.vbar', '.hbar', 'thead button']) {
      const started = performance.now();
      document.querySelector<HTMLButtonElement>(selector)?.click();
      await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
      result.push(performance.now() - started);
    }
    return result;
  });
  expect(Math.max(...durations)).toBeLessThan(1000);
  for (const name of ['Updates', 'BIOS', 'Sicherheit', 'Übersicht']) {
    await open(page, name);
    await expect(page.locator('.card').first()).toBeVisible();
    await expect(page.locator('.demo')).toBeVisible();
  }
  await expect(page.locator('footer')).toContainText(/Version \d{4}\.\d{2}\.\d{2}\.\d+/);
  expect(foreign).toEqual([]);
  expect(problems).toEqual([]);
});

for (const width of [375, 768, 1440]) {
  test(`fits a width of ${width} pixels`, async ({ page }) => {
    await page.setViewportSize({ width, height: 812 });
    await page.goto('?demo=1');
    await expect(rows(page).first()).toBeVisible();
    for (const name of ['Updates', 'BIOS', 'Sicherheit', 'Übersicht']) {
      await open(page, name);
      await expect(page.locator('.card').first()).toBeVisible();
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    }
    await page.getByRole('button', { name: 'Weitere Filter' }).click();
    for (const name of [/^Firma/, 'Exportieren', /^Windows-Build(?!-)/, /^Hersteller/]) {
      await page.getByRole('button', { name }).first().click();
      const box = await page.locator('.popover:not(.search-help)').filter({ visible: true }).boundingBox();
      expect(box && box.x >= 0 && box.x + box.width <= width).toBe(true);
      await page.keyboard.press('Escape');
    }
    await rows(page).first().getByRole('button').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });
}

test('fits a small screen with a wide system font', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('?demo=1');
  await expect(rows(page).first()).toBeVisible();
  // Fonts differ between systems. Wider letters have the same effect everywhere.
  await page.evaluate(() => {
    document.documentElement.style.letterSpacing = '1px';
  });
  await expect(page.locator('.nav .count-badge')).toBeAttached();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});
