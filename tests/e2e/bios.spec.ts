import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { strFromU8, unzipSync } from 'fflate';
import { biosCatalog, biosReply, error, list, manyLenovo, mock, signIn, tile, watchProblems, withLenovo, type Responder } from './mock';

const rows = (page: Page) => page.locator('table.devices tbody tr');
const card = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const open = (page: Page, name: string) => page.locator('.nav').getByRole('link', { name }).click();
const banner = (page: Page, text: string | RegExp) => page.locator('.banner').filter({ hasText: text });
const deviceOf = (url: URL) => url.pathname.split('/').at(-1) ?? '';
const idle = (page: Page, milliseconds: number) => page.waitForTimeout(milliseconds);

/** Tiles in their order: devices, up to date, outdated, outdated and critical, not assessable. */
async function expectTiles(page: Page, values: string[]) {
  await expect(page.getByRole('group', { name: 'BIOS-Kennzahlen' }).locator('.value')).toHaveText(values);
}

test('loads BIOS data only when the view is opened and shows every status', async ({ page }) => {
  const problems = watchProblems(page);
  const { graph, bios } = await mock(page, withLenovo());
  await signIn(page);
  await expect(tile(page, 'Geräte gesamt')).toHaveText('13');
  expect(bios()).toHaveLength(0);

  await open(page, 'BIOS');
  await expectTiles(page, ['8', '3', '2', '1', '3']);
  await expect(page.locator('.tile').filter({ hasText: 'BIOS aktuell' })).toContainText('60 % von 5 bewertbaren');
  await expect(card(page, 'BIOS-Status').getByRole('button', { name: /^Modell nicht im Katalog/ })).toContainText('1');
  await expect(card(page, 'Neue BIOS-Versionen').locator('dd')).toHaveText(['1', '1', '2', '2']);
  await expect(card(page, 'Neuestes BIOS je Modell').getByRole('row', { name: /21ZA ThinkPad Test/ })).toContainText('1.58 (N9AET58)');
  await expect(rows(page)).toHaveCount(8);
  await expect(rows(page).nth(0)).toContainText('TEST-11');
  await expect(rows(page).nth(1)).toContainText('TEST-14');
  await expect(card(page, 'Lenovo-Geräte')).toContainText('nur alle sieben Tage');
  await expect(page.locator('footer')).toContainText('Lenovo-BIOS-Daten: Stand');

  // One GET request per Lenovo client, with a selection of fields. Nothing for the server and other manufacturers.
  expect(bios().map(({ url }) => deviceOf(url)).sort()).toEqual([11, 12, 13, 14, 15, 16, 17, 18].map((index) => `device-${index}`));
  expect(bios().every(({ url }) => url.search === '?$select=hardwareInformation')).toBe(true);
  expect(graph().every(({ method }) => method === 'GET')).toBe(true);

  await open(page, 'Übersicht');
  await open(page, 'BIOS');
  await expectTiles(page, ['8', '3', '2', '1', '3']);
  expect(bios()).toHaveLength(8);
  await page.getByRole('button', { name: 'Aktualisieren' }).click();
  await expect.poll(() => bios().length).toBeGreaterThanOrEqual(16);
  await expectTiles(page, ['8', '3', '2', '1', '3']);
  expect(problems).toEqual([]);
});

test('filters by tile, status, machine type and severity, and keeps them in the URL', async ({ page }) => {
  await mock(page, withLenovo());
  await signIn(page, '#/bios');
  await expectTiles(page, ['8', '3', '2', '1', '3']);
  await page.getByRole('button', { name: /^Veraltet, Update kritisch/ }).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(page).toHaveURL(/#\/bios\?bios=outdated&severity=critical$/);
  await expectTiles(page, ['8', '3', '2', '1', '3']);
  await page.reload();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText('TEST-11');
  await page.getByRole('button', { name: /^Lenovo-Geräte/ }).click();
  await expect(rows(page)).toHaveCount(8);

  await card(page, 'Neuestes BIOS je Modell').getByRole('button', { name: '11ZD' }).click();
  await expect(rows(page)).toHaveCount(3);
  await expectTiles(page, ['3', '2', '1', '0', '0']);
  await page.getByRole('button', { name: 'Weitere Filter' }).click();
  await page.getByRole('search').getByRole('button', { name: 'BIOS-Status' }).click();
  await page.getByRole('checkbox', { name: /Veraltet/ }).check();
  await page.keyboard.press('Escape');
  await expect(rows(page)).toContainText('TEST-14');
  await expect(page).toHaveURL(/#\/bios\?bios=outdated&machine=11ZD$/);

  // The other views neither need nor apply BIOS filters.
  await open(page, 'Übersicht');
  await expect(tile(page, 'Geräte gesamt')).toHaveText('13');
  await expect(page).toHaveURL(/#\/overview$/);
});

test('sorts the table and exports the BIOS view', async ({ page }) => {
  await mock(page, withLenovo());
  await signIn(page, '#/bios?bios=outdated&bios=noData');
  await expect(rows(page)).toHaveCount(3);
  await page.getByRole('columnheader', { name: /^Gerät/ }).getByRole('button').click();
  await page.getByRole('columnheader', { name: /^Gerät/ }).getByRole('button').click();
  await expect(rows(page).first()).toContainText('TEST-16');
  const save = async (name: string) => {
    await page.getByRole('button', { name: 'Exportieren' }).click();
    const pending = page.waitForEvent('download');
    await page.getByRole('button', { name }).click();
    const file = await pending;
    return { name: file.suggestedFilename(), content: await readFile(await file.path()) };
  };
  const csv = await save('CSV (Semikolon)');
  expect(csv.name).toMatch(/^lenovo-bios-\d{4}-\d{2}-\d{2}\.csv$/);
  const lines = csv.content.toString('utf8').trim().split('\r\n');
  expect(lines).toHaveLength(4);
  expect(lines[1]).toMatch(/^TEST-16;.*;Keine BIOS-Daten in Intune;/);
  expect(lines[3]).toContain('N9AET50W (1.50 );1.58 (N9AET58);');
  const files = unzipSync((await save('Excel (.xlsx)')).content);
  expect(strFromU8(files['xl/worksheets/sheet1.xml'] ?? new Uint8Array())).toContain('N9AET50W (1.50 )');
  expect(strFromU8(files['xl/worksheets/sheet2.xml'] ?? new Uint8Array())).toContain('Filter: BIOS-Status');
});

test('details load only their own device and link to Lenovo', async ({ page }) => {
  const { bios } = await mock(page, withLenovo());
  await signIn(page);
  await page.getByRole('button', { name: 'TEST-11', exact: true }).click();
  const drawer = page.getByRole('dialog');
  for (const text of ['BIOS (Lenovo)', 'Veraltet', 'N9AET50W (1.50 )', '1.58 (N9AET58)', 'Kritisch', '21ZA · ThinkPad Test']) await expect(drawer).toContainText(text);
  await expect(drawer.getByRole('link', { name: /Treiber und BIOS bei Lenovo/ })).toHaveAttribute('href', 'https://pcsupport.lenovo.com/products/21ZA/downloads/driver-list');
  expect(bios().map(({ url }) => deviceOf(url))).toEqual(['device-11']);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'TEST-1', exact: true }).click();
  await expect(drawer).toContainText('TEST-1');
  await expect(drawer).not.toContainText('BIOS (Lenovo)');
  expect(bios()).toHaveLength(1);
});

test('waits when Graph throttles and then completes', async ({ page }) => {
  await mock(page, withLenovo({ bios: (url, call) => (deviceOf(url) === 'device-11' && call === 1 ? { status: 429, headers: { 'Retry-After': '3' } } : biosReply(url, call)) }));
  await signIn(page, '#/bios');
  await expect(banner(page, 'Microsoft Graph begrenzt die Anfragen')).toBeVisible();
  // The answers of the other devices have arrived by now, but the requests still pause.
  await idle(page, 800);
  await expect(banner(page, 'Microsoft Graph begrenzt die Anfragen')).toBeVisible();
  await expect(banner(page, /von 8 Geräten geprüft/)).toBeVisible();
  await expectTiles(page, ['8', '3', '2', '1', '3']);
  await expect(page.locator('.banner')).toHaveCount(0);
});

test('explains a missing permission and keeps the other views working', async ({ page }) => {
  const { bios } = await mock(page, withLenovo({ devices: list(manyLenovo(200)), bios: error(403, 'Forbidden') }));
  await signIn(page, '#/bios');
  await expect(card(page, 'BIOS-Versionen konnten nicht geladen werden')).toBeVisible();
  expect(bios().length).toBeLessThanOrEqual(10);
  await open(page, 'Übersicht');
  await expect(tile(page, 'Geräte gesamt')).toHaveText('200');
});

test('shows the results of other devices when some fail, and retries only those', async ({ page }) => {
  const flaky: Responder = (url, call) => (['device-11', 'device-13'].includes(deviceOf(url)) && call === 1 ? error(404, 'NotFound')(url, call) : biosReply(url, call));
  const { bios } = await mock(page, withLenovo({ bios: flaky }));
  await signIn(page, '#/bios');
  await expectTiles(page, ['8', '2', '1', '0', '5']);
  await banner(page, 'Für 2 Geräte konnte').getByRole('button', { name: 'Erneut versuchen' }).click();
  await expectTiles(page, ['8', '3', '2', '1', '3']);
  expect(bios()).toHaveLength(10);
});

test('shows installed versions without the Lenovo catalog and rates nothing', async ({ page }) => {
  await mock(page, withLenovo({ biosCatalog: null }));
  await signIn(page, '#/bios');
  await expect(banner(page, 'Die BIOS-Daten von Lenovo sind nicht verfügbar')).toBeVisible();
  await expectTiles(page, ['8', '–', '–', '–', '–']);
  await expect(rows(page).filter({ hasText: 'TEST-11' })).toContainText('N9AET50W (1.50 )');
  await expect(rows(page).filter({ hasText: 'TEST-11' })).toContainText('Katalog nicht verfügbar');
});

test('marks a Lenovo catalog older than seven days', async ({ page }) => {
  await mock(page, withLenovo({ biosCatalog: biosCatalog(new Date(Date.now() - 8 * 86_400_000).toISOString()) }));
  await signIn(page, '#/bios');
  await expect(banner(page, 'Die BIOS-Daten von Lenovo sind veraltet')).toBeVisible();
  await expectTiles(page, ['8', '3', '2', '1', '3']);
});

test('says so if there are no Lenovo devices', async ({ page }) => {
  const problems = watchProblems(page);
  const { bios } = await mock(page);
  await signIn(page, '#/bios');
  await expect(page.getByText('In diesem Mandanten sind keine Lenovo-Clients')).toBeVisible();
  expect(bios()).toHaveLength(0);
  expect(problems).toEqual([]);
});

test('stops when the view is left and continues with the missing devices', async ({ page }) => {
  const { bios } = await mock(page, { devices: list(manyLenovo(150)), bios: () => ({ delay: 150, body: { hardwareInformation: { systemManagementBIOSVersion: 'N9AET58W (1.58 )' } } }) });
  await signIn(page, '#/bios');
  await expect(banner(page, /[1-9]\d* von 150 Geräten geprüft/)).toBeVisible();
  await expect(page.locator('.tile').filter({ hasText: 'BIOS aktuell' })).toContainText('Zwischenstand');
  await open(page, 'Übersicht');
  await expect(tile(page, 'Geräte gesamt')).toHaveText('150');
  const started = bios().length;
  expect(started).toBeLessThan(150);
  await idle(page, 600);
  expect(bios()).toHaveLength(started);
  await open(page, 'BIOS');
  await expectTiles(page, ['150', '150', '0', '0', '0']);
  // Only the cancelled requests are repeated.
  expect(bios().length).toBeLessThanOrEqual(160);
});
