// Loading of long app lists while Microsoft Graph throttles.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createI18n } from '../../src/i18n/i18n';
import { appPages, deviceAppsReply, error, mock, signIn, withLenovo, type Reply } from './mock';

const THROTTLED: Reply = { status: 429, body: { error: { code: 'TooManyRequests' } } };

test('completes a long list although Graph throttles for more than 15 seconds without Retry-After', async ({ page }) => {
  test.setTimeout(90_000);
  const { t, number } = createI18n('de', 'de-DE');
  const pages = appPages(120);
  let since = 0;
  const { apps } = await mock(page, {
    apps: (url, call) => {
      if (pages.numberOf(url) < 100) return pages.reply(url, call);
      since ||= Date.now();
      return Date.now() - since < 17_000 ? THROTTLED : pages.reply(url, call);
    },
  });
  await signIn(page, '#/apps');
  const versions = page.getByRole('group', { name: t('apps.kpi.label') }).locator('.value').nth(1);
  await expect(versions).toHaveText(number(6000), { timeout: 80_000 });
  // No page was read twice.
  const answered = apps().map(({ url }) => pages.numberOf(url));
  expect(answered.filter((index) => index < 100)).toHaveLength(99);
});

for (const [language, locale] of [['de', 'de-DE'], ['en', 'en-US']] as const) {
  const i18n = createI18n(language, locale);
  const { t, number } = i18n;
  const enter = (page: Page, path = '#/apps') => signIn(page, path, t('signIn.button'));
  const open = (page: Page, view: 'overview' | 'apps') => page.locator('.nav').getByRole('link', { name: t(`view.${view}`) }).click();
  const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
  const versions = (page: Page) => page.getByRole('group', { name: t('apps.kpi.label') }).locator('.value').nth(1);
  const banner = (page: Page, text: string) => page.locator('.banner').filter({ hasText: text });
  const check = async (page: Page) => {
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    expect(violations.map(({ id, nodes }) => `${id} ${nodes[0]?.html ?? ''}`)).toEqual([]);
  };
  const short = { ...THROTTLED, headers: { 'Retry-After': '1' } };

  test.describe(`throttling in ${language}`, () => {
    test.use({ locale });

    test('shows and exports preliminary results, counts down and completes the list', async ({ page }) => {
      const pages = appPages(12);
      const failed = new Set<number>();
      const { apps } = await mock(page, {
        apps: (url, call) => {
          const index = pages.numberOf(url);
          if (![4, 8].includes(index) || failed.has(index)) return pages.reply(url, call);
          failed.add(index);
          return { ...THROTTLED, headers: { 'Retry-After': index === 4 ? '5' : '1' } };
        },
      });
      await enter(page);
      const progress = banner(page, t('app.throttled'));
      await expect(progress).toContainText(t('apps.loaded', { count: 150 }));
      await expect(progress).toContainText(t('apps.partial'));
      await expect(progress.getByRole('timer')).toHaveText(t('app.nextAttempt', { count: 3 }));
      await expect(button(page, t('action.cancel'))).toBeVisible();
      await expect(versions(page)).toHaveText('150');
      await expect(page.locator('.tile .foot').first()).toContainText(t('bios.kpi.partial', { text: '' }).trim());
      await expect(page.locator('#apps .sub').first()).toContainText(t('apps.preliminary'));
      await button(page, t('exportMenu.button')).click();
      const pending = page.waitForEvent('download');
      await page.locator('.menu button').nth(1).click();
      const file = await readFile(await (await pending).path(), 'utf8');
      expect(file).toContain(t('export.basis.tenantPreliminary', { number: 150 }));
      await expect(versions(page)).toHaveText('600', { timeout: 20_000 });
      await expect(progress).toHaveCount(0);
      await expect(page.locator('#apps .sub').first()).not.toContainText(t('apps.preliminary'));
      await expect(page.getByText(t('apps.loadedAt', { date: '' }).split(':')[0] ?? '')).toBeVisible();
      expect(apps()).toHaveLength(14);
    });

    test('is accessible while Graph throttles', async ({ page }) => {
      const pages = appPages(3);
      await mock(page, { apps: (url, call) => (pages.numberOf(url) === 2 ? { ...THROTTLED, headers: { 'Retry-After': '60' } } : pages.reply(url, call)) });
      for (const colorScheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme });
        if (colorScheme === 'light') await enter(page);
        await expect(page.getByRole('timer')).toBeVisible();
        await check(page);
      }
      await button(page, t('action.cancel')).click();
      await expect(banner(page, t('apps.cancelled', { count: 50 }))).toBeVisible();
      await check(page);
    });

    test('continues with the missing page after the view was left while waiting', async ({ page }) => {
      const pages = appPages(6);
      let throttled = true;
      const { apps } = await mock(page, { apps: (url, call) => (throttled && pages.numberOf(url) === 3 ? short : pages.reply(url, call)) });
      await enter(page);
      await expect(banner(page, t('app.throttled'))).toContainText(t('apps.loaded', { count: 100 }));
      await open(page, 'overview');
      const before = apps().length;
      await page.waitForTimeout(1500);
      expect(apps()).toHaveLength(before);
      throttled = false;
      await open(page, 'apps');
      await expect(versions(page)).toHaveText('300');
      expect(apps().map(({ url }) => pages.numberOf(url)).filter((index) => index !== 3)).toEqual([1, 2, 4, 5, 6]);
    });

    test('offers to continue after a real failure and keeps the loaded pages', async ({ page }) => {
      const pages = appPages(5);
      let down = true;
      const { apps } = await mock(page, { apps: (url, call) => (down && pages.numberOf(url) === 4 ? error(403, 'Forbidden')(url, call) : pages.reply(url, call)) });
      await enter(page);
      await expect(page.getByRole('alert')).toContainText(t('problem.forbidden.core'));
      await expect(page.getByText(t('apps.kept', { count: 150 }))).toBeVisible();
      await expect(versions(page)).toHaveText('150');
      await check(page);
      down = false;
      await button(page, t('apps.continue')).click();
      await expect(versions(page)).toHaveText('250');
      await expect(page.getByRole('alert')).toHaveCount(0);
      expect(apps().map(({ url }) => pages.numberOf(url))).toEqual([1, 2, 3, 4, 4, 5]);
    });

    test('starts again once when the link to the next page has expired', async ({ page }) => {
      const pages = appPages(4);
      let expired = true;
      const { apps } = await mock(page, {
        apps: (url, call) => {
          if (!expired || pages.numberOf(url) !== 3) return pages.reply(url, call);
          expired = false;
          return error(400, 'BadRequest')(url, call);
        },
      });
      await enter(page);
      await expect(page.getByText(t('apps.loadedAt', { date: '' }).split(':')[0] ?? '')).toBeVisible();
      await expect(versions(page)).toHaveText('200');
      expect(apps().map(({ url }) => pages.numberOf(url))).toEqual([1, 2, 3, 1, 2, 3, 4]);
    });

    test('does not load the entire tenant on its own while a company is selected', async ({ page }) => {
      const { apps, deviceApps } = await mock(page);
      await enter(page, '#/apps?company=Contoso+GmbH');
      await expect(page.locator('.scope')).toContainText(t('apps.selection', { count: 2 }));
      await expect(button(page, t('apps.loadTenant'))).toBeVisible();
      await check(page);
      expect(apps()).toHaveLength(0);
      await button(page, t('apps.evaluate', { count: 2 })).click();
      await expect(versions(page)).toHaveText('4');
      expect(deviceApps()).toHaveLength(2);
      expect(apps()).toHaveLength(2);
      await button(page, t('apps.scope.showTenant')).click();
      await expect(versions(page)).toHaveText('5');
      expect(apps()).toHaveLength(4);
    });

    test('reads throttled devices again instead of marking them as failed', async ({ page }) => {
      const { deviceApps } = await mock(page, withLenovo({ deviceApps: (url, call) => (call === 1 && /device-(2|4|12)\//.test(url.pathname) ? short : deviceAppsReply(url, call)) }));
      await enter(page, '#/apps?company=Contoso+GmbH&company=Fabrikam+AG&company=Lager');
      await button(page, t('apps.evaluate', { count: 13 })).click();
      await expect(banner(page, t('app.throttled'))).toBeVisible();
      await expect(banner(page, t('apps.someEmpty', { count: 10 }))).toBeVisible({ timeout: 20_000 });
      await expect(page.locator('.progress')).toHaveCount(0);
      await expect(versions(page)).toHaveText('5');
      await expect(page.getByText(t('apps.someFailed', { count: 1 }).split(':')[0] ?? '')).toHaveCount(0);
      expect(deviceApps()).toHaveLength(16);
    });

    test('keeps the complete list until the new one is complete', async ({ page }) => {
      const pages = appPages(4);
      let slow = false;
      await mock(page, { apps: (url, call) => ({ ...pages.reply(url, call), delay: slow && pages.numberOf(url) === 3 ? 1500 : 0 }) });
      await enter(page);
      await expect(versions(page)).toHaveText(number(200));
      slow = true;
      await button(page, t('apps.reload')).click();
      await expect(banner(page, t('apps.loaded', { count: 100 }))).toContainText(t('apps.oldList', { date: '' }).slice(0, 25));
      await expect(versions(page)).toHaveText('200');
      await expect(page.locator('#apps .sub').first()).not.toContainText(t('apps.preliminary'));
      await expect(page.locator('.banner.progress')).toHaveCount(0);
      await expect(versions(page)).toHaveText('200');
    });
  });
}
