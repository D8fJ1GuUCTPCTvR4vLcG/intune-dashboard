import { describe, expect, it } from 'vitest';
import { appKpis, compareVersions, createAppPool, groupDeviceApps, groupTenantApps, type RawApp } from '../../src/domain/apps';

let id = 0;
const entry = (displayName: string | null, version: string | null, deviceCount = 1, more: Partial<RawApp> = {}): RawApp => ({ id: `e${(id += 1)}`, displayName, version, publisher: 'Contoso', platform: 'windows', deviceCount, ...more });
const tenant = (...entries: RawApp[]) => groupTenantApps(entries).apps;

describe('compareVersions', () => {
  it('compares numerically, part by part', () => {
    expect(compareVersions('1.10', '1.9')).toBeGreaterThan(0);
    expect(compareVersions('2', '10')).toBeLessThan(0);
    expect(compareVersions('1.0', '1.0.0')).toBe(0);
    expect(compareVersions('1.0.1', '1.0')).toBeGreaterThan(0);
    expect(compareVersions('1.007', '1.7')).toBe(0);
    expect(compareVersions('1.20261231235959999999', '1.20261231235959999998')).toBeGreaterThan(0);
  });

  it('does not guess for anything but numbers and dots', () => {
    for (const other of ['1.0-beta', 'v2', '2.0 (x64)', '1,2', '2026a', '', '1..2']) expect(compareVersions('1.0', other)).toBeNull();
  });
});

describe('grouping', () => {
  it('ignores only upper and lower case and surrounding spaces', () => {
    const apps = tenant(entry('App', '1.0'), entry(' app ', '1.1', 2, { publisher: 'CONTOSO ' }), entry('App (x64)', '1.0'), entry('App 2', '1.0'), entry('App', '1.0', 1, { publisher: 'Fabrikam' }));
    expect(apps.map(({ name, publisher, versionCount, installations }) => [name, publisher, versionCount, installations])).toEqual([
      ['App', 'Contoso', 2, 3],
      ['App (x64)', 'Contoso', 1, 1],
      ['App 2', 'Contoso', 1, 1],
      ['App', 'Fabrikam', 1, 1],
    ]);
  });

  it('adds up several entries of the same version and keeps all of them', () => {
    const [app] = tenant(entry('App', '1.0', 3, { id: 'x' }), entry('App', '1.0 ', 4, { id: 'y' }));
    expect(app).toMatchObject({ versionCount: 1, installations: 7, versions: [{ entryIds: ['x', 'y'] }] });
  });

  it('names the newest detected version and its installations', () => {
    const [app] = tenant(entry('App', '1.9', 5), entry('App', '1.10', 2), entry('App', '1.10.0', 1), entry('App', '1.2', 2));
    expect(app).toMatchObject({ newest: '1.10', newestInstallations: 3, installations: 10, versionCount: 4 });
    expect(app?.versions.map(({ version }) => version)).toEqual(['1.10', '1.10.0', '1.9', '1.2']);
  });

  it('determines no newest version if one of several cannot be compared', () => {
    const [app] = tenant(entry('App', '1.9'), entry('App', '2024a', 9), entry('App', '1.10'));
    expect(app).toMatchObject({ newest: null, newestInstallations: 0 });
    expect(app?.versions.map(({ version }) => version)).toEqual(['1.10', '1.9', '2024a']);
    // A single version needs no comparison.
    expect(tenant(entry('App', '2024a'))[0]?.newest).toBe('2024a');
  });

  it('keeps missing values apart from versions and publishers', () => {
    const apps = tenant(entry('App', '1.0', 2), entry('App', null, 3), entry('Other', ' ', 1, { publisher: null }));
    expect(apps[0]).toMatchObject({ versionCount: 1, newest: '1.0', newestInstallations: 2, installations: 5 });
    expect(apps[1]).toMatchObject({ versionCount: 0, newest: null, publisher: '', installations: 1 });
    expect(appKpis(apps)).toEqual({ apps: 2, versions: 1, withoutVersion: 2, several: 0, publishers: 1, withoutPublisher: 1 });
  });

  it('shows Windows apps only and counts entries without a known platform', () => {
    const { apps, unknownPlatform } = groupTenantApps([entry('A', '1'), entry('B', '1', 1, { platform: 'iOS' }), entry('C', '1', 1, { platform: 'unknown' }), entry('D', '1', 1, { platform: null }), entry('E', '1', 1, { platform: 'unknownFutureValue' })]);
    expect(apps.map(({ name }) => name)).toEqual(['A']);
    expect(unknownPlatform).toBe(3);
  });
});

describe('apps of a selection', () => {
  const pool = createAppPool();
  const devices = [
    ['d1', pool([entry('App', '1.0'), entry('App', '2.0'), entry('App', '1.0'), entry('Tool', '5')])],
    ['d2', pool([entry('App', '2.0', 999), entry('app', '2.0')])],
    ['d3', []],
  ] as const;

  it('tells installations and unique devices apart', () => {
    const [app, tool] = groupDeviceApps(devices);
    expect(app).toMatchObject({ installations: 3, devices: 2, newest: '2.0', newestInstallations: 2 });
    expect(app?.versions.map(({ version, deviceIds, installations }) => [version, deviceIds, installations])).toEqual([
      ['2.0', ['d1', 'd2'], 2],
      ['1.0', ['d1'], 1],
    ]);
    expect(tool).toMatchObject({ installations: 1, devices: 1 });
    // Intune does not say how many devices have several versions.
    expect(tenant(entry('App', '1.0'))[0]?.devices).toBeNull();
  });

  it('shares equal apps between devices', () => {
    expect(devices[0][1]).toHaveLength(3);
    expect(devices[1][1][0]).toBe(devices[0][1][1]);
  });
});
