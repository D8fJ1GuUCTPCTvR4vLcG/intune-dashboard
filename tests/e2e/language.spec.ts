// Every view and state in a German, an English and an unsupported browser language.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { readFile } from 'node:fs/promises';
import { createI18n, type I18n } from '../../src/i18n/i18n';
import { LANGUAGE_KEYS, LANGUAGES, type Language } from '../../src/i18n/languages';
import type { Message } from '../../src/i18n/types';
import { APPLE_DEVICES, DEVICES, error, hardware, list, mock, OTHERS, signIn, tile, watchProblems, withLenovo, type Scenario } from './mock';

const BROWSERS = [
  { locale: 'de-DE', language: 'de', format: 'de-DE' },
  { locale: 'en-GB', language: 'en', format: 'en-GB' },
  // Not supported, so English with its default format.
  { locale: 'fr-FR', language: 'en', format: 'en-US' },
] as const;
const VIEWS = ['overview', 'patches', 'bios', 'apps', 'macos', 'ios', 'android', 'alerts', 'permissions'] as const;
const PLATFORMS: readonly string[] = ['macos', 'ios', 'android'];
/** Every BIOS and version status. */
/** Every kind of product name: known, unknown, contradicting the model, missing and not readable. */
const PRODUCT_NAMES = hardware({ 'mac-current': 'Mac16,10', 'mac-older': 'Mac99,1', 'mac-model': 'Mac16,10', 'mac-unknown': 'Mac99,1', 'ios-current': 'iPhone14,5', 'ios-older': 'iPhone11,8', 'ios-1': 'iPhone99,1' });
const EVERYTHING = withLenovo({
  others: list([...OTHERS, ...APPLE_DEVICES]),
  hardware: (url, call) => (url.pathname.endsWith('-none') ? { status: 404, body: {} } : PRODUCT_NAMES(url, call)),
});

const rows = (page: Page) => page.locator('table.devices tbody tr');
const open = (page: Page, name: string) => page.locator('.nav').getByRole('link', { name }).click();
const enter = (page: Page, { t }: I18n, path = '') => signIn(page, path, t('signIn.button'));

/** One expression for each text of a dictionary. Texts without words of their own say nothing about the language. */
function patterns(language: Language): RegExp[] {
  return Object.values(LANGUAGES[language].messages as Readonly<Record<string, Message>>)
    .flatMap((message) => (typeof message === 'string' ? [message] : Object.values(message)))
    .flatMap((message) => message.split(/<b>|<\/b>|<code>.*?<\/code>/))
    .map((part) => part.trim())
    .filter((part) => /\p{L}{2,}/u.test(part.replace(/\{\w+\}/g, '')))
    .map((part) => new RegExp(`^${part.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{\w+\}/g, '.+?')}$`, 's'));
}
const PATTERNS = Object.fromEntries(LANGUAGE_KEYS.map((language) => [language, patterns(language)])) as Record<Language, RegExp[]>;

/** Everything that a user can see or hear. */
const visibleTexts = (page: Page) =>
  page.evaluate(() => {
    const found = new Set<string>();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const { parentElement, textContent } = walker.currentNode;
      if (!parentElement?.closest('noscript, script, .languages')) found.add(textContent?.trim() ?? '');
    }
    for (const name of ['title', 'aria-label', 'aria-valuetext', 'aria-description', 'placeholder', 'alt']) {
      for (const element of document.querySelectorAll(`[${name}]`)) found.add(element.getAttribute(name)?.trim() ?? '');
    }
    return [document.title, ...found].filter(Boolean);
  });

async function foreignTexts(page: Page, language: Language): Promise<string[]> {
  const foreign = LANGUAGE_KEYS.filter((other) => other !== language).flatMap((other) => PATTERNS[other]);
  return (await visibleTexts(page)).filter((text) => foreign.some((pattern) => pattern.test(text)) && !PATTERNS[language].some((pattern) => pattern.test(text)));
}

async function expectOneLanguage(page: Page, language: Language, where: string) {
  await expect(page.locator('html')).toHaveAttribute('lang', language);
  expect({ where, mixed: await foreignTexts(page, language) }).toEqual({ where, mixed: [] });
}

/** Text that is cut off, unless the element is meant to scroll or shows the full text in a tooltip. */
const truncated = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('button, a, h1, h2, h3, dt, dd, p, .label, .foot, .name, .pill, .sub, th')]
      .filter((element) => element.scrollWidth > element.clientWidth + 1 && element.clientWidth > 1 && getComputedStyle(element).display !== 'inline')
      .filter((element) => ['hidden', 'clip'].includes(getComputedStyle(element).overflowX) && !element.closest('.sr-only, [title]'))
      .map((element) => `${element.className || element.tagName}: ${element.textContent}`),
  );

test('the search for foreign texts finds texts, labels and parameters', async ({ page }) => {
  await page.setContent('<title>x</title><button title="Close" aria-label="Schließen">Geräte</button><p>5 Geräte</p><p>Version 1</p><p>Alle 12 anzeigen</p>');
  expect((await foreignTexts(page, 'en')).sort()).toEqual(['5 Geräte', 'Alle 12 anzeigen', 'Geräte', 'Schließen']);
  expect(await foreignTexts(page, 'de')).toEqual(['Close']);
});

for (const { locale, language, format } of BROWSERS) {
  const i18n = createI18n(language, format);
  const { t } = i18n;

  test.describe(`browser language ${locale}`, () => {
    test.use({ locale });

    test('shows every view, detail and dialog in one language', async ({ page }) => {
      test.slow();
      const problems = watchProblems(page);
      await mock(page, EVERYTHING);
      await page.goto('');
      await expect(page.getByRole('button', { name: t('signIn.button') })).toBeVisible();
      await expectOneLanguage(page, language, 'sign-in');
      await enter(page, i18n);
      await expect(tile(page, t('kpi.total'))).toHaveText('13');
      await expect(tile(page, t('kpi.current', { month: i18n.month('2026-06') }))).toHaveText(i18n.share(11, 13));
      const check = (where: string) => expectOneLanguage(page, language, where);

      for (const view of VIEWS) {
        await open(page, t(`view.${view}`));
        await expect(page).toHaveTitle(t('app.pageTitle', { view: t(`view.${view}`) }));
        if (view === 'bios') await expect(page.locator('.progress')).toHaveCount(0);
        if (view === 'apps') await expect(page.getByRole('button', { name: 'Test Reader' })).toBeVisible();
        await expect(page.locator('main .card').first()).toBeVisible();
        if (view === 'macos' || view === 'ios') {
          await expect(page.getByText(t('hardware.someFailed', { count: 1 }))).toBeVisible();
          await page.locator('.card').filter({ hasText: t('hardware.note') }).getByRole('button').click();
        }
        await check(view);
        for (const button of await page.locator('.toggle-table').all()) await button.click();
        await check(`${view} as tables`);
        if (view !== 'macos' && view !== 'ios') continue;
        for (const row of await rows(page).all()) {
          await row.getByRole('button').click();
          await expect(page.getByRole('dialog')).toBeVisible();
          await check(`details of ${await page.getByRole('dialog').getByRole('heading').first().innerText()}`);
          await page.keyboard.press('Escape');
        }
        await page.goto(`#/${view}?versionStatus=unsupported&versionStatus=notAssessable&behind=none&behind=over90&behind=unknown`);
        await expect(page.locator('.chip')).toHaveCount(5);
        await check(`filters of ${view}`);
      }

      await open(page, t('view.overview'));
      await page.getByRole('searchbox', { name: t('search.label') }).focus();
      await check('search help');
      await page.keyboard.press('Escape');
      await page.locator('.account summary').click();
      await check('account');
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: t('filter.more') }).click();
      for (const field of ['field.company', 'field.windowsVersion', 'field.windowsBuild', 'field.manufacturer'] as const) {
        await page.locator('.filterbar').getByRole('button', { name: new RegExp(`^${t(field)}`) }).click();
        await check(field);
        await page.locator('.popover input[type=checkbox]').last().check();
        await page.keyboard.press('Escape');
      }
      await page.getByRole('button', { name: t('filter.reset') }).click();
      await page.goto('#/overview?status=behind1&month=2026-05&os=Windows+11&risk=low&risk=medium&threat=high&sync=stale&q=test');
      await expect(page.locator('.chip')).toHaveCount(8);
      await check('chips');
      await rows(page).first().getByRole('button').click();
      await expect(page.getByRole('dialog')).toContainText(t('risk.behind1'));
      await check('details');
      await page.keyboard.press('Escape');
      await page.goto('#/bios');
      await rows(page).filter({ hasText: 'TEST-11' }).getByRole('button').click();
      await expect(page.getByRole('dialog')).toContainText(t('details.bios'));
      await check('details with BIOS');
      await page.getByRole('dialog').getByText(t('details.apps')).click();
      await expect(page.getByRole('dialog')).toContainText(t('details.apps.none'));
      await check('details without apps');
      await page.keyboard.press('Escape');

      await page.goto('#/apps?publisher=&publisher=Contoso&app=test&several=1&company=Contoso+GmbH');
      await page.getByRole('searchbox').focus();
      await check('app search help');
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: 'Test Reader' }).click();
      await check('versions');
      await page.getByRole('button', { name: /^1\.10/ }).click();
      await expect(page.getByRole('dialog')).toContainText(t('apps.devices.differ'));
      await check('devices of a version');
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: t('apps.evaluate', { count: 2 }) }).click();
      await expect(page.locator('.scope')).toContainText(t('apps.scope.showTenant'));
      await expect(page.getByText(t('apps.someEmpty', { count: 1 }))).toBeVisible();
      await check('evaluated devices');
      await page.locator('.scope').getByRole('button', { name: t('filter.reset') }).click();
      // The apps of TEST-11 are already known from its details.
      await expect(page.getByText(t('apps.missing', { count: 10 }))).toBeVisible();
      await check('incomplete evaluation');

      await page.getByRole('button', { name: t('catalog.title') }).click();
      await expect(page.getByRole('dialog').getByRole('table')).toHaveCount(4);
      await check('catalog');
      await page.getByRole('button', { name: t('action.close') }).click();
      await open(page, t('view.overview'));
      await page.getByRole('button', { name: t('trend.delete') }).click();
      await check('confirmation');
      // The product names of two devices fail on purpose. Every other failed answer is still listed with its address.
      const expected = /\/(?:mac|ios)-none\?\$select=hardwareInformation$|^Failed to load resource: .* 404 /;
      expect(problems.filter((problem) => !expected.test(problem))).toEqual([]);
    });

    test('explains errors in the same language', async ({ page }) => {
      await page.goto('http://localhost:4174/intune-dashboard/');
      await expect(page.getByRole('alert')).toContainText(t('config.title'));
      await expectOneLanguage(page, language, 'configuration');

      const scenario: Scenario = { loginError: { error: 'access_denied', description: 'AADSTS53003: blocked' } };
      await mock(page, scenario);
      for (const [description, kind] of [
        ['AADSTS53003: blocked', 'conditionalAccess'],
        ['AADSTS50105: not assigned', 'notAssigned'],
        ['AADSTS65001: no consent', 'consent'],
        ['The user cancelled', 'cancelled'],
      ] as const) {
        scenario.loginError = { error: 'access_denied', description };
        await enter(page, i18n);
        await expect(page.getByRole('alert')).toContainText(t(`auth.${kind}.title`));
        await expectOneLanguage(page, language, kind);
      }
    });

    for (const [name, scenario, expected] of [
      ['missing role', { devices: error(403, 'Forbidden'), alerts: error(403, 'Forbidden') }, t('problem.forbidden.core')],
      ['expired session', { devices: error(401, 'InvalidAuthenticationToken') }, t('auth.expired.title')],
      ['failed service', { devices: error(400, 'BadRequest') }, t('problem.unavailable.service')],
      ['throttling', { devices: (_, call) => (call === 1 ? { status: 429, headers: { 'Retry-After': '2' } } : { body: { value: DEVICES } }) }, t('app.throttled')],
      ['empty tenant', { devices: list([]), beta: list([]) }, t('app.noDevices')],
      ['missing optional data', { users: error(403, 'Authorization_RequestDenied'), alerts: error(403, 'Forbidden'), beta: error(400, 'BadRequest') }, t('app.editionUnavailable')],
    ] satisfies [string, Scenario, string][]) {
      test(`explains: ${name}`, async ({ page }) => {
        await mock(page, scenario);
        await enter(page, i18n);
        await expect(page.getByText(expected).first()).toBeVisible();
        await expectOneLanguage(page, language, name);
        await open(page, t('view.alerts'));
        await expectOneLanguage(page, language, `${name}, security`);
      });
    }

    test('exports headers, values, sheets and file names in the same language', async ({ page }) => {
      await mock(page, withLenovo());
      await enter(page, i18n, '#/overview?status=behind1');
      await expect(rows(page)).toHaveCount(1);
      const save = async (index: number) => {
        await page.getByRole('button', { name: t('exportMenu.button') }).click();
        const pending = page.waitForEvent('download');
        await page.locator('.menu button').nth(index).click();
        const file = await pending;
        return { name: file.suggestedFilename(), content: await readFile(await file.path()) };
      };
      // The format that fits the region is the first CSV entry.
      const separator = language === 'de' ? ';' : ',';
      const csv = await save(1);
      expect(csv.name.startsWith(t('export.fileDevices'))).toBe(true);
      const [header, line] = csv.content.toString('utf8').replace('\uFEFF', '').split('\r\n');
      expect(header?.split(separator).slice(0, 3)).toEqual([t('field.device'), t('field.company'), t('export.companySource')]);
      expect(line).toContain(t('patch.behind1'));
      expect(line).toContain(t('risk.behind1'));
      expect(line).toContain('2026-05');

      const read = (content: Buffer) => Object.fromEntries(Object.entries(unzipSync(content)).map(([name, bytes]) => [name, strFromU8(bytes)]));
      const devices = read((await save(0)).content);
      expect(devices['xl/workbook.xml']).toContain(`<sheet name="${t('export.sheetDevices')}"`);
      expect(devices['xl/workbook.xml']).toContain(`<sheet name="${t('export.sheetAbout')}"`);
      expect(devices['xl/worksheets/sheet2.xml']).toContain(t('about.risk.text'));
      expect(devices['xl/worksheets/sheet2.xml']).toContain(t('about.filterOf', { field: t('field.patchLevel') }));

      await page.goto('#/bios');
      await expect(page.locator('.progress')).toHaveCount(0);
      const bios = await save(0);
      expect(bios.name.startsWith(t('export.fileBios'))).toBe(true);
      expect(read(bios.content)['xl/worksheets/sheet1.xml']).toContain(t('biosStatus.incomparable'));
    });
  });
}

test.describe('English', () => {
  test.use({ locale: 'en-US' });
  const { t } = createI18n('en', 'en-US');

  for (const colorScheme of ['light', 'dark'] as const) {
    test(`meets WCAG 2.2 AA in every view (${colorScheme})`, async ({ page }) => {
      test.slow();
      await page.emulateMedia({ colorScheme });
      await mock(page, EVERYTHING);
      const check = async (name: string) => {
        // Scrolled content under the sticky filter bar would count as too small to click.
        await page.evaluate(() => window.scrollTo(0, 0));
        const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
        expect(violations.map(({ id, nodes }) => `${name}: ${id} ${nodes[0]?.html ?? ''}`)).toEqual([]);
      };
      await page.goto('');
      await page.getByRole('button', { name: /^Language/ }).click();
      await check('sign-in with the language menu');
      await signIn(page, '', t('signIn.button'));
      await expect(tile(page, t('kpi.total'))).toHaveText('13');
      for (const view of VIEWS) {
        await open(page, t(`view.${view}`));
        if (view === 'bios') await expect(page.locator('.progress')).toHaveCount(0);
        if (view === 'apps') {
          await page.getByRole('button', { name: 'Test Reader' }).click();
          await check('versions');
          await page.getByRole('button', { name: /^1\.10/ }).click();
          await expect(page.getByRole('dialog').getByRole('table')).toBeVisible();
          await check('devices of a version');
          await page.keyboard.press('Escape');
          await page.getByRole('button', { name: t('apps.evaluate', { count: 13 }) }).click();
          await page.getByText(t('apps.someEmpty', { count: 10 })).click();
        }
        if (view === 'macos' || view === 'ios') await page.locator('.card').filter({ hasText: t('hardware.note') }).getByRole('button').click();
        if (PLATFORMS.includes(view)) {
          await rows(page).first().getByRole('button').click();
          await check(`details of ${view}`);
          await page.keyboard.press('Escape');
          await page.getByRole('button', { name: t('filter.more') }).click();
        }
        await check(view);
      }
      await open(page, t('view.overview'));
      await rows(page).first().getByRole('button').click();
      await page.getByText(t('details.apps')).click();
      await expect(page.locator('details.section')).toContainText(t('apps.note.gaps'));
      await check('details');
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: t('catalog.title') }).click();
      await expect(page.getByRole('dialog').getByRole('table')).toHaveCount(4);
      await check('catalog');
    });
  }
});

for (const { locale, language } of BROWSERS.slice(0, 2)) {
  test.describe(`layout in ${language}`, () => {
    test.use({ locale });
    const { t } = createI18n(language, locale);
    for (const width of [375, 768, 1440]) {
      test(`cuts off no text at a width of ${width} pixels`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        const check = async (where: string) => {
          expect({ where, overflow: await page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth)), cut: await truncated(page) }).toEqual({ where, overflow: 0, cut: [] });
        };
        await page.goto('');
        await expect(page.getByRole('button', { name: t('signIn.button') })).toBeVisible();
        await check('sign-in');
        await page.goto('?demo=1');
        await expect(rows(page).first()).toBeVisible();
        for (const view of ['patches', 'bios', 'apps', 'macos', 'ios', 'android', 'alerts', 'overview'] as const) {
          await open(page, t(`view.${view}`));
          await expect(page.locator('main .card').first()).toBeVisible();
          await check(view);
          // The current view stays visible in the navigation, which scrolls on small screens.
          // Chrome and Edge scroll by whole pixels, so a fraction of a pixel can stay hidden.
          await expect(page.locator('.nav [aria-current]')).toBeInViewport({ ratio: 0.97 });
          if (PLATFORMS.includes(view)) {
            await expect(rows(page).first()).toBeVisible();
            await page.getByRole('button', { name: t('filter.more') }).click();
            await check(`${view} with devices`);
            await rows(page).first().getByRole('button').click();
            await check(`details of ${view}`);
            await page.keyboard.press('Escape');
          }
          if (view === 'apps') {
            await page.getByRole('button', { name: 'Contoso Browser' }).click();
            await page.locator('.versions .hbar').first().click();
            await expect(page.getByRole('dialog').getByRole('table')).toBeVisible();
            await check('devices of a version');
            await page.keyboard.press('Escape');
            await page.getByRole('button', { name: t('apps.evaluate', { count: 600 }) }).click();
            await expect(page.locator('.progress')).toBeVisible();
            await check('evaluation');
          }
        }
        await page.getByRole('button', { name: t('language.current', { language: t('language.auto') }) }).click();
        // One row of buttons, also with the longer German texts.
        const tops = await page.locator('.header .actions .btn').evaluateAll((buttons) => buttons.map((button) => Math.round(button.getBoundingClientRect().top)));
        expect(new Set(tops).size).toBe(1);
        const box = await page.locator('.languages').boundingBox();
        expect(box && box.x >= 0 && box.x + box.width <= width).toBe(true);
        await page.keyboard.press('Escape');
        await rows(page).first().getByRole('button').click();
        await expect(page.getByRole('dialog')).toBeVisible();
        await check('details');
      });
    }
  });
}

test.describe('switching the language', () => {
  const german = createI18n('de', 'de-DE');
  const english = createI18n('en', 'en-US');

  test('keeps filters, search, sorting, data and address, and asks Graph for nothing', async ({ page }) => {
    const { graph } = await mock(page, withLenovo());
    await enter(page, german, '#/overview?manufacturer=Lenovo&manufacturer=LENOVO');
    await expect(rows(page)).toHaveCount(9);
    await page.getByRole('searchbox').fill('firma:unbekannt');
    await expect(page).toHaveURL(/q=firma/);
    await expect(rows(page)).toHaveCount(0);
    await page.getByRole('searchbox').fill('name:test-1');
    await expect(rows(page)).toHaveCount(9);
    await page.getByRole('columnheader', { name: german.t('field.device') }).getByRole('button').click();
    await page.getByRole('columnheader', { name: german.t('field.device') }).getByRole('button').click();
    const names = await rows(page).locator('.device-name').allTextContents();
    await page.evaluate(() => Object.assign(window, { marker: true }));
    const requests = graph().length;
    const url = page.url();

    await page.getByRole('button', { name: /^Sprache/ }).click();
    await page.getByRole('button', { name: 'English' }).click();
    await expect(page.getByRole('button', { name: 'Language: English' })).toBeFocused();
    await expectOneLanguage(page, 'en', 'after switching');
    await expect(page).toHaveTitle(english.t('app.pageTitle', { view: 'Overview' }));
    expect(await rows(page).locator('.device-name').allTextContents()).toEqual(names);
    await expect(page.getByRole('searchbox')).toHaveValue('name:test-1');
    await expect(page.locator('.chip')).toHaveCount(3);
    expect(page.url()).toBe(url);
    expect(graph()).toHaveLength(requests);
    expect(await page.evaluate(() => 'marker' in window)).toBe(true);
    // Names of search fields work in both languages.
    await page.getByRole('searchbox').fill('gerät:test-11 device:test-11');
    await expect(rows(page)).toHaveCount(1);
  });

  test('works while devices are loading', async ({ page }) => {
    const { graph } = await mock(page, { devices: () => ({ delay: 1500, body: { value: DEVICES } }) });
    await enter(page, german);
    await expect(page.getByText(german.t('app.devicesLoading'))).toBeVisible();
    await page.getByRole('button', { name: /^Sprache/ }).click();
    await page.getByRole('button', { name: 'English' }).click();
    await expect(page.getByText(english.t('app.devicesLoading'))).toBeVisible();
    await expect(tile(page, english.t('kpi.total'))).toHaveText('4');
    expect(graph().filter(({ url }) => url.pathname === '/v1.0/deviceManagement/managedDevices')).toHaveLength(1);
    await expectOneLanguage(page, 'en', 'after loading');
  });

  test('follows the browser in automatic mode, also with open details', async ({ page }) => {
    await page.goto('?demo=1');
    await rows(page).first().getByRole('button').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText(german.t('field.serialNumber'));
    const change = (languages: string[]) =>
      page.evaluate((value) => {
        Object.defineProperty(navigator, 'languages', { value, configurable: true });
        window.dispatchEvent(new Event('languagechange'));
      }, languages);
    await change(['fr-FR', 'en-GB']);
    await expect(dialog).toContainText(english.t('field.serialNumber'));
    await expectOneLanguage(page, 'en', 'languagechange');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: /^Language/ }).click();
    await page.getByRole('button', { name: 'Deutsch' }).click();
    await change(['en-US']);
    await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  });

  test('remembers the choice, and "automatic" forgets it', async ({ page }) => {
    const stored = () => page.evaluate(() => localStorage.getItem('wd.language'));
    await mock(page);
    await page.goto('');
    await page.getByRole('button', { name: /^Sprache/ }).click();
    await page.getByRole('button', { name: 'English' }).click();
    await expect(page.getByRole('button', { name: english.t('signIn.button') })).toBeVisible();
    expect(await stored()).toBe('en');
    // The choice also applies after the redirect to the sign-in page and back.
    await page.getByRole('button', { name: english.t('signIn.button') }).click();
    await expect(tile(page, english.t('kpi.total'))).toHaveText('4');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await page.getByRole('button', { name: /^Language/ }).click();
    await page.getByRole('button', { name: english.t('language.auto') }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'de');
    expect(await stored()).toBeNull();
  });

  test('works without access to the storage', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        get: () => {
          throw new DOMException('blocked', 'SecurityError');
        },
      });
    });
    const problems = watchProblems(page);
    await page.goto('?demo=1');
    await page.getByRole('button', { name: /^Sprache/ }).click();
    await page.getByRole('button', { name: 'English' }).click();
    await expect(page.locator('.demo')).toContainText('Demo mode:');
    expect(problems).toEqual([]);
  });

  test('sets the language and the title before the first text appears', async ({ page }) => {
    await page.addInitScript(() => {
      const seen: string[] = [];
      Object.assign(window, { seen });
      new MutationObserver(() => {
        const app = document.getElementById('app');
        if (app?.textContent) seen.push(document.documentElement.lang);
      }).observe(document, { subtree: true, childList: true, characterData: true });
    });
    await page.goto('?demo=1');
    await expect(rows(page).first()).toBeVisible();
    expect(await page.evaluate(() => [...new Set((window as unknown as { seen: string[] }).seen)])).toEqual(['de']);
  });
});
