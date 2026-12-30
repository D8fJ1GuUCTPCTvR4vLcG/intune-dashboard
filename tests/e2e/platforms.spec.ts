// The views for macOS, iOS/iPadOS and Android in both languages.
import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createI18n } from '../../src/i18n/i18n';
import { ALL_SCOPES, devicePages, DEVICES, error, list, manyOthers, mock, OTHERS, signIn, tile, watchProblems, type Reply } from './mock';

const THROTTLED: Reply = { status: 429, body: { error: { code: 'TooManyRequests' } }, headers: { 'Retry-After': '2' } };

for (const [language, locale] of [['de', 'de-DE'], ['en', 'en-US']] as const) {
  const i18n = createI18n(language, locale);
  const { t } = i18n;
  const enter = (page: Page, path: string) => signIn(page, path, t('signIn.button'));
  const open = (page: Page, view: 'overview' | 'alerts' | 'macos' | 'ios' | 'android') => page.locator('.nav').getByRole('link', { name: t(`view.${view}`) }).click();
  const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
  const rows = (page: Page) => page.locator('table.devices tbody tr');
  const names = (page: Page) => page.locator('.device-name');
  const cells = async (page: Page, row: number) => (await rows(page).nth(row).locator('th, td').allInnerTexts()).map((text) => text.trim());
  const banner = (page: Page, text: string) => page.locator('.banner').filter({ hasText: text });
  const devices = (page: Page, platform: 'macos' | 'ios' | 'android') => tile(page, t('platform.devices', { platform: t(`view.${platform}`) }));

  test.describe(`platforms in ${language}`, () => {
    test.use({ locale });

    test('shows every device in its view, with all columns and one request for each page', async ({ page }) => {
      const problems = watchProblems(page);
      const { others, log } = await mock(page);
      await enter(page, '#/overview');
      await expect(tile(page, t('kpi.total'))).toHaveText('4');
      expect(others()).toHaveLength(0);
      const windows = await page.locator('.tile').allInnerTexts();

      await open(page, 'macos');
      await expect(page).toHaveTitle(t('app.pageTitle', { view: 'macOS' }));
      await expect(page.getByText(t('scope.platform', { platform: 'macOS' }))).toBeVisible();
      await expect(page.locator('table.devices thead th')).toHaveText(
        [t('field.device'), t('field.managedBy'), t('field.ownership'), t('field.compliance'), t('field.osVersion'), t('field.lastSync'), t('field.model'), t('field.productName'), t('field.serialNumber'), t('field.versionStatus'), t('field.latestVersion'), t('field.behind')].map((name) => new RegExp(`^${name}`)),
      );
      await expect(names(page)).toHaveText(['MAC-2', 'MAC-1']);
      const [name, managed, ownership, compliance, version, sync, model, , serial] = await cells(page, 0);
      expect([name, managed, ownership, compliance, version, model, serial]).toEqual(['MAC-2', 'Co-managed', t('ownership.company'), t('compliance.noncompliant'), '15.9 (24W1)', 'Testgerät', 'SN-mac-2']);
      expect(sync).toContain(i18n.daysAgo(20));
      await expect(rows(page).first().locator('td').nth(4)).toHaveAttribute('title', /20\d\d/);
      await expect(banner(page, t('platform.unassigned', { count: 1, systems: 'Linux (1)' }))).toBeVisible();

      await open(page, 'ios');
      await expect(names(page)).toHaveText(['IOS-2', 'IOS-3', 'IOS-1']);
      const never = await cells(page, 0);
      expect(never[2]).toBe(t('ownership.personal'));
      expect(never[5]).toContain(t('value.neverSynced'));
      expect([never[6], never[8]]).toEqual(['iPad99,2', t('value.notAvailable')]);
      await expect(page.locator('.vbar .name')).toHaveText(['18.10', '18.2', '9.3']);

      await open(page, 'android');
      await expect(names(page)).toHaveText(['=cmd|<img src=x onerror=alert(1)>', 'AND-2']);
      expect((await cells(page, 0)).slice(1, 4)).toEqual(['googleCloudDevicePolicyController', t('ownership.unknown'), t('compliance.unknown')]);
      expect((await cells(page, 1)).slice(1, 5)).toEqual([t('value.unknown'), t('ownership.personal'), t('compliance.compliant'), t('value.unknown')]);

      // Two pages for all three views, without a filter that Intune answers incompletely, and the Windows figures are the same as before.
      expect(others()).toHaveLength(2);
      expect(others().filter(({ url }) => url.searchParams.has('$filter'))).toEqual([]);
      // Leaving for a Windows view cancels a request that is still running.
      await expect(page.getByText(t('platform.companiesLoading'))).toHaveCount(0);
      await open(page, 'overview');
      await expect(tile(page, t('kpi.total'))).toHaveText('4');
      expect(await page.locator('.tile').allInnerTexts()).toEqual(windows);
      await expect(rows(page)).toHaveCount(4);
      expect(log.filter(({ url, method }) => url.hostname === 'graph.microsoft.com' && method !== 'GET')).toEqual([]);

      // Nothing about these devices is stored.
      const stored = await page.evaluate(async () => {
        const texts = [JSON.stringify(localStorage), JSON.stringify(sessionStorage)];
        for (const { name = '' } of await indexedDB.databases()) {
          const database = await new Promise<IDBDatabase>((resolve, reject) => {
            const request = indexedDB.open(name);
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(new Error('indexedDB'));
          });
          for (const store of database.objectStoreNames) {
            texts.push(JSON.stringify(await new Promise((resolve) => {
              const request = database.transaction(store).objectStore(store).getAll();
              request.onsuccess = () => resolve(request.result);
            })));
          }
          database.close();
        }
        return texts.join('\n');
      });
      expect(stored).toContain('Contoso GmbH');
      expect(stored).not.toMatch(/mac-1|SN-ios|Testwerk|Testgerät/i);
      expect(problems).toEqual([]);
    });

    test('filters with tiles, chart, menus and search, and keeps everything in the address', async ({ page }) => {
      await mock(page);
      await enter(page, '#/ios');
      await expect(names(page)).toHaveCount(3);
      const compliant = page.locator('.tile').filter({ hasText: new RegExp(`^${t('compliance.compliant')}`) });
      await expect(compliant).toContainText(t('platform.share', { share: i18n.share(1, 3), count: 3 }));
      await compliant.click();
      await expect(names(page)).toHaveText(['IOS-1']);
      await expect(devices(page, 'ios')).toHaveText('3');
      await compliant.click();
      await page.getByRole('button', { name: t('chart.bar', { name: '18.10', count: 1, share: i18n.share(1, 3) }) }).click();
      await expect(names(page)).toHaveText(['IOS-2']);
      await button(page, t('filter.reset')).click();
      await page.locator('.tile').filter({ hasText: t('kpi.stale', { days: 14 }) }).click();
      await expect(names(page)).toHaveText(['IOS-2', 'IOS-3']);
      await page.getByRole('button', { name: t('filter.more') }).click();
      await page.getByRole('combobox', { name: t('field.lastSync') }).selectOption('active');
      await expect(names(page)).toHaveText(['IOS-1']);
      await page.getByRole('combobox', { name: t('field.lastSync') }).selectOption('any');
      await page.locator('.more').getByRole('button', { name: t('field.model'), exact: true }).click();
      await page.getByRole('checkbox', { name: /iPhone99,1/ }).check();
      await page.keyboard.press('Escape');
      await expect(names(page)).toHaveText(['IOS-1']);
      await button(page, t('filter.reset')).click();

      await page.getByRole('searchbox').fill(language === 'de' ? 'besitz:privat ios' : 'ownership:personal ios');
      await expect(names(page)).toHaveText(['IOS-2']);
      await expect(page.locator('tbody mark').first()).toHaveText('IOS');
      await page.getByRole('button', { name: new RegExp(`^${t('field.osVersion')}`) }).last().click();
      const address = page.url();
      expect(address).toContain('sort=osVersion');
      expect(address).not.toContain('status=');
      await page.reload();
      await expect(names(page)).toHaveText(['IOS-2']);
      expect(page.url()).toBe(address);
    });

    test('shows details without Windows sections and exports the columns in the order of the table', async ({ page }) => {
      await mock(page);
      await enter(page, '#/ios');
      await names(page).first().click();
      const dialog = page.getByRole('dialog', { name: 'IOS-2' });
      await expect(dialog.locator('dt')).toHaveText([
        t('field.versionStatus'), t('apple.source'), t('field.model'), t('field.productName'), t('field.marketingName'), t('match.basis'), t('field.managedBy'), t('field.ownership'), t('field.compliance'), t('field.osVersion'), t('field.lastSync'), t('field.serialNumber'), t('field.primaryUser'), t('field.company'),
        t('field.manufacturer'), t('field.os'), t('field.tenant'), t('field.intuneDeviceId'), t('details.management'),
      ]);
      await expect(dialog).toContainText(t('platform.serial.ios'));
      await expect(dialog.getByRole('heading')).toHaveCount(4);
      await expect(dialog.getByRole('link').last()).toHaveAttribute('href', 'https://intune.microsoft.com/#view/Microsoft_Intune_Devices/DeviceSettingsMenuBlade/~/overview/mdmDeviceId/ios-2');
      await page.keyboard.press('Escape');

      await open(page, 'android');
      await button(page, t('exportMenu.button')).click();
      const pending = page.waitForEvent('download');
      await page.locator('.menu button').nth(1).click();
      const download = await pending;
      expect(download.suggestedFilename()).toContain(t('export.filePlatform', { platform: 'android' }));
      const [header, first, second] = (await readFile(await download.path(), 'utf8')).replace('\uFEFF', '').split('\r\n');
      const separator = language === 'de' ? ';' : ',';
      expect(header).toBe(
        [t('field.device'), t('field.managedBy'), t('field.ownership'), t('field.compliance'), t('field.osVersion'), t('field.lastSync'), t('field.model'), t('field.serialNumber'), t('field.primaryUser'), t('field.company'), t('field.manufacturer'), t('field.intuneDeviceId')].join(separator),
      );
      expect(first).toContain(`'=cmd|<img src=x onerror=alert(1)>${separator}googleCloudDevicePolicyController`);
      expect(second?.split(separator)[7]).toBe(t('value.notAvailable'));
    });

    test('says how many devices Intune returned if only Windows is among them', async ({ page }) => {
      await mock(page, { others: list(DEVICES) });
      await enter(page, '#/macos');
      for (const view of ['macos', 'ios', 'android'] as const) {
        await open(page, view);
        await expect(page.getByText(t('platform.none', { count: 4, platform: t(`view.${view}`) }))).toBeVisible();
      }
    });

    test('says when a platform has no devices', async ({ page }) => {
      await mock(page, { others: list(OTHERS.filter(({ id }) => !id.startsWith('and'))) });
      await enter(page, '#/android');
      await expect(page.getByText(t('platform.none', { count: 6, platform: 'Android' }))).toBeVisible();
      await expect(page.locator('.filterbar')).toHaveCount(0);
      await open(page, 'macos');
      await expect(names(page)).toHaveCount(2);
    });

    test('explains a missing role and leaves the Windows views alone', async ({ page }) => {
      await mock(page, { others: error(403, 'Forbidden') });
      await enter(page, '#/ios');
      await expect(page.locator('.card').filter({ hasText: t('platform.failed') })).toContainText(t('problem.forbidden.core'));
      await open(page, 'overview');
      await expect(rows(page)).toHaveCount(4);
      await expect(page.getByText(t('platform.failed'))).toHaveCount(0);
    });

    test('keeps the loaded pages while Graph throttles, and can be canceled and continued', async ({ page }) => {
      const pages = devicePages(OTHERS, 3);
      let available = false;
      const { others } = await mock(page, { others: (url, call) => (url.searchParams.get('$skiptoken') === '3' && !available ? THROTTLED : pages(url, call)) });
      await enter(page, '#/ios');
      const progress = banner(page, t('app.throttled'));
      await expect(progress).toContainText(t('platform.loaded', { count: 6 }));
      await expect(progress).toContainText(t('apps.partial'));
      await expect(names(page)).toHaveCount(3);
      await button(page, t('action.cancel')).click();
      await expect(banner(page, t('platform.cancelled', { count: 6 }))).toBeVisible();
      const requests = others().length;
      await page.waitForTimeout(2500);
      expect(others()).toHaveLength(requests);
      available = true;
      await button(page, t('apps.continue')).click();
      await expect(banner(page, 'Linux (1)')).toBeVisible();
      await open(page, 'android');
      await expect(names(page)).toHaveCount(2);
      expect(others().filter(({ url }) => !url.searchParams.has('$skiptoken'))).toHaveLength(1);
    });

    test('continues when the view changes while loading, and pauses in the Windows views', async ({ page }) => {
      const pages = devicePages(manyOthers(60), 6);
      const { others } = await mock(page, { others: (url, call) => ({ ...pages(url, call), delay: 250 }) });
      await enter(page, '#/macos');
      await expect(devices(page, 'macos')).toBeVisible();
      await open(page, 'ios');
      await expect(devices(page, 'ios')).toBeVisible();
      await open(page, 'overview');
      await expect(tile(page, t('kpi.total'))).toHaveText('4');
      await page.waitForTimeout(400);
      const paused = others().length;
      await page.waitForTimeout(700);
      expect(others()).toHaveLength(paused);
      expect(paused).toBeLessThan(10);
      await open(page, 'android');
      await expect(devices(page, 'android')).toHaveText('20');
      await expect(page.locator('.progress')).toHaveCount(0);
      expect(new Set(others().map(({ url }) => url.search)).size).toBe(10);
    });

    test('works without the permission for companies', async ({ page }) => {
      await mock(page, { scopes: ALL_SCOPES.filter((scope) => scope !== 'User.Read.All') });
      await enter(page, '#/ios');
      await expect(names(page)).toHaveCount(3);
      await expect(page.locator('details.banner')).toContainText(t('problem.notGranted.company'));
      await names(page).nth(1).click();
      await expect(page.getByRole('dialog')).toContainText(`Kiosk (${t('companySource.category')})`);
    });

    test('asks for the company of users without a Windows device only', async ({ page }) => {
      const { graph } = await mock(page, { users: (url) => ({ body: { value: (url.searchParams.get('$filter')?.match(/[0-9a-f-]{36}/g) ?? []).map((id) => ({ id, companyName: id.endsWith('6') ? 'Northwind' : 'Contoso GmbH' })) } }) });
      await enter(page, '#/overview');
      await expect(tile(page, t('kpi.total'))).toHaveText('4');
      await open(page, 'android');
      await names(page).first().click();
      await expect(page.getByRole('dialog')).toContainText(`Northwind (${t('companySource.user')})`);
      const users = graph().filter(({ url }) => url.pathname === '/v1.0/users');
      expect(users).toHaveLength(2);
      expect(users[1]?.url.searchParams.get('$filter')?.match(/[0-9a-f-]{36}/g)?.map((id) => id.slice(-1))).toEqual(['6', '7', '8']);
    });

    test('refreshes the list only after it was loaded', async ({ page }) => {
      const { others } = await mock(page, { others: list(OTHERS) });
      await enter(page, '#/overview');
      await expect(tile(page, t('kpi.total'))).toHaveText('4');
      await page.getByRole('button', { name: t('header.refresh') }).click();
      await expect(page.getByRole('button', { name: t('header.refresh') })).toBeEnabled();
      expect(others()).toHaveLength(0);
      await open(page, 'macos');
      await expect(names(page)).toHaveCount(2);
      expect(others()).toHaveLength(1);
      await page.getByRole('button', { name: t('header.refresh') }).click();
      await expect.poll(() => others().length).toBe(2);
      await expect(names(page)).toHaveCount(2);
    });

    test('keeps old links and never mixes the filters of the platforms', async ({ page }) => {
      await mock(page);
      await enter(page, '#/overview?manufacturer=Northwind&sync=stale');
      await expect(rows(page)).toHaveCount(1);
      await open(page, 'macos');
      await expect(names(page)).toHaveCount(2);
      expect(new URL(page.url()).hash).toBe('#/macos');
      await page.goto('#/devices?manufacturer=Northwind');
      await expect(rows(page)).toHaveCount(1);
      await page.goto('#/android?manufacturer=Northwind&status=behind1&unsupported=1&bios=outdated');
      await expect(names(page)).toHaveCount(2);
      await expect(page.locator('.chips')).toHaveCount(0);
    });
  });
}
