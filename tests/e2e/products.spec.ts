// Product names of Macs, iPhones and iPads in both languages. All devices, product names and versions are invented or not tied to a device.
import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createI18n } from '../../src/i18n/i18n';
import { appleDevice, APPLE_DEVICES, DEVICES, error, hardware, list, mock, OTHERS, signIn, tile, watchProblems, type Responder, type Scenario } from './mock';

const MACS = [
  appleDevice('mac-family', 51, 'MacBook Pro', '26.2'),
  appleDevice('mac-known', 52, 'Mac mini (2024)', '27.1'),
  appleDevice('mac-new', 53, 'MacBook Pro', '26.2'),
  appleDevice('mac-silent', 54, 'MacBook Pro', '26.2'),
  appleDevice('mac-wrong', 55, 'Mac mini (2024)', '26.2'),
];
const MOBILES = [
  appleDevice('ios-air', 61, 'iPad Air', '27.1'),
  appleDevice('ios-hidden', 62, '', '27.1'),
  appleDevice('ios-phone', 63, 'iPhone 13', '27.1'),
];
const NAMES: Record<string, string | null> = {
  'mac-family': 'MacBookPro18,3', 'mac-known': 'Mac16,10', 'mac-new': 'Mac99,1', 'mac-silent': null, 'mac-wrong': 'Macmini8,1',
  'ios-air': 'iPad14,8', 'ios-hidden': 'iPad15,7', 'ios-phone': 'iPhone14,5',
};
const APPLE: Scenario = { others: list([...DEVICES, ...MACS, ...MOBILES]), hardware: hardware(NAMES) };
const idOf = (url: URL) => url.pathname.split('/').at(-1) ?? '';
const THROTTLED = { status: 429, headers: { 'Retry-After': '2' }, body: { error: { code: 'TooManyRequests', message: 'test' } } };
/** Many invented Macs and iPhones. Every tenth has a model that is known by its name. */
const many = (count: number) => Array.from({ length: count }, (_, index) => appleDevice(`${index % 2 ? 'ios' : 'mac'}-${index}`, 1000 + index, index % 20 < 2 ? (index % 2 ? 'iPhone 13' : 'Mac mini (2024)') : index % 2 ? 'iPhone' : 'MacBook Pro', '26.1'));
const productOf = (url: URL) => (idOf(url).startsWith('mac') ? 'MacBookPro18,3' : 'iPhone14,5');

for (const [language, locale] of [['de', 'de-DE'], ['en', 'en-US']] as const) {
  const i18n = createI18n(language, locale);
  const { t } = i18n;
  const enter = (page: Page, path: string) => signIn(page, path, t('signIn.button'));
  const names = (page: Page) => page.locator('.device-name');
  const banner = (page: Page, text: string) => page.locator('.banner').filter({ hasText: text });
  const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
  const openView = async (page: Page, view: 'overview' | 'macos' | 'ios' | 'android') => {
    await page.locator('.nav').getByRole('link', { name: t(`view.${view}`) }).click();
    await expect(page).toHaveTitle(t('app.pageTitle', { view: t(`view.${view}`) }));
  };
  const matchCard = (page: Page) => page.locator('.card').filter({ has: page.getByRole('heading', { name: t('field.match'), exact: true }) });
  const done = (page: Page) => expect(page.getByText(t('hardware.done'))).toHaveCount(1);
  /** Product name with its second line, and status. */
  const row = async (page: Page, name: string) => {
    const cells = await page.locator('table.devices tbody tr').filter({ hasText: name }).locator('th, td').allInnerTexts();
    return [cells[7], cells[9]].map((text) => text?.trim().replace(/\s*\n\s*/g, ' | '));
  };

  test.describe(`product names in ${language}`, () => {
    test.use({ locale });

    test('tell the model of a family, and leave the other views and the Windows figures alone', async ({ page }) => {
      const problems = watchProblems(page);
      const { hardwareIds, graph } = await mock(page, APPLE);
      await enter(page, '#/overview');
      await expect(tile(page, t('kpi.total'))).toHaveText('4');
      const windows = await page.locator('.tile').allInnerTexts();
      await openView(page, 'android');
      await expect(page.getByText(t('platform.none', { count: 12, platform: 'Android' }))).toBeVisible();
      expect(hardwareIds()).toEqual([]);

      await openView(page, 'macos');
      await done(page);
      const older = t('versionStatus.latestOfMajor');
      const unknown = `${older} | ${t('versionStatus.unknownModel')}`;
      expect(await row(page, 'MAC-FAMILY')).toEqual(['MacBookPro18,3 | Apple: MacBook Pro (14-inch, 2021)', older]);
      expect(await row(page, 'MAC-KNOWN')).toEqual(['Mac16,10 | Apple: Mac mini (2024)', t('versionStatus.current')]);
      expect(await row(page, 'MAC-NEW')).toEqual([`Mac99,1 | ${t('productName.notInData')}`, unknown]);
      expect(await row(page, 'MAC-SILENT')).toEqual([t('productName.missing'), unknown]);
      // The product name counts, and this model can run nothing newer.
      expect(await row(page, 'MAC-WRONG')).toEqual(['Macmini8,1 | Apple: Mac mini (2018)', `${t('versionStatus.current')} | ${t('versionStatus.forModel')}`]);
      expect(hardwareIds().sort()).toEqual(['mac-family', 'mac-known', 'mac-new', 'mac-silent', 'mac-wrong']);

      await openView(page, 'ios');
      await done(page);
      expect(await row(page, 'IOS-AIR')).toEqual(['iPad14,8 | Apple: iPad Air 11-inch (M2)', t('versionStatus.current')]);
      expect(await row(page, 'IOS-HIDDEN')).toEqual(['iPad15,7 | Apple: iPad (A16)', t('versionStatus.current')]);
      await expect(matchCard(page)).toContainText(t('unmatched.none', { count: 3 }));
      await openView(page, 'macos');
      await done(page);
      // One request for each device, with the only property that is needed.
      expect(hardwareIds()).toHaveLength(8);
      expect(new Set(hardwareIds()).size).toBe(8);
      expect(graph().filter(({ url, method }) => method !== 'GET' || (url.pathname.startsWith('/beta/') && url.pathname.includes('/mac-') && url.search !== '?$select=hardwareInformation'))).toEqual([]);

      await openView(page, 'overview');
      await expect(tile(page, t('kpi.total'))).toHaveText('4');
      expect(await page.locator('.tile').allInnerTexts()).toEqual(windows);
      const stored = await page.evaluate(() => JSON.stringify(localStorage) + JSON.stringify(sessionStorage));
      expect(stored).not.toMatch(/MacBookPro18|iPad14/);
      expect(problems).toEqual([]);
    });

    test('change the status from unknown to known while the table keeps its order', async ({ page }) => {
      let release: () => void = () => undefined;
      const open = new Promise<void>((resolve) => { release = resolve; });
      let available = false;
      await mock(page, { ...APPLE, hardware: (url, call) => ({ ...hardware(NAMES)(url, call), ...(idOf(url) === 'mac-family' && !available ? { until: open } : {}) }) });
      await enter(page, '#/macos?sort=productName');
      const progress = page.locator('.banner.progress');
      await expect(progress.getByRole('progressbar')).toHaveAttribute('value', '4');
      expect(await row(page, 'MAC-FAMILY')).toEqual([t('value.loading'), `${t('versionStatus.latestOfMajor')} | ${t('hardware.provisional')}`]);
      await expect(page.locator('.tile').filter({ hasText: t('versionStatus.outdated') })).toContainText(t('hardware.provisional'));
      await expect(page.locator('.card-head .sub').filter({ hasText: t('hardware.provisional') })).toHaveCount(3);
      const before = await names(page).allInnerTexts();
      available = true;
      release();
      await done(page);
      expect((await row(page, 'MAC-FAMILY'))[0]).toContain('MacBookPro18,3');
      expect(await names(page).allInnerTexts()).toEqual(before);
      await expect(page.getByText(t('hardware.provisional'))).toHaveCount(0);
      await button(page, t('platform.sortAgain')).click();
      await expect(names(page)).toHaveText(['MAC-KNOWN', 'MAC-NEW', 'MAC-FAMILY', 'MAC-WRONG', 'MAC-SILENT']);
      await expect(button(page, t('platform.sortAgain'))).toHaveCount(0);
    });

    test('list the values without a match and filter by them', async ({ page }) => {
      await mock(page, APPLE);
      await enter(page, '#/macos');
      await done(page);
      const card = matchCard(page);
      await expect(card).toContainText(t('unmatched.count', { number: 2, count: 5 }));
      await expect(card).toContainText(t('hardware.note'));
      await button(page, t('unmatched.show', { number: 2 })).click();
      await expect(card.locator('tbody tr')).toHaveText(['MacBook ProMac99,11', `MacBook Pro${t('productName.missing')}1`]);
      await card.locator('tbody button').first().click();
      await expect(names(page)).toHaveText(['MAC-NEW']);
      expect(page.url()).toContain('match=none');
      await page.reload();
      await expect(names(page)).toHaveText(['MAC-NEW']);
      await button(page, t('filter.reset')).click();

      await page.getByRole('searchbox').fill(language === 'de' ? 'produkt:14-inch' : 'product:14-inch');
      await expect(names(page)).toHaveText(['MAC-FAMILY']);
      await expect(page.locator('.product-name mark')).toHaveText('14-inch');
      await page.getByRole('searchbox').fill('');
      await button(page, t('filter.more')).click();
      await page.locator('.more').getByRole('button', { name: t('field.productName') }).click();
      await page.getByRole('checkbox', { name: /Mac16,10/ }).check();
      await page.keyboard.press('Escape');
      await expect(names(page)).toHaveText(['MAC-KNOWN']);
      await page.goto('#/android?productName=Mac16,10&match=none&sort=productName');
      await expect(page.locator('.chips')).toHaveCount(0);
    });

    test('explain the match in the details', async ({ page }) => {
      await mock(page, APPLE);
      await enter(page, '#/macos');
      await done(page);
      const details = async (name: string) => {
        await button(page, name).click();
        const dialog = page.getByRole('dialog', { name });
        const facts = await dialog.locator('dl').nth(1).locator('dt, dd').allInnerTexts();
        return { dialog, facts: facts.map((text) => text.trim()) };
      };
      const terms = (model: string, product: string, marketing: string, by: string) => [t('field.model'), model, t('field.productName'), product, t('field.marketingName'), marketing, t('match.basis'), by];
      const wrong = await details('MAC-WRONG');
      expect(wrong.facts).toEqual(terms('Mac mini (2024)', 'Macmini8,1', 'Mac mini (2018)', t('match.productName')));
      await expect(wrong.dialog).toContainText(t('match.contradiction'));
      await page.keyboard.press('Escape');
      const unknown = await details('MAC-NEW');
      expect(unknown.facts).toEqual(terms('MacBook Pro', 'Mac99,1', '–', t('match.none')));
      await expect(unknown.dialog).toContainText(t('mismatch.notInData', { name: 'Mac99,1' }));
      await page.keyboard.press('Escape');
      expect((await details('MAC-SILENT')).facts).toEqual(terms('MacBook Pro', t('productName.missing'), '–', t('match.none')));
      await expect(page.getByRole('dialog')).toContainText(t('mismatch.missing'));
    });

    test('can be canceled and continued, also across both views, and never read a device twice', async ({ page }) => {
      const devices = many(160);
      const { hardwareIds } = await mock(page, { others: list(devices), hardware: (url) => ({ body: { hardwareInformation: { productName: productOf(url) } }, delay: 150 }) });
      const answered = new Set<string>();
      page.on('requestfinished', (request) => {
        const url = new URL(request.url());
        if (url.search === '?$select=hardwareInformation') answered.add(idOf(url));
      });
      await enter(page, '#/macos');
      await expect(page.getByRole('progressbar')).toHaveAttribute('value', /[1-9]/);
      await openView(page, 'ios');
      await expect.poll(() => hardwareIds().some((id) => id.startsWith('ios'))).toBe(true);
      await expect(page.getByRole('progressbar')).toHaveAttribute('value', /[1-9]/);
      await button(page, t('action.cancel')).click();
      await expect(banner(page, t('hardware.fallback'))).toBeVisible();
      await page.waitForTimeout(300);
      const paused = hardwareIds().length;
      await page.waitForTimeout(600);
      expect(hardwareIds()).toHaveLength(paused);
      expect(paused).toBeLessThan(160);
      // The details still read their own device.
      await page.locator('tbody tr').filter({ hasText: t('productName.pending') }).first().getByRole('button').click();
      await expect(page.getByRole('dialog')).toContainText('iPhone14,5');
      expect(hardwareIds()).toHaveLength(paused + 1);
      await page.keyboard.press('Escape');
      await button(page, t('apps.continue')).click();
      await done(page);
      await openView(page, 'macos');
      await done(page);
      expect(answered.size).toBe(160);
      // Only requests that a change of the view or the cancellation interrupted are repeated.
      expect(hardwareIds().length).toBeLessThanOrEqual(160 + 20);
      await expect(matchCard(page)).toContainText(t('unmatched.none', { count: 80 }));
    });

    test('read the device with open details next and only once', async ({ page }) => {
      const devices = many(160);
      const { hardwareIds } = await mock(page, { others: list(devices), hardware: (url) => ({ body: { hardwareInformation: { productName: productOf(url) } }, delay: 250 }) });
      await enter(page, '#/macos?q=mac-14&sort=name');
      // Devices with an unknown model come first. The model of every tenth Mac is known.
      await expect.poll(() => hardwareIds().length).toBeGreaterThanOrEqual(20);
      expect(hardwareIds().slice(0, 20).filter((id) => Number(id.slice(4)) % 20 === 0)).toEqual([]);
      await expect(page.getByRole('progressbar')).toHaveAttribute('value', /[1-9]/);
      await button(page, 'MAC-140').click();
      await expect(page.getByRole('dialog')).toContainText('MacBookPro18,3', { timeout: 1500 });
      await page.keyboard.press('Escape');
      await done(page);
      expect(hardwareIds().filter((id) => id === 'mac-140')).toHaveLength(1);
      expect(hardwareIds()).toHaveLength(80);
    });

    test('wait while Graph throttles', async ({ page }) => {
      let throttled = 0;
      const { hardwareIds } = await mock(page, { ...APPLE, hardware: (url, call) => (idOf(url) === 'mac-new' && call === 1 ? ((throttled += 1), THROTTLED) : hardware(NAMES)(url, call)) });
      await enter(page, '#/macos');
      await expect(banner(page, t('app.throttled'))).toBeVisible();
      await done(page);
      expect(throttled).toBe(1);
      expect(hardwareIds().filter((id) => id === 'mac-new')).toHaveLength(2);
      expect((await row(page, 'MAC-NEW'))[0]).toContain('Mac99,1');
    });

    test('keep both views usable if Graph denies all of them', async ({ page }) => {
      const { hardwareIds } = await mock(page, { ...APPLE, others: list([...DEVICES, ...APPLE_DEVICES, ...OTHERS]), hardware: error(403, 'Forbidden') });
      await enter(page, '#/macos');
      const card = page.locator('.card').filter({ hasText: t('hardware.failed') });
      await expect(card).toContainText(t('problem.forbidden.core'));
      await expect(card).toContainText(t('hardware.fallback'));
      await expect(names(page)).toHaveCount(11);
      expect(await row(page, 'MAC-MODEL')).toEqual([t('productName.failed'), `${t('versionStatus.current')} | ${t('versionStatus.forModel')}`]);
      expect(hardwareIds().length).toBeLessThanOrEqual(10);
      await openView(page, 'ios');
      await expect(card).toBeVisible();
      await expect(names(page)).toHaveCount(9);
      await openView(page, 'android');
      await expect(names(page)).toHaveCount(2);
      await expect(card).toHaveCount(0);
    });

    test('retry single devices that failed', async ({ page }) => {
      let available = false;
      const failing: Responder = (url, call) => (idOf(url) === 'mac-family' && !available ? { status: 404, body: { error: { code: 'NotFound', message: 'test' } } } : hardware(NAMES)(url, call));
      const { hardwareIds } = await mock(page, { ...APPLE, hardware: failing });
      await enter(page, '#/macos');
      const failed = banner(page, t('hardware.someFailed', { count: 1 }));
      await expect(failed).toBeVisible();
      expect(await row(page, 'MAC-FAMILY')).toEqual([t('productName.failed'), `${t('versionStatus.latestOfMajor')} | ${t('versionStatus.unknownModel')}`]);
      await expect(names(page)).toHaveCount(5);
      const requests = hardwareIds().length;
      available = true;
      await button(page, 'MAC-FAMILY').click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toContainText(t('mismatch.failed'));
      await dialog.getByRole('button', { name: t('action.retry') }).click();
      await expect(dialog).toContainText('MacBook Pro (14-inch, 2021)');
      await page.keyboard.press('Escape');
      await expect(failed).toHaveCount(0);
      expect(hardwareIds()).toHaveLength(requests + 1);
    });

    test('are read again after a refresh and are part of the export', async ({ page }) => {
      const { hardwareIds } = await mock(page, APPLE);
      await enter(page, '#/macos?sort=name');
      await done(page);
      expect(hardwareIds()).toHaveLength(5);
      await page.getByRole('button', { name: t('header.refresh') }).click();
      await expect.poll(() => hardwareIds().length).toBe(10);
      await done(page);
      await button(page, t('exportMenu.button')).click();
      const pending = page.waitForEvent('download');
      await page.locator('.menu button').nth(1).click();
      const separator = language === 'de' ? ';' : ',';
      const text = (await readFile(await (await pending).path(), 'utf8')).replace('\uFEFF', '');
      const [header = ''] = text.split('\r\n');
      expect(header).toContain([t('field.model'), t('field.productName'), t('field.marketingName'), t('field.serialNumber')].join(separator));
      expect(text).toContain('"MacBookPro18,3"'.replaceAll('"', separator === ',' ? '"' : ''));
      expect(text).toContain('MacBook Pro (14-inch, 2021)');
      expect(text).toContain(t('productName.missing'));
    });
  });
}
