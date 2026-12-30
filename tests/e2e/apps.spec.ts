// Overview of installed apps, in German and English.
import { expect, test, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { readFile } from 'node:fs/promises';
import { createI18n } from '../../src/i18n/i18n';
import { APPS, appsReply, appDevicesReply, deviceAppsReply, error, list, mock, signIn, tile, watchProblems, withLenovo, type Scenario } from './mock';

const app = (page: Page, name: string) => page.locator('table.apps tbody tr').filter({ has: page.getByRole('button', { name, exact: true }) });
const banner = (page: Page, text: string) => page.locator('.banner').filter({ hasText: text });
const deviceRows = (page: Page) => page.getByRole('dialog').locator('table.devices tbody tr');

for (const [language, locale] of [['de', 'de-DE'], ['en', 'en-US']] as const) {
  const i18n = createI18n(language, locale);
  const { t } = i18n;
  const enter = (page: Page, path = '#/apps') => signIn(page, path, t('signIn.button'));
  const open = (page: Page, view: 'overview' | 'apps' | 'patches') => page.locator('.nav').getByRole('link', { name: t(`view.${view}`) }).click();
  const evaluate = (page: Page, count: number) => page.getByRole('button', { name: t('apps.evaluate', { count }), exact: true });
  const chooseCompany = async (page: Page, name: string) => {
    await page.getByRole('button', { name: new RegExp(`^${t('field.company')}`) }).click();
    await page.getByRole('checkbox', { name: new RegExp(`^${name}`) }).click();
    await page.keyboard.press('Escape');
  };
  /** Tiles in their order: apps, versions, apps with several versions, publishers. */
  const expectTiles = (page: Page, values: string[]) => expect(page.getByRole('group', { name: t('apps.kpi.label') }).locator('.value')).toHaveText(values);

  test.describe(`apps in ${language}`, () => {
    test.use({ locale });

    test('loads all pages only when the view is opened, and the devices of a version on request', async ({ page }) => {
      const problems = watchProblems(page);
      const { graph, apps } = await mock(page);
      await enter(page, '');
      await expect(tile(page, t('kpi.total'))).toHaveText('4');
      expect(apps()).toHaveLength(0);

      await open(page, 'apps');
      await expectTiles(page, ['3', '5', '2', '2']);
      expect(apps()).toHaveLength(2);
      await expect(page.locator('.scope')).toContainText(t('apps.scope.tenant').replace(/<.*>/, '').trim());
      await expect(banner(page, t('apps.unknownPlatform', { count: 1 }))).toBeVisible();
      await expect(app(page, 'Test Reader').getByRole('cell')).toHaveText(['Contoso', '2', '1.10', i18n.percent(0.6), '5']);
      await expect(app(page, 'Test CAD').getByRole('cell').nth(2)).toHaveText(t('value.undetermined'));
      await expect(app(page, 'Test Tool').getByRole('cell').first()).toHaveText(t('value.notSpecified'));
      await expect(page.getByText('Test Mobile')).toHaveCount(0);

      await app(page, 'Test Reader').click();
      const versions = page.locator('.versions .hbar');
      await expect(versions).toHaveText([/^1\.10/, /^1\.9/]);
      await expect(versions.first()).toContainText(`${t('devices.count', { count: 3 })} · ${i18n.share(3, 5)}`);
      expect(apps()).toHaveLength(2);
      await versions.first().click();
      await expect(deviceRows(page)).toHaveText([/^TEST-1/, /^TEST-4/]);
      await expect(page.locator('.counts dd')).toHaveText(['3', '2', '2']);
      await expect(page.getByRole('dialog')).toContainText(t('apps.devices.differ'));
      await deviceRows(page).first().click();
      await expect(page.locator('.drawer')).toContainText(t('details.windowsUpdate'));
      await page.keyboard.press('Escape');
      await expect(page.locator('.drawer')).toHaveCount(0);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);

      // The answers stay in memory until they are loaded again on request.
      await versions.first().click();
      await expect(deviceRows(page)).toHaveCount(2);
      await page.keyboard.press('Escape');
      await open(page, 'overview');
      await open(page, 'apps');
      await expectTiles(page, ['3', '5', '2', '2']);
      expect(apps()).toHaveLength(3);
      const devices = () => graph().filter(({ url }) => url.pathname === '/v1.0/deviceManagement/managedDevices').length;
      await page.getByRole('button', { name: t('header.refresh') }).click();
      await expect.poll(devices).toBe(2);
      await expectTiles(page, ['3', '5', '2', '2']);
      expect(apps()).toHaveLength(3);
      await page.getByRole('button', { name: t('apps.reload') }).click();
      await expect.poll(() => apps().length).toBe(5);
      await expectTiles(page, ['3', '5', '2', '2']);
      expect(graph().every(({ method }) => method === 'GET')).toBe(true);

      // Nothing about apps is stored.
      const stored = await page.evaluate(async () => {
        const databases = await indexedDB.databases();
        const contents = await Promise.all(databases.map(({ name = '' }) => new Promise<unknown[]>((resolve, reject) => {
          const request = indexedDB.open(name);
          request.onerror = () => reject(new Error('open'));
          request.onsuccess = () => {
            const database = request.result;
            const stores = [...database.objectStoreNames];
            const rows: unknown[] = [];
            if (stores.length === 0) {
              resolve(rows);
              return;
            }
            const transaction = database.transaction(stores);
            for (const store of stores) transaction.objectStore(store).getAll().onsuccess = (event) => rows.push((event.target as IDBRequest).result);
            transaction.oncomplete = () => resolve(rows);
          };
        })));
        return JSON.stringify([contents, Object.entries(localStorage), Object.entries(sessionStorage), location.href]);
      });
      expect(stored).not.toMatch(/Test (Reader|CAD|Tool)|reader-1/);
      expect(problems).toEqual([]);
    });

    test('searches, filters and sorts, and keeps the state in the URL', async ({ page }) => {
      await mock(page);
      await enter(page);
      await expectTiles(page, ['3', '5', '2', '2']);
      const names = page.locator('table.apps .device-name');
      await expect(names).toHaveText(['Test Reader', 'Test CAD', 'Test Tool']);
      await page.getByRole('button', { name: new RegExp(`^${t('apps.kpi.several')}`) }).click();
      await expect(names).toHaveText(['Test Reader', 'Test CAD']);
      await expectTiles(page, ['3', '5', '2', '2']);
      await page.getByRole('columnheader', { name: t('field.app') }).getByRole('button').click();
      await expect(names).toHaveText(['Test CAD', 'Test Reader']);
      await expect(page).toHaveURL(/#\/apps\?several=1&sort=app&dir=asc$/);
      await page.getByRole('searchbox').fill('contoso 1.10');
      await expect(names).toHaveText(['Test Reader']);
      await page.reload();
      await expect(names).toHaveText(['Test Reader']);
      await expect(page.getByRole('searchbox')).toHaveValue('contoso 1.10');
      await page.getByRole('button', { name: t('filter.reset') }).click();
      await page.locator('.filterbar').getByRole('button', { name: t('field.publisher') }).click();
      await page.getByRole('checkbox', { name: t('value.notSpecified') }).check();
      await page.keyboard.press('Escape');
      await expect(names).toHaveText(['Test Tool']);
      await expect(page).toHaveURL(/#\/apps\?publisher=&sort=app&dir=asc$/);

      // The other views neither know these filters nor this order.
      await open(page, 'patches');
      await expect(page).toHaveURL(/#\/patches$/);
      await page.goto('#/apps?app=nothing');
      await expect(page.getByText(t('apps.noMatch'))).toBeVisible();
    });

    test('loads the apps of a device when their section is opened', async ({ page }) => {
      const { apps, deviceApps } = await mock(page, { deviceApps: (url, call) => (url.pathname.includes('device-1/') && call === 1 ? { status: 400, body: { error: { code: 'BadRequest' } } } : deviceAppsReply(url, call)) });
      await enter(page, '#/overview');
      await page.getByRole('button', { name: 'TEST-1', exact: true }).click();
      const section = page.locator('details.section');
      await expect(section).toBeVisible();
      expect(apps()).toHaveLength(0);
      await section.getByText(t('details.apps')).click();
      await expect(section).toContainText(t('details.apps.failed'));
      await section.getByRole('button', { name: t('action.retry') }).click();
      await expect(section.locator('tbody th')).toHaveText(['Test CAD', 'Test Reader', 'Test Reader', 'Test Tool']);
      await section.getByRole('searchbox').fill('reader 1.10');
      await expect(section.locator('tbody tr')).toHaveText(['Test Reader1.10Contoso']);
      expect(deviceApps()).toEqual(['device-1', 'device-1']);
      await page.getByRole('button', { name: t('action.close') }).click();

      await page.getByRole('button', { name: /^=cmd/ }).click();
      expect(deviceApps()).toHaveLength(2);
      await page.locator('details.section').getByText(t('details.apps')).click();
      await expect(page.locator('details.section')).toContainText(t('details.apps.none'));
    });

    test('evaluates a company and never mixes its figures with those of the tenant', async ({ page }) => {
      const { deviceApps } = await mock(page);
      await enter(page);
      await expectTiles(page, ['3', '5', '2', '2']);
      await chooseCompany(page, 'Contoso GmbH');
      // The filter changes nothing until the evaluation is started.
      await expect(page).toHaveURL(/company=Contoso/);
      await expectTiles(page, ['3', '5', '2', '2']);
      await expect(page.locator('.scope')).toContainText(t('apps.selection', { count: 2 }));
      expect(deviceApps()).toHaveLength(0);

      await evaluate(page, 2).click();
      await expect(banner(page, t('apps.someEmpty', { count: 1 }))).toBeVisible();
      await expectTiles(page, ['3', '4', '1', '2']);
      await expect(page.locator('.scope')).toContainText(new RegExp(language === 'de' ? 'für die 2 ausgewählten Geräte' : 'cover the 2 selected devices'));
      expect(deviceApps().sort()).toEqual(['device-1', 'device-3']);
      // Two versions on one device: two installations, one device.
      await expect(app(page, 'Test Reader').getByRole('cell').last()).toHaveText(`2${t('devices.count', { count: 1 })}`);
      await app(page, 'Test Reader').click();
      await page.locator('.versions .hbar').first().click();
      await expect(page.getByRole('dialog')).toContainText(t('apps.devices.selection'));
      await expect(deviceRows(page)).toHaveText([/^TEST-1/]);
      await page.keyboard.press('Escape');

      // A larger selection reuses the devices, but starts no requests on its own.
      await page.locator('.scope').getByRole('button', { name: t('filter.reset') }).click();
      await expect(banner(page, t('apps.missing', { count: 2 }))).toBeVisible();
      await expect(page.locator('.tile .foot').first()).toContainText(t('bios.kpi.partial', { text: '' }).trim());
      expect(deviceApps()).toHaveLength(2);
      await evaluate(page, 2).click();
      await expectTiles(page, ['3', '5', '2', '2']);
      await expect(app(page, 'Test Reader').getByRole('cell').last()).toHaveText(`4${t('devices.count', { count: 3 })}`);
      expect(deviceApps()).toHaveLength(4);

      await page.getByRole('button', { name: t('apps.scope.showTenant') }).click();
      await expect(app(page, 'Test Reader').getByRole('cell').last()).toHaveText('5');
      expect(deviceApps()).toHaveLength(4);
    });

    test('shows failed devices separately and reads only them again', async ({ page }) => {
      const { deviceApps } = await mock(page, { deviceApps: (url, call) => (url.pathname.includes('device-2/') && call === 1 ? { status: 404, body: {} } : deviceAppsReply(url, call)) });
      await enter(page);
      await evaluate(page, 4).click();
      const failed = banner(page, t('apps.someFailed', { count: 1 }));
      await failed.getByText(t('apps.someFailed', { count: 1 })).click();
      await expect(failed).toContainText('TEST-2');
      await expect(app(page, 'Test Reader').getByRole('cell').last()).toHaveText(`3${t('devices.count', { count: 2 })}`);
      await failed.getByRole('button', { name: t('action.retry') }).click();
      await expect(failed).toHaveCount(0);
      await expect(app(page, 'Test Reader').getByRole('cell').last()).toHaveText(`4${t('devices.count', { count: 3 })}`);
      expect(deviceApps()).toHaveLength(5);
    });

    test('follows a selection that changes during the evaluation', async ({ page }) => {
      const { deviceApps } = await mock(page, withLenovo({ deviceApps: (url, call) => ({ delay: /device-\d$|device-\d\//.test(url.pathname) ? 0 : 1500, ...deviceAppsReply(url, call) }) }));
      await enter(page);
      await evaluate(page, 13).click();
      await expect(page.getByRole('progressbar', { name: t('apps.progress.label') })).toHaveAttribute('value', '4');
      await expect(page.locator('.tile .foot').first()).toContainText(t('bios.kpi.partial', { text: '' }).trim());
      await chooseCompany(page, 'Contoso GmbH');
      await expect(page.getByRole('progressbar')).toHaveCount(0);
      await expectTiles(page, ['3', '4', '1', '2']);
      await expect(banner(page, t('apps.someEmpty', { count: 1 }))).toBeVisible();
      await page.waitForTimeout(1700);
      // Answers for devices outside the selection do not arrive later.
      await expectTiles(page, ['3', '4', '1', '2']);
      expect(deviceApps().length).toBeLessThanOrEqual(13);
    });

    test('stops when the view is left or the user cancels, and continues with the missing devices', async ({ page }) => {
      let answers = 0;
      // Ten requests run at the same time. The last three devices only answer the third request.
      const { deviceApps } = await mock(page, withLenovo({ deviceApps: (url, call) => ({ delay: (answers += 1) <= 10 ? 300 : call < 3 ? 5000 : 0, ...deviceAppsReply(url, call) }) }));
      await enter(page);
      await evaluate(page, 13).click();
      await expect(page.getByRole('progressbar')).toHaveAttribute('value', '10');
      await open(page, 'overview');
      const before = deviceApps().length;
      await page.waitForTimeout(700);
      expect(deviceApps()).toHaveLength(before);
      await open(page, 'apps');
      await page.getByRole('button', { name: t('action.cancel') }).click();
      await expect(banner(page, t('apps.missing', { count: 3 }))).toBeVisible();
      await evaluate(page, 3).click();
      await expect(banner(page, t('apps.someEmpty', { count: 10 }))).toBeVisible();
      await expectTiles(page, ['3', '5', '2', '2']);
      expect(new Set(deviceApps()).size).toBe(13);
    });

    test('cancels the tenant-wide list and continues with the missing page', async ({ page }) => {
      const { apps } = await mock(page, { apps: (url, call) => ({ delay: call === 1 ? 0 : call === 2 ? 5000 : 0, ...appsReply(url, call) }) });
      await enter(page);
      await expect(banner(page, t('apps.loaded', { count: 4 }))).toBeVisible();
      await page.getByRole('button', { name: t('action.cancel') }).click();
      await expect(banner(page, t('apps.cancelled', { count: 4 }))).toBeVisible();
      await page.getByRole('button', { name: t('apps.continue') }).click();
      await expectTiles(page, ['3', '5', '2', '2']);
      expect(apps()).toHaveLength(3);
    });

    for (const [name, scenario, expected] of [
      ['an empty list', { apps: list([]) }, t('apps.none')],
      ['only other platforms', { apps: list(APPS.slice(5)) }, t('apps.unknownPlatform', { count: 1 })],
      ['a missing role', { apps: error(403, 'Forbidden') }, t('problem.forbidden.core')],
      ['a failed service', { apps: error(400, 'BadRequest') }, t('problem.unavailable.service')],
    ] satisfies [string, Scenario, string][]) {
      test(`explains ${name} and keeps the other views`, async ({ page }) => {
        await mock(page, scenario);
        await enter(page);
        await expect(page.getByText(expected).first()).toBeVisible();
        await open(page, 'overview');
        await expect(tile(page, t('kpi.total'))).toHaveText('4');
      });
    }

    test('waits when Graph throttles, and explains failed requests of a version', async ({ page }) => {
      const throttled = { status: 429, headers: { 'Retry-After': '1' }, body: {} };
      const { apps } = await mock(page, {
        apps: (url, call) => (call === 2 ? throttled : appsReply(url, call)),
        appDevices: (url, call) => (call === 1 ? { status: 403, body: { error: { code: 'Forbidden' } } } : appDevicesReply(url, call)),
        deviceApps: (url, call) => (url.pathname.includes('device-1/') && call === 1 ? throttled : deviceAppsReply(url, call)),
      });
      await enter(page);
      await expect(banner(page, t('app.throttled'))).toBeVisible();
      await expectTiles(page, ['3', '5', '2', '2']);
      await expect(banner(page, t('app.throttled'))).toHaveCount(0);
      expect(apps()).toHaveLength(3);
      await app(page, 'Test Tool').click();
      await page.locator('.versions .hbar').click();
      await expect(page.getByRole('dialog')).toContainText(t('problem.forbidden.core'));
      await page.getByRole('dialog').getByRole('button', { name: t('action.retry') }).click();
      await expect(deviceRows(page)).toHaveText([/^TEST-1/, /^TEST-4/]);
      await page.keyboard.press('Escape');
      await evaluate(page, 4).click();
      await expect(banner(page, t('app.throttled'))).toBeVisible();
      // After two pauses, the requests are sent slowly.
      await expect(page.locator('.progress')).toHaveCount(0, { timeout: 20_000 });
      await expectTiles(page, ['3', '5', '2', '2']);
    });

    test('stops the evaluation when the role is missing', async ({ page }) => {
      const { deviceApps } = await mock(page, withLenovo({ deviceApps: error(403, 'Forbidden') }));
      await enter(page);
      await evaluate(page, 13).click();
      await expect(page.getByRole('alert')).toContainText(t('problem.forbidden.core'));
      expect(deviceApps().length).toBeLessThanOrEqual(10);
      await page.getByRole('button', { name: t('apps.scope.showTenant') }).click();
      await expectTiles(page, ['3', '5', '2', '2']);
    });

    test('marks devices that the device list does not contain', async ({ page }) => {
      await mock(page, { appDevices: list([{ id: 'device-1', deviceName: 'TEST-1' }, { id: 'gone', deviceName: 'TEST-GONE' }]) });
      await enter(page);
      await app(page, 'Test Tool').click();
      await page.locator('.versions .hbar').click();
      await expect(page.locator('.counts dd')).toHaveText(['2', '2', '1']);
      await expect(deviceRows(page).last()).toHaveText(`TEST-GONE${t('apps.devices.notListed')}`);
    });

    test('states the data basis in every export', async ({ page }) => {
      await mock(page);
      await enter(page, '#/apps?company=Contoso+GmbH');
      await page.getByRole('button', { name: t('apps.loadTenant') }).click();
      await expectTiles(page, ['3', '5', '2', '2']);
      const save = async (index: number, root = page.locator('.filterbar')) => {
        await root.getByRole('button', { name: t('exportMenu.button') }).click();
        const pending = page.waitForEvent('download');
        await root.locator('.menu button').nth(index).click();
        const file = await pending;
        return { name: file.suggestedFilename(), content: await readFile(await file.path()) };
      };
      const lines = async (file: Promise<{ content: Buffer }>) => (await file).content.toString('utf8').replace('\uFEFF', '').trim().split('\r\n').map((line) => line.split(language === 'de' ? ';' : ','));
      const about = async (file: Promise<{ content: Buffer }>) => strFromU8(unzipSync((await file).content)['xl/worksheets/sheet2.xml'] ?? new Uint8Array());

      const tenant = await lines(save(1));
      expect(tenant).toHaveLength(6);
      expect(tenant[0]).toEqual([t('field.app'), t('field.publisher'), t('field.version'), t('export.deviceCount'), t('export.basis')]);
      expect(tenant[1]).toEqual(['Test Reader', 'Contoso', '1.10', '3', t('export.basis.tenant')]);
      expect(tenant[5]?.[1]).toBe(t('value.notSpecified'));
      const workbook = save(0);
      expect((await workbook).name.startsWith(t('export.fileApps'))).toBe(true);
      expect(await about(workbook)).toContain(t('about.deviceFilters.unused'));
      expect(await about(workbook)).not.toContain('Contoso GmbH');

      await evaluate(page, 2).click();
      await expectTiles(page, ['3', '4', '1', '2']);
      const basis = t('export.basis.selection', { checked: 2, number: 2 });
      const selected = await lines(save(1));
      expect(selected[1]).toEqual(['Test Reader', 'Contoso', '1.10', '1', basis]);
      expect(await about(save(0))).toContain('Contoso GmbH');

      await app(page, 'Test Reader').click();
      await page.locator('.versions .hbar').first().click();
      const devices = await lines(save(1, page.getByRole('dialog')));
      expect(devices).toHaveLength(2);
      expect(devices[1]?.slice(0, 3)).toEqual(['TEST-1', 'Contoso GmbH', 'person1@test.example']);
      expect(devices[1]).toContain(basis);
    });

    test('keeps loaded data when the language changes', async ({ page }) => {
      const { apps } = await mock(page);
      await enter(page);
      await evaluate(page, 4).click();
      await expectTiles(page, ['3', '5', '2', '2']);
      const requests = apps().length;
      const other = createI18n(language === 'de' ? 'en' : 'de');
      await page.getByRole('button', { name: t('language.current', { language: t('language.auto') }) }).click();
      await page.getByRole('button', { name: language === 'de' ? 'English' : 'Deutsch' }).click();
      await expect(page.locator('.scope')).toContainText(other.t('apps.scope.showTenant'));
      await expect(page.getByRole('group', { name: other.t('apps.kpi.label') }).locator('.value')).toHaveText(['3', '5', '2', '2']);
      expect(apps()).toHaveLength(requests);
    });
  });
}
