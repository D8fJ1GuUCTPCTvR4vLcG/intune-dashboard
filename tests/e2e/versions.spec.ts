// Version status of Macs, iPhones and iPads in both languages. All versions, dates and devices are invented.
import { expect, test, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { readFile } from 'node:fs/promises';
import { createI18n } from '../../src/i18n/i18n';
import { APPLE_DEVICES, appleReleases, DEVICES, list, mock, OTHERS, signIn, tile, watchProblems, type Scenario } from './mock';

const APPLE: Scenario = { others: list([...DEVICES, ...APPLE_DEVICES]) };

for (const [language, locale] of [['de', 'de-DE'], ['en', 'en-US']] as const) {
  const i18n = createI18n(language, locale);
  const { t } = i18n;
  const enter = (page: Page, path: string) => signIn(page, path, t('signIn.button'));
  const names = (page: Page) => page.locator('.device-name');
  const banner = (page: Page, text: string) => page.locator('.banner').filter({ hasText: text });
  const openView = (page: Page, view: 'overview' | 'macos' | 'ios' | 'android') => page.locator('.nav').getByRole('link', { name: t(`view.${view}`) }).click();
  const versionTile = (page: Page, label: string) => page.locator('.tile').filter({ has: page.locator('.label').getByText(label, { exact: true }) });
  const pressTile = (page: Page, label: string) => versionTile(page, label).click();
  const statusBar = (page: Page) => page.getByRole('group', { name: t('apple.status.label') });
  const days = (count: number) => t('apple.days', { count });
  /** Status, latest version and time behind of each device. */
  const ratings = async (page: Page): Promise<Record<string, string[]>> => {
    const rows = await page.locator('table.devices tbody tr').all();
    return Object.fromEntries(await Promise.all(rows.map(async (row) => {
      const cells = await row.locator('th, td').allInnerTexts();
      return [cells[0]?.trim() ?? '', cells.slice(9).map((text) => text.trim().replace(/\s*\n\s*/g, ' | '))] as const;
    })));
  };
  const daysAgo = (count: number) => {
    const date = new Date();
    date.setDate(date.getDate() - count);
    return i18n.date(date.toLocaleDateString('sv'));
  };

  test.describe(`version status in ${language}`, () => {
    test.use({ locale });

    test('rates every Mac, iPhone and iPad', async ({ page }) => {
      const problems = watchProblems(page);
      await mock(page, APPLE);
      await enter(page, '#/macos');
      const unknownModel = t('versionStatus.unknownModel');
      await expect(statusBar(page)).toBeVisible();
      await expect(page.getByText(t('hardware.done'))).toHaveCount(1);
      expect(await ratings(page)).toEqual({
        'MAC-CURRENT': [t('versionStatus.current'), '27.1', '–'],
        'MAC-MODEL': [`${t('versionStatus.current')} | ${t('versionStatus.forModel')}`, '26.2', '–'],
        'MAC-OLDER': [t('versionStatus.latestOfMajor'), '27.1', days(16)],
        'MAC-OUTDATED': [t('versionStatus.outdated'), '27.1', days(107)],
        'MAC-RECENT': [t('versionStatus.outdated'), '27.1', days(16)],
        'MAC-ENDED': [t('versionStatus.unsupported'), '26.2', days(90)],
        'MAC-UNKNOWN': [`${t('versionStatus.outdated')} | ${unknownModel}`, '27.1', days(29)],
        'MAC-BETA': [t('versionStatus.notAssessable'), '27.1', t('value.unknown')],
        'MAC-NONE': [t('versionStatus.notAssessable'), '27.1', t('value.unknown')],
      });
      await expect(versionTile(page, t('versionStatus.current')).locator('.value')).toHaveText(i18n.share(2, 7));
      await expect(versionTile(page, t('versionStatus.current'))).toContainText(t('apple.kpi.current.foot', { number: 2, count: 7 }));
      await expect(versionTile(page, t('versionStatus.outdated')).locator('.value')).toHaveText('3');
      await expect(versionTile(page, t('versionStatus.unsupported')).locator('.value')).toHaveText('1');
      await expect(versionTile(page, t('apple.kpi.behind', { days: 30 })).locator('.value')).toHaveText('2');
      await expect(page.getByText(t('apple.checkInNote'))).toBeVisible();
      await expect(page.getByText(t('apple.securityNote'))).toBeVisible();
      await expect(page.locator('footer')).toContainText(t('apple.date', { date: i18n.dateTime(appleReleases().generatedAt) }));

      await openView(page, 'ios');
      await expect(names(page).first()).toHaveText(/^IOS/);
      await expect(page.getByText(t('hardware.done'))).toHaveCount(1);
      expect(await ratings(page)).toEqual({
        'IOS-CURRENT': [t('versionStatus.current'), '27.1', '–'],
        'IOS-MODEL': [`${t('versionStatus.current')} | ${t('versionStatus.forModel')}`, '18.7.2', '–'],
        'IOS-OLDER': [t('versionStatus.latestOfMajor'), '27.1', days(90)],
        'IOS-PAD': [t('versionStatus.outdated'), '26.2', days(10)],
        'IOS-ENDED': [t('versionStatus.unsupported'), '16.7.1', '–'],
        'IOS-NONE': [t('versionStatus.notAssessable'), '27.1', t('value.unknown')],
      });
      expect(problems).toEqual([]);
    });

    test('filters with tiles, status bar, chart and menus, sorts, and keeps everything in the address', async ({ page }) => {
      await mock(page, APPLE);
      await enter(page, '#/macos');
      await expect(names(page)).toHaveCount(9);
      await pressTile(page, t('versionStatus.unsupported'));
      await expect(names(page)).toHaveText(['MAC-ENDED']);
      await pressTile(page, t('versionStatus.unsupported'));
      await pressTile(page, t('apple.kpi.behind', { days: 30 }));
      await expect(names(page)).toHaveText(['MAC-OUTDATED', 'MAC-ENDED']);
      await expect(page.locator('.chips')).toContainText(t('behind.over90'));
      await page.getByRole('button', { name: t('filter.reset'), exact: true }).click();

      await statusBar(page).getByRole('button', { name: new RegExp(`^${t('versionStatus.latestOfMajor')}`) }).click();
      await expect(names(page)).toHaveText(['MAC-OLDER']);
      await statusBar(page).getByRole('button', { name: new RegExp(`^${t('versionStatus.current')}`) }).click();
      await expect(names(page)).toHaveText(['MAC-CURRENT', 'MAC-MODEL', 'MAC-OLDER']);
      // The bar of one version tells how its devices are rated.
      const bar = page.locator('.vbar').filter({ hasText: '26.2' });
      await expect(bar).toHaveAccessibleName(new RegExp(`${t('versionStatus.latestOfMajor')}: 1, ${t('versionStatus.current')}: 1$`));
      await expect(bar.locator('.fill')).toHaveCount(2);
      await bar.click();
      await expect(names(page)).toHaveText(['MAC-MODEL', 'MAC-OLDER']);
      await page.getByRole('button', { name: t('filter.reset'), exact: true }).click();

      await page.getByRole('button', { name: t('filter.more') }).click();
      await page.locator('.filterbar').getByRole('button', { name: t('field.behind') }).click();
      await page.getByRole('checkbox', { name: new RegExp(`^${t('behind.upTo30')}`) }).check();
      await page.keyboard.press('Escape');
      await expect(names(page)).toHaveText(['MAC-OLDER', 'MAC-RECENT', 'MAC-UNKNOWN']);
      await page.locator('thead').getByRole('button', { name: new RegExp(`^${t('field.behind')}`) }).click();
      await expect(names(page)).toHaveText(['MAC-UNKNOWN', 'MAC-OLDER', 'MAC-RECENT']);
      const address = page.url();
      expect(address).toContain('behind=upTo30');
      expect(address).toContain('sort=behind');
      await page.reload();
      await expect(names(page)).toHaveText(['MAC-UNKNOWN', 'MAC-OLDER', 'MAC-RECENT']);
      expect(page.url()).toBe(address);
      // The filters belong to the view.
      await openView(page, 'ios');
      await expect(names(page)).toHaveCount(6);
      await page.goto('#/android?versionStatus=outdated&behind=over90&sort=behind');
      await expect(page.locator('.chips')).toHaveCount(0);
    });

    test('explains the status in the details', async ({ page }) => {
      await mock(page, APPLE);
      await enter(page, '#/macos');
      const facts = async (name: string) => {
        await page.getByRole('button', { name, exact: true }).click();
        const dialog = page.getByRole('dialog', { name });
        await expect(dialog.getByRole('heading', { name: t('field.versionStatus') })).toBeVisible();
        const list = dialog.locator('dl').first();
        const [terms, values] = [await list.locator('dt').allInnerTexts(), await list.locator('dd').allInnerTexts()];
        return { dialog, facts: Object.fromEntries(terms.map((term, index) => [term.trim(), values[index]?.trim()])) };
      };
      const release = (version: string, count: number) => t('apple.release', { version, date: daysAgo(count) });
      const outdated = await facts('MAC-OUTDATED');
      expect(outdated.facts).toMatchObject({
        [t('field.versionStatus')]: t('versionStatus.outdated'),
        [t('apple.installed')]: `${release('26', 471)} · ${t('apple.age', { count: 471 })}`,
        [t('apple.latestOfMajor')]: release('26.2', 29),
        [t('apple.latestForModel')]: release('27.1', 16),
        [t('apple.latestOverall')]: release('27.1', 16),
        [t('apple.lastSecurity')]: daysAgo(29),
        [t('field.behind')]: `${days(107)} · ${t('apple.since', { date: daysAgo(107) })}`,
      });
      await expect(outdated.dialog.getByRole('link', { name: t('apple.sourceLink') })).toHaveAttribute('href', 'https://support.apple.com/100100');
      // The device has not checked in for 20 days.
      await expect(outdated.dialog).toContainText(t('apple.staleNote', { date: daysAgo(20) }));
      await page.keyboard.press('Escape');

      const ended = await facts('MAC-ENDED');
      expect(ended.facts[t('apple.lastSecurity')]).toBe(daysAgo(304));
      await expect(ended.dialog).toContainText(language === 'de' ? 'Schätzung' : 'Estimate');
      await page.keyboard.press('Escape');
      expect((await facts('MAC-UNKNOWN')).facts[t('apple.latestForModel')]).toBe(t('versionStatus.unknownModel'));
      await page.keyboard.press('Escape');
      expect(Object.keys((await facts('MAC-NONE')).facts)).toEqual([t('field.versionStatus'), t('apple.source')]);
    });

    test('lists the major versions in the catalog', async ({ page }) => {
      const { apple } = await mock(page, APPLE);
      await enter(page, '#/overview');
      await expect(tile(page, t('kpi.total'))).toHaveText('4');
      expect(apple()).toBe(0);
      await page.getByRole('button', { name: t('catalog.title') }).click();
      const dialog = page.getByRole('dialog');
      await expect(dialog.getByRole('table')).toHaveCount(4);
      await expect(dialog.getByRole('heading')).toHaveText([t('catalog.title'), 'Windows', 'macOS', 'iOS (iPhone)', 'iPadOS (iPad)']);
      await expect(dialog.getByRole('table').nth(1).locator('tbody tr')).toHaveText([
        `macOS 27 Golden Gate27.1${daysAgo(16)}${daysAgo(16)}${t('catalog.receives.yes')}`,
        `macOS 26 Tahoe26.2${daysAgo(29)}${daysAgo(29)}${t('catalog.receives.yes')}`,
        `macOS 15 Sequoia15.2${daysAgo(304)}${daysAgo(304)}${t('catalog.receives.no')}`,
      ]);
      await expect(dialog).toContainText(t('catalog.estimate', { days: 180 }));
      await page.keyboard.press('Escape');
      await openView(page, 'ios');
      await expect(names(page)).toHaveCount(6);
      await page.getByRole('button', { name: t('catalog.title') }).click();
      await expect(page.getByRole('dialog').getByRole('heading').nth(1)).toHaveText('macOS');
      expect(apple()).toBe(1);
    });

    test('shows versions without a rating while the release data is missing', async ({ page }) => {
      const scenario: Scenario = { ...APPLE, appleCatalog: null };
      await mock(page, scenario);
      await enter(page, '#/macos');
      await expect(banner(page, t('apple.missing'))).toBeVisible();
      await expect(names(page)).toHaveCount(9);
      expect((await ratings(page))['MAC-OUTDATED']).toEqual([t('apple.noData'), '–', '–']);
      await expect(versionTile(page, t('versionStatus.outdated')).locator('.value')).toHaveText('–');
      await expect(statusBar(page)).toHaveCount(0);
      await expect(page.locator('.vbar')).not.toHaveCount(0);
      await names(page).first().click();
      await expect(page.getByRole('dialog')).toContainText(t('apple.missing'));
      await page.keyboard.press('Escape');
      scenario.appleCatalog = appleReleases();
      await banner(page, t('apple.missing')).getByRole('button', { name: t('action.retry') }).click();
      await expect(statusBar(page)).toBeVisible();
      await expect(banner(page, t('apple.missing'))).toHaveCount(0);
      await openView(page, 'overview');
      await expect(tile(page, t('kpi.total'))).toHaveText('4');
    });

    test('warns when the release data is outdated, without declaring the end of a version', async ({ page }) => {
      await mock(page, { ...APPLE, appleCatalog: appleReleases(8) });
      await enter(page, '#/macos');
      const date = i18n.dateTime(appleReleases(8).generatedAt);
      await expect(banner(page, t('apple.outdated', { date }))).toBeVisible();
      await expect(page.locator('footer')).toContainText(t('apple.dateOutdated', { date }));
      await expect(versionTile(page, t('versionStatus.unsupported')).locator('.value')).toHaveText('1');
    });

    test('exports the status and marks estimates', async ({ page }) => {
      await mock(page, APPLE);
      await enter(page, '#/macos?versionStatus=unsupported');
      await expect(names(page)).toHaveText(['MAC-ENDED']);
      const save = async (index: number) => {
        await page.getByRole('button', { name: t('exportMenu.button'), exact: true }).click();
        const pending = page.waitForEvent('download');
        await page.locator('.menu button').nth(index).click();
        return readFile(await (await pending).path());
      };
      const separator = language === 'de' ? ';' : ',';
      const [header = '', line = ''] = (await save(1)).toString('utf8').replace('\uFEFF', '').split('\r\n');
      expect(header.split(separator).slice(10, 13)).toEqual([t('field.versionStatus'), t('field.latestVersion'), t('export.daysBehind')]);
      expect(line.split(separator).slice(10, 13)).toEqual([t('versionStatus.unsupported'), '26.2', '90']);
      const sheets = unzipSync(await save(0));
      const about = strFromU8(sheets['xl/worksheets/sheet2.xml'] ?? new Uint8Array());
      expect(about).toContain(t('about.appleData'));
      expect(about).toContain(t('about.estimate'));
      expect(about).toContain(t('about.filterOf', { field: t('field.versionStatus') }));
    });

    test('never rates Android', async ({ page }) => {
      const { apple } = await mock(page, { others: list([...DEVICES, ...OTHERS]) });
      await enter(page, '#/android');
      await expect(names(page)).toHaveCount(2);
      await expect(page.locator('table.devices thead th')).toHaveCount(8);
      await expect(statusBar(page)).toHaveCount(0);
      await expect(versionTile(page, t('versionStatus.outdated'))).toHaveCount(0);
      expect(apple()).toBe(0);
    });
  });
}
