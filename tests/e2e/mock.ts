import type { Page, Route } from '@playwright/test';
import { expect } from '@playwright/test';
import { appleCatalog } from '../unit/appleCatalog';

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

const day = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000).toISOString().slice(0, 10);
/** Invented machine types and versions. */
export const biosCatalog = (generatedAt = new Date().toISOString()) => ({
  generatedAt,
  sources: [],
  releases: [
    { id: 'N9AET58', family: 'N9AE', code: '58', number: '1.58', date: day(5), severity: 1 },
    { id: 'M9DKT38A', family: 'M9DK', code: '38', number: null, date: day(60), severity: 2 },
  ],
  types: { '21ZA': { model: 'ThinkPad Test', bios: [0] }, '11ZD': { model: 'ThinkCentre Test', bios: [1] } },
});

const lenovo = (index: number, model: string) => device(index, { manufacturer: index % 2 ? 'LENOVO' : 'Lenovo', model });
export const LENOVO_DEVICES = [
  lenovo(11, '21ZA000TEST'),
  lenovo(12, '21ZA000TEST'),
  lenovo(13, '11ZD000TEST'),
  lenovo(14, '11ZD000TEST'),
  lenovo(15, '20ZX000TEST'),
  lenovo(16, '21ZA000TEST'),
  lenovo(17, '21ZA000TEST'),
  lenovo(18, '11ZD000TEST'),
];
export const BIOS_VERSIONS: Record<string, string | null> = {
  'device-11': 'N9AET50W (1.50 )',
  'device-12': 'N9AET58W (1.58 )',
  'device-13': 'M9DKT38A',
  'device-14': 'M9DKT30A',
  'device-15': 'N9XET10W (1.10 )',
  'device-16': null,
  'device-17': 'Testbios',
  'device-18': 'M9DKT38A',
};
const SERVER = device(19, { manufacturer: 'Lenovo', model: 'ThinkSystem SR650' });
export const manyLenovo = (count: number) => Array.from({ length: count }, (_, index) => lenovo(100 + index, '21ZA000TEST'));

const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
const other = (id: string, operatingSystem: string, index: number, values: object = {}) =>
  device(index, {
    id, deviceName: id.toUpperCase(), operatingSystem, osVersion: '1.0', managementAgent: 'mdm', managedDeviceOwnerType: 'company', manufacturer: 'Testwerk', model: 'Testgerät', serialNumber: `SN-${id}`,
    lastSyncDateTime: ago(1), partnerReportedThreatState: undefined, ...values,
  });
/** Devices of the other platforms, and one that belongs to no view. */
export const OTHERS = [
  other('mac-1', 'macOS', 1, { osVersion: '15.10 (24X1)' }),
  other('mac-2', 'MacOS', 2, { osVersion: '15.9 (24W1)', managementAgent: 'configurationManagerClientMdm', complianceState: 'noncompliant', lastSyncDateTime: ago(20) }),
  other('ios-1', 'iOS', 3, { osVersion: '18.2', model: 'iPhone99,1' }),
  other('ios-2', 'iPadOS', 4, { osVersion: '18.10', model: 'iPad99,2', managedDeviceOwnerType: 'personal', serialNumber: null, complianceState: 'noncompliant', lastSyncDateTime: '0001-01-01T00:00:00Z', userId: null }),
  other('ios-3', 'iOS', 5, { osVersion: '9.3', complianceState: 'noncompliant', lastSyncDateTime: ago(40), userId: null, deviceCategoryDisplayName: 'Kiosk' }),
  other('and-1', 'Android', 6, { osVersion: '16.0', managementAgent: 'googleCloudDevicePolicyController', managedDeviceOwnerType: 'unknown', complianceState: 'somethingNew', deviceName: '=cmd|<img src=x onerror=alert(1)>' }),
  other('and-2', 'AndroidEnterprise', 7, { osVersion: null, managedDeviceOwnerType: 'personal', serialNumber: '', managementAgent: null }),
  other('lnx-1', 'Linux', 8),
];
export const appleDevice = (id: string, index: number, model: string, osVersion: string | null, values: object = {}) => other(id, id.startsWith('mac') ? 'macOS' : id === 'ios-pad' ? 'iPadOS' : 'iOS', index, { model, osVersion, ...values });
/** Macs, iPhones and iPads with every version status, see tests/unit/appleCatalog.ts. */
export const APPLE_DEVICES = [
  appleDevice('mac-current', 21, 'Mac mini (2024)', '27.1 (26B1)'),
  appleDevice('mac-model', 22, 'Mac mini (2018)', '26.2 (25C1)'),
  appleDevice('mac-older', 23, 'Mac mini (2024)', '26.2 (25C1)'),
  appleDevice('mac-outdated', 24, 'Mac mini (2024)', '26', { lastSyncDateTime: ago(20) }),
  appleDevice('mac-recent', 25, 'Mac mini (2024)', '27'),
  appleDevice('mac-ended', 26, 'Mac mini (2018)', '15.2'),
  appleDevice('mac-unknown', 27, 'MacBook Pro', '26.1'),
  appleDevice('mac-beta', 28, 'Mac mini (2024)', '28.0'),
  appleDevice('mac-none', 29, 'Mac mini (2024)', null),
  appleDevice('ios-current', 31, 'iPhone 13', '27.1'),
  appleDevice('ios-model', 32, 'iPhone XR', '18.7.2'),
  appleDevice('ios-older', 33, 'iPhone 13', '18.7.2'),
  appleDevice('ios-pad', 34, 'iPad (8th generation)', '26.1'),
  appleDevice('ios-ended', 35, 'iPhone X', '16.7.1'),
  appleDevice('ios-none', 36, 'iPhone 13', null),
];
/** The invented catalog, moved so that it is as old as stated today. */
export function appleReleases(age = 0) {
  const catalog = appleCatalog();
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const move = <T extends string | null>(date: T) => (date === null ? null : new Date(Date.parse(date) + today - Date.parse('2026-12-30')).toISOString().slice(0, 10)) as T;
  const releases = (list: typeof catalog.releases.mac) => list.map((release) => ({ ...release, date: move(release.date), cve: move(release.cve) }));
  const { mac, iphone, ipad } = catalog.releases;
  return { ...catalog, generatedAt: new Date(today - age * 86_400_000).toISOString(), releases: { mac: releases(mac), iphone: releases(iphone), ipad: releases(ipad) } };
}
const pageOf = (url: URL) => Number(url.searchParams.get('$skiptoken') ?? 1);
/** Splits devices into pages. */
export const devicePages = (value: object[], size: number): Responder => (url) => {
  const index = pageOf(url);
  const more = index * size < value.length;
  return { body: { value: value.slice((index - 1) * size, index * size), ...(more ? { '@odata.nextLink': `${url.origin}${url.pathname}?others&$skiptoken=${index + 1}` } : {}) } };
};
/** Answers like Intune: it accepts "ne", but treats it like "eq", so the list then contains Windows devices only. */
const everyDevice: Responder = (url, call) => devicePages(/operatingSystem (ne|eq) 'Windows'/.test(url.searchParams.get('$filter') ?? '') ? DEVICES : [...DEVICES, ...OTHERS], 6)(url, call);
/** Invented devices for tests with many of them, a third for each platform. */
export const manyOthers = (count: number) =>
  Array.from({ length: count }, (_, index) => other(`long-${index}`, ['macOS', 'iOS', 'Android'][index % 3] ?? '', 1000 + index, { osVersion: `${10 + (index % 17)}.${index % 5}` }));

const entry = (id: string, displayName: string, version: string, publisher: string, deviceCount: number, platform = 'windows') => ({ id, displayName, version, publisher, deviceCount, platform, sizeInByte: 0 });
/** Invented apps. Intune counts one device more for "reader-110" than it lists. */
export const APPS = [
  entry('reader-19', 'Test Reader', '1.9', 'Contoso', 2),
  entry('reader-110', 'Test Reader', '1.10', 'Contoso', 3),
  entry('tool', 'Test Tool', '5', '', 2),
  entry('cad-a', 'Test CAD', '2025a', 'Fabrikam', 1),
  entry('cad-b', 'Test CAD', '2026', 'Fabrikam', 1),
  entry('mobile', 'Test Mobile', '1', 'Contoso', 7, 'iOS'),
  entry('other', 'Test Other', '1', 'Contoso', 7, 'unknown'),
];
/** Apps of each device. All others report none. */
export const INSTALLED: Record<string, string[]> = { 'device-1': ['reader-19', 'reader-110', 'tool', 'cad-a'], 'device-2': ['reader-19', 'cad-b'], 'device-4': ['reader-110', 'tool'] };

export interface Reply {
  /** Milliseconds until the answer. */
  delay?: number;
  /** Answers only after this. */
  until?: Promise<void>;
  status?: number;
  body?: unknown;
  headers?: Record<string, string>;
}
export type Responder = (url: URL, call: number) => Reply;

export interface Scenario {
  scopes?: string[];
  devices?: Responder;
  /** Devices of all platforms except Windows. */
  others?: Responder;
  users?: Responder;
  alerts?: Responder;
  beta?: Responder;
  /** Hardware data of one device. The call number counts per device. */
  bios?: Responder;
  /** The same for a device with another operating system than Windows. */
  hardware?: Responder;
  /** Tenant-wide list of apps. */
  apps?: Responder;
  /** Devices of one app version, and apps of one device. The call number counts per version or device. */
  appDevices?: Responder;
  deviceApps?: Responder;
  /** Null: the file is missing. */
  biosCatalog?: object | null;
  appleCatalog?: object | null;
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
/** Devices with every BIOS status, two others and a server. */
export const withLenovo = (values: Scenario = {}): Scenario => ({ devices: list([...DEVICES, ...LENOVO_DEVICES, SERVER]), ...values });
export const list = (value: unknown[]): Responder => () => ({ body: { value } });

export const biosReply: Responder = (url) => ({
  body: { hardwareInformation: { systemManagementBIOSVersion: BIOS_VERSIONS[url.pathname.split('/').at(-1) ?? ''] ?? null } },
});

/** Reports product names by device. */
export const hardware = (names: Record<string, string | null> = {}): Responder => (url) => ({
  body: { hardwareInformation: { model: 'Test', productName: names[url.pathname.split('/').at(-1) ?? ''] ?? null } },
});

/** Two pages. */
export const appsReply: Responder = (url) =>
  url.searchParams.has('$skiptoken')
    ? { body: { value: APPS.slice(4) } }
    : { body: { value: APPS.slice(0, 4), '@odata.nextLink': `${url.origin}${url.pathname}?$skiptoken=2` } };
/** A long list with 50 invented entries per page, like Intune answers. Pages count from 1. */
export function appPages(count: number, size = 50) {
  const numberOf = (url: URL) => Number(url.searchParams.get('$skiptoken') ?? 1);
  const reply: Responder = (url) => {
    const index = numberOf(url);
    const value = Array.from({ length: size }, (_, position) => {
      const id = (index - 1) * size + position;
      return entry(`long-${id}`, `Test App ${Math.floor(id / 5)}`, `1.${id % 5}`, `Publisher ${id % 7}`, 1 + (id % 9));
    });
    return { body: { value, ...(index < count ? { '@odata.nextLink': `${url.origin}${url.pathname}?$skiptoken=${index + 1}` } : {}) } };
  };
  return { numberOf, reply };
}
export const appDevicesReply: Responder = (url) => {
  const id = url.pathname.split('/').at(-2) ?? '';
  return { body: { value: Object.keys(INSTALLED).filter((name) => INSTALLED[name]?.includes(id)).map((name) => ({ id: name, deviceName: name.replace('device', 'TEST') })) } };
};
export const deviceAppsReply: Responder = (url) => {
  const ids = INSTALLED[url.pathname.split('/').at(-2) ?? ''] ?? [];
  return { body: { value: APPS.filter(({ id }) => ids.includes(id)) } };
};

const base64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

/** Whether a request belongs to the list of the other platforms, also after its filter was rejected. */
const isOthers = ({ pathname, searchParams }: URL) => pathname === '/v1.0/deviceManagement/managedDevices' && (searchParams.has('others') || !!searchParams.get('$select')?.includes('managementAgent'));

/** Hardware request of a device with another operating system than Windows. */
const OTHER_HARDWARE = /^\/beta\/deviceManagement\/managedDevices\/((?:mac|ios|and|lnx|long)-[^/]+)$/;

/** Simulates Entra ID and Graph at the network level. The app and MSAL run unmodified. */
export async function mock(page: Page, scenario: Scenario = {}) {
  const log: { method: string; url: URL }[] = [];
  let nonce = '';
  let clientId = '';
  const redirect = (route: Route, target: string) =>
    route.fulfill({ contentType: 'text/html', body: `<!doctype html><title>Mock</title><script>location.replace(${JSON.stringify(target)})</script>` });

  await page.route('**/data/windows-releases.json', (route) => route.fulfill({ json: catalog }));

  await page.route('**/data/lenovo-bios.json', (route) =>
    scenario.biosCatalog === null ? route.fulfill({ status: 404, body: '' }) : route.fulfill({ json: scenario.biosCatalog ?? biosCatalog() }),
  );

  let appleRequests = 0;
  await page.route('**/data/apple-releases.json', (route) => {
    appleRequests += 1;
    return scenario.appleCatalog === null ? route.fulfill({ status: 404, body: '' }) : route.fulfill({ json: scenario.appleCatalog ?? appleReleases() });
  });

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
  const reply = async (route: Route, url: URL, key: string, responder: Responder) => {
    const call = (calls.get(key) ?? 0) + 1;
    calls.set(key, call);
    const { status = 200, body = {}, headers = {}, delay = 0, until } = responder(url, call);
    await until;
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    // The app may have cancelled the request in the meantime.
    await route
      .fulfill({ status, headers: { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'Retry-After', ...headers }, json: body })
      .catch((cause: unknown) => {
        if (!delay) throw cause;
      });
  };
  await page.route('https://graph.microsoft.com/**', (route) => {
    const url = new URL(route.request().url());
    log.push({ method: route.request().method(), url });
    if (url.pathname === '/beta/deviceManagement/managedDevices') return reply(route, url, 'beta', scenario.beta ?? list(DEVICES.map(({ id }) => ({ id, skuNumber: 4 }))));
    const [, hardwareDevice] = OTHER_HARDWARE.exec(url.pathname) ?? [];
    if (hardwareDevice) return reply(route, url, hardwareDevice, scenario.hardware ?? hardware());
    const [, biosDevice] = /^\/beta\/deviceManagement\/managedDevices\/([^/]+)$/.exec(url.pathname) ?? [];
    if (biosDevice) return reply(route, url, biosDevice, scenario.bios ?? biosReply);
    if (/^\/beta\/deviceManagement\/managedDevices\/[^/]+\/detectedApps$/.test(url.pathname)) return reply(route, url, url.pathname, scenario.deviceApps ?? deviceAppsReply);
    if (url.pathname === '/v1.0/deviceManagement/detectedApps') return reply(route, url, 'apps', scenario.apps ?? appsReply);
    if (/^\/v1\.0\/deviceManagement\/detectedApps\/[^/]+\/managedDevices$/.test(url.pathname)) return reply(route, url, url.pathname, scenario.appDevices ?? appDevicesReply);
    if (isOthers(url)) return reply(route, url, 'others', scenario.others ?? everyDevice);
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
  const graph = () => log.filter(({ url }) => url.hostname === 'graph.microsoft.com');
  return {
    log,
    graph,
    /** Number of requests for the release data of Apple. */
    apple: () => appleRequests,
    bios: () => graph().filter(({ url }) => /^\/beta\/deviceManagement\/managedDevices\/[^/]+$/.test(url.pathname)),
    /** IDs of the devices with another operating system whose hardware was asked for, in this order. */
    hardwareIds: () => graph().flatMap(({ url }) => OTHER_HARDWARE.exec(url.pathname)?.[1] ?? []),
    others: () => graph().filter(({ url }) => isOthers(url)),
    /** Requests for app data of the tenant, of versions and of devices. */
    apps: () => graph().filter(({ url }) => url.pathname.includes('/detectedApps')),
    deviceApps: () => graph().filter(({ url }) => url.pathname.endsWith('/detectedApps') && url.pathname.startsWith('/beta/')).map(({ url }) => url.pathname.split('/').at(-2) ?? ''),
  };
}

export async function signIn(page: Page, path = '', button = 'Mit Microsoft anmelden') {
  await page.goto(path);
  await page.getByRole('button', { name: button }).click();
}

export const tile = (page: Page, label: string) => page.locator('.tile').filter({ hasText: label }).locator('.value');

export async function expectReady(page: Page) {
  await expect(tile(page, 'Geräte gesamt')).toHaveText('4');
}

/**
 * Firefox may report the sign-in host as a "bounce tracker" at any time, because the simulated sign-in page redirects
 * back without a click. The message is about that page, not about the app.
 */
const BOUNCE_TRACKER = /“microsoftonline\.com” has been classified as a bounce tracker/;

/** Collects everything a clean page must not produce. */
export function watchProblems(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (message) => {
    if ((message.type() === 'error' || message.type() === 'warning') && !BOUNCE_TRACKER.test(message.text())) problems.push(message.text());
  });
  page.on('pageerror', (cause) => problems.push(cause.message));
  page.on('requestfailed', (request) => problems.push(`${request.url()} ${request.failure()?.errorText ?? ''}`));
  page.on('response', (response) => {
    if (response.status() >= 400) problems.push(`${response.status()} ${response.url()}`);
  });
  return problems;
}
