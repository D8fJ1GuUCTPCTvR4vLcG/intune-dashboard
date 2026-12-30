import { describe, expect, it } from 'vitest';
import { compareOsVersions, managedByOf, platformOf, toPlatformDevice, unassigned, type PlatformDevice } from '../../src/domain/platforms';
import type { RawDevice } from '../../src/domain/types';

const NOW = Date.parse('2026-06-30T12:00:00Z');
const convert = (raw: Partial<RawDevice>, companies = new Map<string, string>()) => toPlatformDevice({ id: 'x', ...raw }, { companies, now: NOW });

describe('platform', () => {
  it.each([
    ['macOS', 'macos'],
    ['MACOS', 'macos'],
    ['Mac', 'macos'],
    ['MacMDM', 'macos'],
    ['iOS', 'ios'],
    ['IOS', 'ios'],
    ['iPadOS', 'ios'],
    ['ipados', 'ios'],
    ['iPhone', 'ios'],
    ['iPad', 'ios'],
    ['Android', 'android'],
    ['android', 'android'],
    ['AndroidForWork', 'android'],
    ['AndroidEnterprise', 'android'],
    ['Android (AOSP)', 'android'],
    [' Android ', 'android'],
    ['Windows', 'windows'],
    ['WINDOWS', 'windows'],
    ['Windows Phone', null],
    ['Linux', null],
    ['ChromeOS', null],
    ['', null],
    [null, null],
    [undefined, null],
  ])('assigns %j to %j', (name, platform) => expect(platformOf(name)).toBe(platform));

  it('counts devices that no view shows by operating system', () => {
    const devices = ['Linux', 'macOS', 'ChromeOS', 'Linux', '', 'iOS'].map((operatingSystem) => convert({ operatingSystem })) as PlatformDevice[];
    expect(unassigned(devices)).toEqual([['Linux', 2], ['', 1], ['ChromeOS', 1]]);
    expect(unassigned([])).toEqual([]);
  });
});

describe('management agent', () => {
  it.each([
    ['mdm', 'intune'],
    ['MDM', 'intune'],
    ['intuneClient', 'intune'],
    ['configurationManagerClient', 'configmgr'],
    ['configurationManagerClientMdm', 'comanaged'],
    ['configurationManagerClientMdmEas', 'comanaged'],
    ['msSense', 'mde'],
    ['unknown', ''],
    ['', ''],
    [null, ''],
    ['jamf', 'jamf'],
    ['googleCloudDevicePolicyController', 'googleCloudDevicePolicyController'],
    ['somethingNew', 'somethingNew'],
    ['constructor', 'constructor'],
  ])('turns %j into %j', (agent, expected) => expect(managedByOf(agent)).toBe(expected));
});

describe('device', () => {
  it('leaves Windows devices to their own views', () => expect(convert({ operatingSystem: 'windows' })).toBeNull());

  it('takes over the values of Graph', () => {
    const device = convert(
      {
        operatingSystem: 'iPadOS', deviceName: ' PAD-1 ', managementAgent: 'mdm', managedDeviceOwnerType: 'personal', complianceState: 'noncompliant', osVersion: '18.2', model: 'iPad99,9',
        serialNumber: 'SN1', lastSyncDateTime: '2026-06-10T12:00:00Z', userId: 'u', userDisplayName: 'Demo', manufacturer: 'Apple',
      },
      new Map([['u', 'Contoso']]),
    );
    expect(device).toMatchObject({
      platform: 'ios', os: 'iPadOS', name: 'PAD-1', managedBy: 'intune', ownership: 'personal', compliance: 'noncompliant', osVersion: '18.2', model: 'iPad99,9', serialNumber: 'SN1',
      daysSinceSync: 20, stale: true, company: 'Contoso', companySource: 'user', manufacturer: 'Apple',
    });
  });

  it('keeps missing and unknown values neutral', () => {
    expect(convert({ operatingSystem: 'Android', complianceState: 'newState', managedDeviceOwnerType: 'newOwner', lastSyncDateTime: '0001-01-01T00:00:00Z' })).toMatchObject({
      name: '', managedBy: '', osVersion: '', model: '', serialNumber: '', compliance: 'unknown', ownership: 'unknown', lastSync: null, daysSinceSync: null, stale: true,
    });
  });
});

describe('versions', () => {
  it('orders them by number, not by text', () => {
    const sorted = ['9', '15.2 (24C101)', '', '15.10', '18.0.1', '15.2', 'Beta', '26.1', '18', '15.2.0 (24B5)'].sort((a, b) => compareOsVersions(b, a));
    expect(sorted).toEqual(['26.1', '18.0.1', '18', '15.10', '15.2.0 (24B5)', '15.2 (24C101)', '15.2', '9', 'Beta', '']);
  });

  it('is consistent in both directions', () => {
    const values = ['1.0', '1', '1.0.0 (A)', '', 'x', '2'];
    // Adding zero turns -0 into 0.
    for (const a of values) for (const b of values) expect(Math.sign(compareOsVersions(a, b)) + 0).toBe(-Math.sign(compareOsVersions(b, a)) + 0);
  });
});
