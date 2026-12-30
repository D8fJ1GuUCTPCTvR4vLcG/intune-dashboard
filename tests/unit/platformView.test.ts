import { describe, expect, it } from 'vitest';
import { createI18n } from '../../src/i18n/i18n';
import { LANGUAGE_KEYS } from '../../src/i18n/languages';
import { exportRows, platformExportColumns, toCsv } from '../../src/domain/export';
import { mismatchOf, rateDevices } from '../../src/domain/appleRating';
import { filterPlatform, platformKpis, platformOptions, platformSearch, sortPlatform, statusByVersion, unmatchedModels } from '../../src/domain/platformView';
import { toPlatformDevice, type HardwareReading, type PlatformDevice } from '../../src/domain/platforms';
import { highlight } from '../../src/domain/search';
import type { RawDevice } from '../../src/domain/types';
import { defaultState, formatHash, isFiltered, noDeviceFilters, parseHash, stateForView, VIEWS, type ViewState } from '../../src/domain/view';
import { complianceStatus, managedByLabel, orUnknown, ownershipLabel, productNameText, versionStatusOf } from '../../src/ui/labels';
import { appleCatalog } from './appleCatalog';

const NOW = Date.parse('2026-06-30T12:00:00Z');
const { compare } = createI18n('de');
const day = (days: number) => new Date(NOW - days * 86_400_000).toISOString();
const device = (id: string, raw: Partial<RawDevice>) =>
  toPlatformDevice(
    { id, deviceName: `DEV-${id}`, operatingSystem: 'iOS', managementAgent: 'mdm', managedDeviceOwnerType: 'company', complianceState: 'compliant', osVersion: '18.2', model: 'Model A', serialNumber: `SN-${id}`, lastSyncDateTime: day(1), userId: id, ...raw },
    { companies: new Map([['a', 'Contoso'], ['b', 'Fabrikam']]), now: NOW },
  ) as PlatformDevice;
const devices = [
  device('a', { osVersion: '18.10', userDisplayName: 'Anna Muster', lastSyncDateTime: day(3) }),
  device('b', { osVersion: '18.9', complianceState: 'noncompliant', managedDeviceOwnerType: 'personal', serialNumber: '', lastSyncDateTime: day(20) }),
  device('c', { osVersion: '', complianceState: 'noncompliant', managementAgent: 'configurationManagerClientMdm', lastSyncDateTime: '0001-01-01T00:00:00Z', model: '' }),
  device('d', { osVersion: '26.1', complianceState: 'inGracePeriod', managementAgent: 'jamf', managedDeviceOwnerType: 'unknown', lastSyncDateTime: day(40) }),
  device('e', { osVersion: '9.3', complianceState: 'noncompliant', managementAgent: null, lastSyncDateTime: day(2) }),
];
const state = (values: Partial<ViewState>): ViewState => ({ ...defaultState('ios'), ...values });
const ids = (list: { id: string }[]) => list.map(({ id }) => id).join('');
const find = (values: Partial<ViewState>) => ids(filterPlatform(devices, state(values)));

describe('filters', () => {
  it.each([
    [{}, 'abcde'],
    [{ company: ['Contoso', 'Fabrikam'] }, 'ab'],
    [{ managed: ['comanaged'] }, 'c'],
    [{ managed: ['jamf'] }, 'd'],
    [{ managed: [''] }, 'e'],
    [{ ownership: ['personal', 'unknown'] }, 'bd'],
    [{ compliance: ['noncompliant'] }, 'bce'],
    [{ compliance: ['noncompliant'], ownership: ['company'] }, 'ce'],
    [{ osVersion: ['18.10', ''] }, 'ac'],
    [{ model: [''] }, 'c'],
    [{ sync: 'stale' }, 'bcd'],
    [{ sync: 'active' }, 'ae'],
  ] as [Partial<ViewState>, string][])('applies %j', (values, expected) => expect(find(values)).toBe(expected));

  it('counts options against the other filters', () => {
    const options = (key: Parameters<typeof platformOptions>[2], values: Partial<ViewState> = {}) => platformOptions(devices, state(values), key, compare);
    expect(options('osVersion')).toEqual([['26.1', 1], ['18.10', 1], ['18.9', 1], ['9.3', 1], ['', 1]]);
    expect(options('compliance')).toEqual([['noncompliant', 3], ['inGracePeriod', 1], ['compliant', 1]]);
    expect(options('managed', { compliance: ['noncompliant'], managed: ['jamf'] })).toEqual([['comanaged', 1], ['intune', 1], ['jamf', 0], ['', 1]]);
  });

  it('calculates the figures of the tiles', () => expect(platformKpis(devices)).toMatchObject({ total: 5, compliant: 1, noncompliant: 3, stale: 3, personal: 1 }));
});

describe('search', () => {
  it.each([
    ['anna', 'a'],
    ['user:anna', 'a'],
    ['benutzer:anna', 'a'],
    ['gerät:dev-b', 'b'],
    ['device:dev-b', 'b'],
    ['firma:fabrikam', 'b'],
    ['version:18.', 'ab'],
    ['sn:sn-d', 'd'],
    ['seriennummer:sn-d', 'd'],
    ['modell:model', 'abde'],
    ['verwaltet:intune', 'ab'],
    ['managed:intune', 'ab'],
    ['managed:co-managed', 'c'],
    ['managed:jamf', 'd'],
    ['besitz:privat', 'b'],
    ['ownership:personal', 'b'],
    ['compliance:"nicht konform"', 'bce'],
    ['compliance:"not compliant"', 'bce'],
    ['konformität:toleranz', 'd'],
    ['-compliance:"not compliant"', 'ad'],
    ['version:unbekannt', 'c'],
    ['version:unknown', 'c'],
    ['intune', ''],
    ['privat', ''],
    ['kb:5', ''],
  ])('finds %j', (q, expected) => expect(find({ q })).toBe(expected));

  it('only marks these fields when they are named', () => {
    const marked = (q: string) => highlight('Intune', platformSearch.parse(q), 'managed').some(({ match }) => match);
    expect([marked('int'), marked('managed:int')]).toEqual([false, true]);
  });
});

describe('order', () => {
  const order = (sort: ViewState['sort'], descending: boolean) => ids(sortPlatform(devices, { sort, descending }, compare));
  it('starts with noncompliant devices, the longest without a check-in on top', () => {
    const { sort, descending } = defaultState('macos');
    expect(order(sort, descending)).toBe('cbeda');
  });
  it('sorts versions by number and keeps missing values last', () => {
    expect([order('osVersion', true), order('osVersion', false)]).toEqual(['dabec', 'ebadc']);
    expect([order('serial', true).at(-1), order('serial', false).at(-1)]).toEqual(['b', 'b']);
    expect([order('sync', true), order('sync', false)]).toEqual(['eabdc', 'dbaec']);
  });
});

describe('URL', () => {
  it('restores every part of the state', () => {
    const full = state({
      company: ['Müller & Söhne'], q: 'user:anna', managed: ['intune', 'googleCloudDevicePolicyController'], ownership: ['personal'], compliance: ['noncompliant'], osVersion: ['15.2 (24C101)', ''], model: ['iPad99,9'],
      sync: 'stale', sort: 'osVersion', descending: true, page: 2, size: 100,
    });
    expect(parseHash(formatHash('ios', full))).toEqual({ view: 'ios', section: null, state: full });
    expect(formatHash('android', defaultState('android'))).toBe('#/android');
  });

  it('ignores filters of Windows devices and unknown values', () => {
    const { state: parsed } = parseHash('#/macos?status=behind1&build=26100.1&risk=high&unsupported=1&bios=outdated&version=x&manufacturer=y&ownership=nobody&compliance=wrong&sort=risk');
    expect(parsed).toEqual(defaultState('macos'));
    expect(isFiltered(parsed)).toBe(false);
  });

  it('keeps the new filters away from the Windows views', () => {
    for (const view of VIEWS.filter((item) => !['macos', 'ios', 'android'].includes(item))) {
      expect({ view, state: parseHash(`#/${view}?managed=intune&ownership=personal&compliance=compliant&osVersion=1&model=x`).state }).toEqual({ view, state: defaultState(view) });
    }
  });

  it('only carries the company to views with other devices', () => {
    const windows = { ...defaultState('overview'), company: ['Contoso'], status: ['behind1'], q: 'kb:1', sync: 'stale' as const, unsupported: true, page: 3, size: 100 };
    expect(stateForView('macos', 'overview', windows)).toEqual({ ...defaultState('macos'), company: ['Contoso'], size: 100 });
    expect(stateForView('ios', 'android', state({ company: ['Contoso'], osVersion: ['16'], q: 'x' }))).toEqual({ ...defaultState('ios'), company: ['Contoso'] });
    expect(stateForView('overview', 'android', state({ company: ['Contoso'], ownership: ['personal'] }))).toEqual({ ...defaultState('overview'), company: ['Contoso'] });
    expect(stateForView('patches', 'overview', windows)).toBe(windows);
  });

  it('resets everything at once', () => {
    const filtered = state({ managed: ['x'], ownership: ['personal'], compliance: ['error'], osVersion: ['1'], model: ['x'], company: ['x'], q: 'x', sync: 'stale' });
    expect(isFiltered({ ...filtered, ...noDeviceFilters() })).toBe(false);
    for (const key of ['managed', 'ownership', 'compliance', 'osVersion', 'model'] as const) expect(isFiltered(state({ [key]: ['x'] }))).toBe(true);
  });
});

describe('version status', () => {
  const apple = (id: string, values: Partial<RawDevice>) => toPlatformDevice({ id, deviceName: id, operatingSystem: 'macOS', model: 'Mac mini (2018)', lastSyncDateTime: day(1), ...values }, { companies: new Map(), now: NOW }) as PlatformDevice;
  const rated = rateDevices(
    [
      apple('current', { osVersion: '26.2 (25C1)' }),
      apple('older', { osVersion: '26.2 (25C1)', model: 'Mac mini (2024)' }),
      apple('outdated', { osVersion: '26' }),
      apple('ended', { osVersion: '15.2' }),
      apple('beta', { osVersion: '28.0' }),
      apple('unknown', { osVersion: '26.2', model: 'MacBook Pro' }),
      apple('android', { operatingSystem: 'Android', osVersion: '16' }),
    ],
    appleCatalog(),
    '2026-12-30',
  );
  const macs = rated.filter(({ platform }) => platform === 'macos');
  const show = (values: Partial<ViewState>) => filterPlatform(macs, { ...defaultState('macos'), ...values }).map(({ name }) => name);
  const order = (sort: ViewState['sort'], descending = false) => sortPlatform(macs, { sort, descending }, compare).map(({ name }) => name);

  it('rates Apple devices only', () => {
    expect(rated.filter(({ rating }) => !rating).map(({ name }) => name)).toEqual(['android']);
  });

  it('filters by status and time behind', () => {
    expect(show({ versionStatus: ['outdated', 'unsupported'] })).toEqual(['outdated', 'ended']);
    expect(show({ behind: ['upTo90', 'over90'] })).toEqual(['outdated', 'ended']);
    expect(show({ behind: ['unknown'] })).toEqual(['beta', 'unknown']);
    expect(show({ behind: ['none'], versionStatus: ['current'] })).toEqual(['current']);
  });

  it('offers the values in the order of their urgency', () => {
    expect(platformOptions(macs, defaultState('macos'), 'versionStatus', compare)).toEqual([['unsupported', 1], ['outdated', 1], ['latestOfMajor', 2], ['current', 1], ['notAssessable', 1]]);
    expect(platformOptions(macs, defaultState('macos'), 'behind', compare).map(([key]) => key)).toEqual(['none', 'upTo30', 'upTo90', 'unknown']);
  });

  it('sorts by status, latest version and days', () => {
    expect(order('versionStatus')).toEqual(['ended', 'outdated', 'older', 'unknown', 'current', 'beta']);
    expect(order('latestVersion')).toEqual(['current', 'ended', 'outdated', 'beta', 'older', 'unknown']);
    expect(order('behind', true)).toEqual(['ended', 'outdated', 'older', 'current', 'beta', 'unknown']);
  });

  it('divides one version by status', () => {
    expect(statusByVersion(macs, { ...defaultState('macos'), osVersion: ['26'] }).get('26.2 (25C1)')).toEqual([['latestOfMajor', 1], ['current', 1]]);
  });

  it('keeps the filters in the address of the Apple views only', () => {
    const state = { ...defaultState('ios'), versionStatus: ['outdated', 'current'], behind: ['over90'], sort: 'behind' as const, descending: true };
    expect(parseHash(formatHash('ios', state)).state).toEqual(state);
    expect(parseHash('#/macos?versionStatus=wrong&behind=1').state).toEqual(defaultState('macos'));
    expect(parseHash('#/android?versionStatus=current&behind=none&sort=behind').state).toEqual(defaultState('android'));
    expect(isFiltered(state)).toBe(true);
    expect(isFiltered({ ...state, ...noDeviceFilters() })).toBe(false);
  });
});

describe('product name', () => {
  const apple = (id: string, model: string, hardware?: HardwareReading, operatingSystem = 'macOS') => ({
    ...(toPlatformDevice({ id, deviceName: id, operatingSystem, model, osVersion: '26.2', lastSyncDateTime: day(1) }, { companies: new Map(), now: NOW }) as PlatformDevice),
    ...(hardware === undefined ? {} : { hardware }),
  });
  const rated = rateDevices(
    [
      apple('exact', 'MacBook Pro', { productName: 'MacBookPro18,3' }),
      apple('mini', 'Mac mini (2018)', { productName: 'Mac99,1' }),
      apple('new-1', 'MacBook Pro', { productName: 'Mac99,1' }),
      apple('new-2', 'MacBook Pro', { productName: 'Mac99,1' }),
      apple('missing', 'MacBook Pro', { productName: '' }),
      apple('failed', 'MacBook Pro', 'failed'),
      apple('pending', 'MacBook Pro'),
    ],
    appleCatalog(),
    '2026-12-30',
  );
  const find = (values: Partial<ViewState>) => filterPlatform(rated, { ...defaultState('macos'), ...values }).map(({ name }) => name);

  it.each([
    ['product:macbookpro18', ['exact']],
    ['produkt:MacBookPro18,3', ['exact']],
    ['produktname:Mac99', ['mini', 'new-1', 'new-2']],
    // The marketing name comes from Apple's data.
    ['product:"14-inch, 2021"', ['exact']],
    ['14-inch', ['exact']],
    ['product:unbekannt', ['missing']],
    ['modell:mini -product:mac99', []],
  ])('finds %j', (q, expected) => expect(find({ q })).toEqual(expected));

  it('filters by product name and by missing match', () => {
    expect(find({ productName: ['Mac99,1'] })).toEqual(['mini', 'new-1', 'new-2']);
    expect(find({ productName: [''] })).toEqual(['missing', 'failed', 'pending']);
    expect(find({ match: ['none'] })).toEqual(['new-1', 'new-2', 'missing', 'failed', 'pending']);
    expect(find({ match: ['model'] })).toEqual(['mini']);
    expect(platformOptions(rated, defaultState('macos'), 'match', compare)).toEqual([['productName', 1], ['model', 1], ['none', 5]]);
    expect(platformOptions(rated, defaultState('macos'), 'productName', compare)).toEqual([['Mac99,1', 3], ['MacBookPro18,3', 1], ['', 3]]);
  });

  it('sorts by product name and keeps missing ones last', () => {
    const order = (descending: boolean) => sortPlatform(rated, { sort: 'productName', descending }, compare).map(({ name }) => name);
    expect([order(false)[0], order(false).at(-1)]).toEqual(['mini', 'pending']);
    expect([order(true)[0], order(true).at(-1)]).toEqual(['exact', 'pending']);
  });

  it('lists the reported values of devices without a match', () => {
    expect(unmatchedModels(rated).map(({ model, device, count }) => [model, typeof device.hardware === 'object' ? device.hardware.productName : device.hardware, count])).toEqual([
      ['MacBook Pro', 'Mac99,1', 2],
      ['MacBook Pro', '', 1],
      ['MacBook Pro', 'failed', 1],
      ['MacBook Pro', undefined, 1],
    ]);
    // The order does not depend on which device answers first.
    expect(unmatchedModels([...rated].reverse()).map(({ device }) => device.hardware)).toEqual(unmatchedModels(rated).map(({ device }) => device.hardware));
    expect(unmatchedModels(rateDevices([apple('x', 'x')], { ...appleCatalog(), models: {} }, '2026-12-30'))).toHaveLength(1);
    // Without release data, there is nothing to match.
    expect(unmatchedModels([apple('x', 'x')])).toEqual([]);
  });

  it('explains why the product name did not help', () => {
    expect(rated.map(mismatchOf)).toEqual([null, 'notInData', 'notInData', 'notInData', 'missing', 'failed', 'pending']);
    expect(mismatchOf(apple('x', 'x', { productName: 'Mac99,1' }))).toBeNull();
  });

  it('keeps the filters in the address of the Apple views only', () => {
    const state = { ...defaultState('macos'), productName: ['Mac15,3', ''], match: ['none'], sort: 'productName' as const };
    expect(formatHash('macos', state)).toBe('#/macos?productName=Mac15%2C3&productName=&match=none&sort=productName');
    expect(parseHash(formatHash('macos', state)).state).toEqual(state);
    expect(parseHash('#/ios?match=wrong').state).toEqual(defaultState('ios'));
    expect(parseHash('#/android?productName=x&match=none&sort=productName').state).toEqual(defaultState('android'));
    expect(isFiltered(state)).toBe(true);
    expect(isFiltered({ ...state, ...noDeviceFilters() })).toBe(false);
  });
});

describe.each(LANGUAGE_KEYS)('export in %s', (language) => {
  const i18n = createI18n(language);
  const labels = {
    known: (value: string) => orUnknown(i18n, value),
    managedBy: (item: PlatformDevice) => managedByLabel(i18n, item.managedBy),
    ownership: (item: PlatformDevice) => ownershipLabel(i18n, item.ownership),
    compliance: (item: PlatformDevice) => complianceStatus(i18n, item.compliance).label,
    productName: (item: PlatformDevice) => productNameText(i18n, item, false),
  };
  const columns = platformExportColumns(i18n, labels);
  const german = language === 'de';

  it('contains the columns of the table first', () => {
    const [header] = exportRows([], columns);
    expect(header).toEqual(
      german
        ? ['Gerät', 'Verwaltet von', 'Besitz', 'Konformität', 'Betriebssystemversion', 'Letzte Synchronisierung', 'Modell', 'Seriennummer', 'Hauptbenutzer', 'Firma', 'Hersteller', 'Intune-Geräte-ID']
        : ['Device', 'Managed by', 'Ownership', 'Compliance', 'OS version', 'Last check-in', 'Model', 'Serial number', 'Primary user', 'Company', 'Manufacturer', 'Intune device ID'],
    );
  });

  it('adds the version status of Apple devices and marks estimates', () => {
    const macs = [['26.2 (25C1)', 'Mac mini (2024)'], ['15.2', 'Mac mini (2018)'], ['26.1', 'MacBook Pro'], ['', '']].map(([osVersion = '', model = '']) => device(model, { operatingSystem: 'macOS', osVersion, model }));
    const [header = [], ...rows] = exportRows(rateDevices(macs, appleCatalog(), '2026-12-30'), platformExportColumns(i18n, labels, ({ status }) => versionStatusOf(i18n, status).label));
    expect(header.slice(10, 13)).toEqual(german ? ['Versionsstatus', 'Neueste Version', 'Tage Rückstand'] : ['Version status', 'Latest version', 'Days behind']);
    expect(rows.map((row) => row.slice(10, 13))).toEqual([
      [german ? 'Letztes Update einer älteren Hauptversion' : 'Latest update of an older major version', '27.1', 16],
      [german ? 'Keine Sicherheitsupdates mehr (geschätzt)' : 'No more security updates (estimated)', '26.2', 90],
      [german ? 'Veraltet' : 'Outdated', '27.1', 29],
      [german ? 'Nicht bewertbar' : 'Not assessable', '27.1', null],
    ]);
    const cell = (row: number, name: Parameters<typeof i18n.t>[0]) => rows[row]?.[header.indexOf((i18n.t as (key: string) => string)(name))];
    expect([cell(1, 'apple.lastSecurity'), cell(1, 'export.behindSince'), cell(1, 'export.installedReleased'), cell(1, 'export.installedAge')]).toEqual(['2026-03-01', '2026-10-01', '2026-03-01', 304]);
    expect(cell(1, 'export.versionReason')).toMatch(german ? /^Schätzung: / : /^Estimate: /);
    expect([cell(2, 'apple.latestForModel'), cell(3, 'apple.latestForModel')]).toEqual([i18n.t('versionStatus.unknownModel'), null]);
    // Without release data, the column says so.
    expect(exportRows([device('x', { operatingSystem: 'macOS' })], platformExportColumns(i18n, labels, () => ''))[1]?.[10]).toBe(i18n.t('apple.noData'));
  });

  it('adds the product name of Apple devices and says what is missing', () => {
    const macs = ([{ productName: 'MacBookPro18,3' }, { productName: 'Mac99,1' }, { productName: '' }, 'failed', undefined] as HardwareReading[]).map((hardware, index) => ({ ...device(String(index), { operatingSystem: 'macOS', osVersion: '26.2', model: index === 1 ? 'Mac mini (2018)' : 'MacBook Pro' }), hardware }));
    const [header = [], ...rows] = exportRows(rateDevices(macs, appleCatalog(), '2026-12-30'), platformExportColumns(i18n, labels, () => ''));
    expect(header.slice(6, 10)).toEqual(german ? ['Modell', 'Produktname', 'Handelsname (aus den Daten von Apple)', 'Seriennummer'] : ['Model', 'Product name', 'Marketing name (from Apple data)', 'Serial number']);
    expect(rows.map((row) => row.slice(7, 9))).toEqual([
      ['MacBookPro18,3', 'MacBook Pro (14-inch, 2021)'],
      ['Mac99,1', null],
      [german ? 'Nicht gemeldet' : 'Not reported', null],
      [german ? 'Abruf fehlgeschlagen' : 'Request failed', null],
      [german ? 'Noch nicht geladen' : 'Not loaded yet', null],
    ]);
    const match = rows.map((row) => row[header.indexOf(i18n.t('field.match'))]);
    expect(match[0]).toBe(i18n.t('match.productName'));
    expect(match[1]).toBe(`${i18n.t('match.model')}: ${i18n.t('mismatch.notInData', { name: 'Mac99,1' })}`);
    expect(match[4]).toBe(`${i18n.t('match.none')}: ${i18n.t('mismatch.pending')}`);
  });

  it('names missing values and keeps serial numbers as text', () => {
    const rows = exportRows([device('x', { serialNumber: '00123', managementAgent: 'jamf' }), ...devices.filter(({ id }) => id === 'c' || id === 'b')], columns).slice(1);
    expect(rows[0]?.slice(1, 8)).toEqual(['jamf', german ? 'Unternehmen' : 'Corporate', german ? 'Konform' : 'Compliant', '18.2', day(1), 'Model A', '00123']);
    expect(rows[1]?.[7]).toBe(german ? 'Nicht verfügbar' : 'Not available');
    expect(rows[2]?.slice(1, 7)).toEqual(['Co-managed', german ? 'Unternehmen' : 'Corporate', german ? 'Nicht konform' : 'Not compliant', german ? 'Unbekannt' : 'Unknown', german ? 'Nie' : 'Never', german ? 'Unbekannt' : 'Unknown']);
  });

  it('neutralizes formulas', () => {
    const csv = toCsv(exportRows([device('x', { deviceName: '=1+1', serialNumber: '+49', managementAgent: '@x', model: '-1' })], columns), ';');
    expect(csv.split('\r\n')[1]).toContain("'=1+1;'@x;");
    expect(csv).toContain(";'-1;'+49;");
  });
});
