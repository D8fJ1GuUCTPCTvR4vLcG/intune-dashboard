import type { Page, Route } from '@playwright/test';
import { expect } from '@playwright/test';

/** Synthetic identities. They match no real tenant, user or device. */
export const TENANT = '22222222-2222-4222-8222-222222222222';
const USER = '33333333-3333-4333-8333-333333333333';
const CORE = ['User.Read', 'DeviceManagementManagedDevices.Read.All'];
export const ALL_SCOPES = [...CORE, 'User.Read.All', 'SecurityAlert.Read.All'];

const userId = (index: number) => `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`;

const release = (revision: number, month: string, day: string) => ({ revision, kb: `KB9000${revision}`, date: `${month}-${day}`, month, type: 'B' });
const catalog = {
  generatedAt: new Date().toISOString(),
  sources: [],
  versions: [
    {
      product: 'Windows 11',
      version: '25H2',
      build: 26200,
      support: { consumer: '2099-01-01', enterprise: '2099-01-01', ltsc: null, iotLtsc: null },
      releases: [release(600, '2026-06', '09'), release(500, '2026-05', '12'), release(400, '2026-04', '14')],
    },
    {
      product: 'Windows 11',
      version: '24H2',
      build: 26100,
      support: { consumer: 'ended', enterprise: 'ended', ltsc: null, iotLtsc: null },
      releases: [release(600, '2026-06', '09')],
    },
  ],
};

const device = (index: number, values: object) => ({
  id: `device-${index}`,
  azureADDeviceId: `entra-${index}`,
  deviceName: `TEST-${index}`,
  userId: userId(index),
  userDisplayName: `Testperson ${index}`,
  userPrincipalName: `person${index}@test.example`,
  manufacturer: 'Fabrikam',
  model: 'Testmodell',
  operatingSystem: 'Windows',
  osVersion: '10.0.26200.600',
  complianceState: 'compliant',
  partnerReportedThreatState: 'secured',
  deviceCategoryDisplayName: 'Lager',
  lastSyncDateTime: '2026-06-15T08:00:00Z',
  ...values,
});
export const DEVICES = [
  device(1, {}),
  device(2, { osVersion: '10.0.26200.500', manufacturer: 'Northwind', partnerReportedThreatState: 'highSeverity' }),
  device(3, { osVersion: '10.0.26200.400', deviceName: '=cmd|<img src=x onerror=alert(1)>' }),
  device(4, { osVersion: '10.0.26100.600' }),
];

export interface Reply {
  status?: number;
  body?: unknown;
  headers?: Record<string, string>;
}
export type Responder = (url: URL, call: number) => Reply;

export interface Scenario {
  scopes?: string[];
  devices?: Responder;
  users?: Responder;
  alerts?: Responder;
  beta?: Responder;
  /** Error that the sign-in page returns. */
  loginError?: { error: string; description: string } | null;
  /** Error of the token endpoint for refresh requests. */
  refreshError?: string | null;
  consent?: 'granted' | 'declined';
}

export const error = (status: number, code: string, headers: Record<string, string> = {}): Responder => () => ({
  status,
  body: { error: { code, message: 'test' } },
  headers,
});
export const list = (value: unknown[]): Responder => () => ({ body: { value } });

const base64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

/** Simulates Entra ID and Graph at the network level. The app and MSAL run unmodified. */
export async function mock(page: Page, scenario: Scenario = {}) {
  const log: { method: string; url: URL }[] = [];
  let nonce = '';
  let clientId = '';
  const redirect = (route: Route, target: string) =>
    route.fulfill({ contentType: 'text/html', body: `<!doctype html><title>Mock</title><script>location.replace(${JSON.stringify(target)})</script>` });

  await page.route('**/data/windows-releases.json', (route) => route.fulfill({ json: catalog }));

  await page.route('https://login.microsoftonline.com/**', async (route) => {
    const url = new URL(route.request().url());
    log.push({ method: route.request().method(), url });
    const query = url.searchParams;
    const cors = { 'access-control-allow-origin': '*' };
    if (url.pathname.endsWith('/oauth2/v2.0/authorize')) {
      nonce = query.get('nonce') ?? '';
      clientId = query.get('client_id') ?? '';
      const state = query.get('state') ?? '';
      const answer = scenario.loginError
        ? { error: scenario.loginError.error, error_description: scenario.loginError.description, state }
        : { code: 'test-code', state, client_info: base64({ uid: USER, utid: TENANT }) };
      return redirect(route, `${query.get('redirect_uri') ?? ''}#${new URLSearchParams(answer).toString()}`);
    }
    if (url.pathname.endsWith('/oauth2/v2.0/token')) {
      const refresh = (route.request().postData() ?? '').includes('grant_type=refresh_token');
      if (refresh && scenario.refreshError) {
        return route.fulfill({ status: 400, headers: cors, json: { error: 'invalid_grant', error_description: scenario.refreshError } });
      }
      const now = Math.floor(Date.now() / 1000);
      const claims = {
        iss: `https://login.microsoftonline.com/${TENANT}/v2.0`, aud: clientId, iat: now, nbf: now, exp: now + 3600,
        name: 'Test Administrator', preferred_username: 'admin@test.example', oid: USER, sub: USER, tid: TENANT, nonce, ver: '2.0',
      };
      return route.fulfill({
        headers: cors,
        json: {
          token_type: 'Bearer', scope: (scenario.scopes ?? ALL_SCOPES).join(' '), expires_in: 3600, ext_expires_in: 3600,
          access_token: 'test-access-token', refresh_token: 'test-refresh-token',
          id_token: `${base64({ alg: 'none', typ: 'JWT' })}.${base64(claims)}.`, client_info: base64({ uid: USER, utid: TENANT }),
        },
      });
    }
    if (url.pathname.endsWith('/v2.0/adminconsent')) {
      const answer = new URLSearchParams({ admin_consent: 'True', state: query.get('state') ?? '', tenant: TENANT });
      if (scenario.consent === 'declined') {
        answer.set('error', 'access_denied');
        answer.set('error_description', 'AADSTS65004: declined');
      }
      return redirect(route, `${query.get('redirect_uri') ?? ''}?${answer.toString()}`);
    }
    if (url.pathname.endsWith('/oauth2/v2.0/logout')) return redirect(route, query.get('post_logout_redirect_uri') ?? '');
    return route.fulfill({ status: 404, headers: cors, json: {} });
  });

  const calls = new Map<string, number>();
  const reply = (route: Route, url: URL, key: string, responder: Responder) => {
    const call = (calls.get(key) ?? 0) + 1;
    calls.set(key, call);
    const { status = 200, body = {}, headers = {} } = responder(url, call);
    return route.fulfill({
      status,
      headers: { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'Retry-After', ...headers },
      json: body,
    });
  };
  await page.route('https://graph.microsoft.com/**', (route) => {
    const url = new URL(route.request().url());
    log.push({ method: route.request().method(), url });
    if (url.pathname === '/beta/deviceManagement/managedDevices') return reply(route, url, 'beta', scenario.beta ?? list(DEVICES.map(({ id }) => ({ id, skuNumber: 4 }))));
    if (url.pathname === '/v1.0/deviceManagement/managedDevices') return reply(route, url, 'devices', scenario.devices ?? list(DEVICES));
    if (url.pathname === '/v1.0/users') return reply(route, url, 'users', scenario.users ?? list([1, 2, 3].map((index) => ({ id: userId(index), companyName: index === 2 ? 'Fabrikam AG' : 'Contoso GmbH' }))));
    if (url.pathname === '/v1.0/organization') return reply(route, url, 'organization', list([{ id: TENANT, displayName: 'Testmandant' }]));
    if (url.pathname === '/v1.0/security/alerts_v2') {
      const evidence = [{ '@odata.type': '#microsoft.graph.security.deviceEvidence', azureAdDeviceId: 'entra-2', hostName: 'test-2' }];
      const alert = { severity: 'high', status: 'new', productName: 'Testprodukt', createdDateTime: '2026-06-10T10:00:00Z' };
      return reply(route, url, 'alerts', scenario.alerts ?? list([{ id: 'a1', title: 'Testalarm', evidence, ...alert }, { id: 'a2', title: 'Erledigt', evidence: [], ...alert, status: 'resolved' }]));
    }
    return reply(route, url, 'other', error(404, 'NotFound'));
  });
  return { log, graph: () => log.filter(({ url }) => url.hostname === 'graph.microsoft.com') };
}

export async function signIn(page: Page, path = '') {
  await page.goto(path);
  await page.getByRole('button', { name: 'Mit Microsoft anmelden' }).click();
}

export const tile = (page: Page, label: string) => page.locator('.tile').filter({ hasText: label }).locator('.value');

export async function expectReady(page: Page) {
  await expect(tile(page, 'Geräte gesamt')).toHaveText('4');
}

/** Collects everything a clean page must not produce. */
export function watchProblems(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') problems.push(message.text());
  });
  page.on('pageerror', (cause) => problems.push(cause.message));
  page.on('requestfailed', (request) => problems.push(`${request.url()} ${request.failure()?.errorText ?? ''}`));
  page.on('response', (response) => {
    if (response.status() >= 400) problems.push(`${response.status()} ${response.url()}`);
  });
  return problems;
}
