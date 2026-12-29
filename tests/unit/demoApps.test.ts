import { describe, expect, it } from 'vitest';
import { groupDeviceApps, groupTenantApps, toInstalledApp } from '../../src/domain/apps';
import { createDemoApps } from '../../src/demo/apps';

const devices = Array.from({ length: 60 }, (_, index) => ({ id: `demo-${index}`, deviceName: `DEMO-${index}` }));
const context = { signal: new AbortController().signal, onThrottle: () => undefined };

describe('demo apps', () => {
  it('contains the special cases and matches the single devices', async () => {
    const demo = createDemoApps(devices);
    const { apps, unknownPlatform } = groupTenantApps(await demo.detectedApps(context, () => undefined));
    expect(unknownPlatform).toBe(2);
    expect(apps.length).toBeGreaterThan(80);
    expect(apps.some((app) => app.publisher === '')).toBe(true);
    expect(apps.some((app) => app.newest === null && app.versionCount > 1)).toBe(true);
    expect(apps.some((app) => app.versions.some((version) => version.version === ''))).toBe(true);

    await expect(demo.deviceApps('demo-31', context)).rejects.toMatchObject({ kind: 'server' });
    const readings = await Promise.all(devices.map(async ({ id }) => [id, (await demo.deviceApps(id, context)).map(toInstalledApp)] as const));
    expect(readings[13]?.[1]).toEqual([]);
    const figures = (list: typeof apps) => new Map(list.map((app) => [app.key, app.installations]));
    const [tenant, single] = [figures(apps), figures(groupDeviceApps(readings))];
    // Intune counts three devices more for one app version.
    expect([...tenant].filter(([key, value]) => single.get(key) !== value).map(([key, value]) => value - (single.get(key) ?? 0))).toEqual([3]);
  });
});
