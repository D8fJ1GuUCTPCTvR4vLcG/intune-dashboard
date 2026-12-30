import { describe, expect, it } from 'vitest';
import { createI18n } from '../../src/i18n/i18n';
import { LANGUAGE_KEYS } from '../../src/i18n/languages';
import { exportRows, platformExportColumns, toCsv } from '../../src/domain/export';
import { filterPlatform, platformKpis, platformOptions, platformSearch, sortPlatform } from '../../src/domain/platformView';
import { toPlatformDevice, type PlatformDevice } from '../../src/domain/platforms';
import { highlight } from '../../src/domain/search';
import type { RawDevice } from '../../src/domain/types';
import { defaultState, formatHash, isFiltered, noDeviceFilters, parseHash, stateForView, VIEWS, type ViewState } from '../../src/domain/view';
import { complianceStatus, managedByLabel, orUnknown, ownershipLabel } from '../../src/ui/labels';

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

  it('calculates the figures of the tiles', () => expect(platformKpis(devices)).toEqual({ total: 5, compliant: 1, noncompliant: 3, stale: 3, personal: 1 }));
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

describe.each(LANGUAGE_KEYS)('export in %s', (language) => {
  const i18n = createI18n(language);
  const columns = platformExportColumns(i18n, {
    known: (value) => orUnknown(i18n, value),
    managedBy: (item) => managedByLabel(i18n, item.managedBy),
    ownership: (item) => ownershipLabel(i18n, item.ownership),
    compliance: (item) => complianceStatus(i18n, item.compliance).label,
  });
  const german = language === 'de';

  it('contains the columns of the table first', () => {
    const [header] = exportRows([], columns);
    expect(header).toEqual(
      german
        ? ['Gerät', 'Verwaltet von', 'Besitz', 'Konformität', 'Betriebssystemversion', 'Letzte Synchronisierung', 'Modell', 'Seriennummer', 'Hauptbenutzer', 'Firma', 'Hersteller', 'Intune-Geräte-ID']
        : ['Device', 'Managed by', 'Ownership', 'Compliance', 'OS version', 'Last check-in', 'Model', 'Serial number', 'Primary user', 'Company', 'Manufacturer', 'Intune device ID'],
    );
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
