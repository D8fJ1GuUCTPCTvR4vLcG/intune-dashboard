import { expect, test } from '@playwright/test';
import { DEVICES, error, expectReady, list, mock, signIn, TENANT, tile, watchProblems, type Scenario } from './mock';

const CORE = ['User.Read', 'DeviceManagementManagedDevices.Read.All'];

test('signs in with PKCE, shows account and tenant, and signs out', async ({ page }) => {
  const problems = watchProblems(page);
  const { log, graph } = await mock(page);
  await signIn(page);
  await expectReady(page);

  const authorize = log.find(({ url }) => url.pathname.endsWith('/authorize'))?.url;
  expect(authorize?.pathname).toBe('/organizations/oauth2/v2.0/authorize');
  expect(authorize?.searchParams.get('prompt')).toBe('select_account');
  expect(authorize?.searchParams.get('code_challenge_method')).toBe('S256');
  expect(authorize?.searchParams.get('redirect_uri')).toBe('http://localhost:4173/windows-dashboard/');
  const requested = authorize?.searchParams.get('scope')?.split(' ') ?? [];
  expect(requested).toEqual(expect.arrayContaining(CORE));
  expect(requested).not.toContain('SecurityAlert.Read.All');
  expect(page.url()).toBe('http://localhost:4173/windows-dashboard/');

  await page.locator('.account summary').click();
  await expect(page.locator('.account')).toContainText('admin@test.example');
  await expect(page.locator('.account')).toContainText('Testmandant');
  await expect(page.locator('.account')).toContainText(TENANT);
  expect(await page.evaluate(() => Object.keys(localStorage).filter((key) => key !== 'wd.theme' && !key.startsWith('msal.')))).toEqual([]);
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('test-access-token');
  expect(graph().every(({ method }) => method === 'GET')).toBe(true);
  expect(problems).toEqual([]);

  await page.getByRole('button', { name: 'Abmelden' }).click();
  await expect(page.getByRole('button', { name: 'Mit Microsoft anmelden' })).toBeVisible();
  expect(await page.evaluate(() => JSON.stringify(sessionStorage))).not.toContain('test-access-token');
});

test('shows a configuration error without a client ID', async ({ page }) => {
  const problems = watchProblems(page);
  await page.goto('http://localhost:4174/windows-dashboard/');
  await expect(page.getByRole('alert')).toContainText('Konfigurationsfehler');
  await expect(page.getByRole('button', { name: 'Mit Microsoft anmelden' })).toHaveCount(0);
  expect(problems).toEqual([]);
});

for (const [name, description, title] of [
  ['cancelled sign-in', 'The user cancelled the request', 'Anmeldung abgebrochen'],
  ['Conditional Access', 'AADSTS53003: Access has been blocked', 'Durch bedingten Zugriff blockiert'],
  ['missing assignment', 'AADSTS50105: not assigned', 'Kein Zugriff auf die Anwendung'],
] as const) {
  test(`explains ${name} and does not loop`, async ({ page }) => {
    const { log } = await mock(page, { loginError: { error: 'access_denied', description } });
    await signIn(page);
    await expect(page.getByRole('alert')).toContainText(title);
    await page.waitForTimeout(500);
    expect(log.filter(({ url }) => url.pathname.endsWith('/authorize'))).toHaveLength(1);
    expect(page.url()).toBe('http://localhost:4173/windows-dashboard/');
  });
}

test('recovers from an interrupted redirect', async ({ page }) => {
  await mock(page);
  await page.goto('');
  await page.evaluate(() => sessionStorage.setItem('msal.interaction.status', '{"clientId":"x","type":"signin"}'));
  await page.goto('#code=stale&state=stale');
  await page.reload();
  await page.getByRole('button', { name: 'Mit Microsoft anmelden' }).click();
  await expectReady(page);
});

test('offers admin consent when it is missing, and continues after it was granted', async ({ page }) => {
  const scenario: Scenario = { loginError: { error: 'access_denied', description: 'AADSTS90094: admin consent required' }, consent: 'granted' };
  const { log } = await mock(page, scenario);
  await signIn(page);
  await expect(page.getByRole('alert')).toContainText('Zustimmung erforderlich');
  await page.getByRole('button', { name: 'Administratorzustimmung erteilen' }).click();
  await expect(page.getByRole('alert')).toContainText('Zustimmung erteilt');
  expect(log.find(({ url }) => url.pathname.endsWith('/adminconsent'))?.url.pathname).toBe('/organizations/v2.0/adminconsent');
  expect(page.url()).not.toContain('admin_consent');
  scenario.loginError = null;
  await page.getByRole('button', { name: 'Mit Microsoft anmelden' }).click();
  await expectReady(page);
});

test('explains a declined admin consent', async ({ page }) => {
  await mock(page, { loginError: { error: 'access_denied', description: 'AADSTS65001: no consent' }, consent: 'declined' });
  await signIn(page);
  await page.getByRole('button', { name: 'Administratorzustimmung erteilen' }).click();
  await expect(page.getByRole('alert')).toContainText('Zustimmung abgelehnt');
});

test('waits until consent for the signed-in tenant takes effect', async ({ page }) => {
  const scenario: Scenario = { scopes: CORE, consent: 'granted', refreshError: 'AADSTS65001: not yet' };
  const { log } = await mock(page, scenario);
  await signIn(page, '#/alerts');
  await expect(page.getByRole('alert')).toContainText('Berechtigung noch nicht angefordert');
  await page.getByRole('button', { name: 'Administratorzustimmung erteilen' }).click();
  await expect(page.getByText('wird gerade wirksam')).toBeVisible();
  expect(log.find(({ url }) => url.pathname.endsWith('/adminconsent'))?.url.pathname).toBe(`/${TENANT}/v2.0/adminconsent`);
  scenario.refreshError = null;
  scenario.scopes = [...CORE, 'SecurityAlert.Read.All'];
  await expect(page.getByRole('cell', { name: 'TEST-2' })).toBeVisible({ timeout: 15_000 });
  expect(page.url()).toContain('#/alerts');
});

test('requests an optional permission only on demand', async ({ page }) => {
  const scenario: Scenario = { scopes: CORE };
  const { graph, log } = await mock(page, scenario);
  await signIn(page);
  await expectReady(page);
  expect(graph().map(({ url }) => url.pathname)).not.toContain('/v1.0/security/alerts_v2');
  await page.getByRole('link', { name: 'Berechtigungen' }).click();
  scenario.scopes = [...CORE, 'User.Read.All'];
  await page.getByRole('row', { name: /User\.Read\.All/ }).getByRole('button', { name: 'Zugriff anfordern' }).click();
  await expect(page.getByRole('row', { name: /User\.Read\.All/ })).toContainText('Erteilt');
  expect(log.filter(({ url }) => url.pathname.endsWith('/authorize')).at(-1)?.url.searchParams.get('scope')).toContain('User.Read.All');
});

test('401: asks for a new sign-in after one token refresh', async ({ page }) => {
  const { graph } = await mock(page, { devices: error(401, 'InvalidAuthenticationToken') });
  await signIn(page);
  await expect(page.getByRole('alert')).toContainText('Sitzung abgelaufen');
  await expect(page.getByRole('button', { name: 'Erneut anmelden' })).toBeVisible();
  expect(graph().filter(({ url }) => url.pathname === '/v1.0/deviceManagement/managedDevices')).toHaveLength(2);
});

test('403: explains the missing role', async ({ page }) => {
  await mock(page, { devices: error(403, 'Forbidden') });
  await signIn(page);
  await expect(page.getByRole('alert')).toContainText('Intune-Rolle');
  await page.getByRole('link', { name: 'Sicherheit' }).click();
  await expect(page.getByRole('cell', { name: 'Testalarm' }).or(page.getByRole('rowheader', { name: 'Testalarm' }))).toBeVisible();
});

test('429: waits for Retry-After and then succeeds', async ({ page }) => {
  await mock(page, { devices: (_, call) => (call === 1 ? { status: 429, headers: { 'Retry-After': '2' } } : { body: { value: DEVICES } }) });
  await signIn(page);
  await expect(page.getByRole('timer')).toHaveText(/^Nächste Anfrage in [12] Sekunden?\.$/);
  await expectReady(page);
});

test('empty tenant', async ({ page }) => {
  await mock(page, { devices: list([]), beta: list([]) });
  await signIn(page);
  await expect(page.getByText('keine Windows-Geräte in Intune registriert')).toBeVisible();
});

test('partial failure keeps the other widgets working', async ({ page }) => {
  await mock(page, {
    alerts: error(403, 'Forbidden'),
    users: error(403, 'Authorization_RequestDenied'),
    beta: error(400, 'BadRequest'),
  });
  await signIn(page);
  await expectReady(page);
  await expect(tile(page, 'Aktuell mit Sicherheitsupdate')).toHaveText('50 %');
  await expect(page.getByText('Firmenangaben eingeschränkt')).toBeVisible();
  await expect(page.locator('footer')).toContainText('Edition nicht verfügbar');
  await page.getByRole('button', { name: 'Firma', exact: false }).first().click();
  await expect(page.getByRole('checkbox', { name: /Lager/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('link', { name: 'Sicherheit' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Security Reader' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Bedrohungsstatus (Intune)' })).toBeVisible();
});
