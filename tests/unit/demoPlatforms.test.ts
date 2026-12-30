import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createDemoPlatforms } from '../../src/demo/platforms';
import { rateDevices, VERSION_STATUSES } from '../../src/domain/appleRating';
import type { AppleCatalog } from '../../src/domain/appleVersions';
import { toPlatformDevice } from '../../src/domain/platforms';

const catalog = JSON.parse(readFileSync('public/data/apple-releases.json', 'utf8')) as AppleCatalog;
const now = Date.parse(catalog.generatedAt);
const context = { signal: new AbortController().signal, onThrottle: () => undefined };
const load = async (count: number, loadCatalog = () => Promise.resolve(catalog)) => {
  const demo = createDemoPlatforms(count, ['Contoso (Demo)'], now, [], loadCatalog);
  const devices = (await demo.allDevices().load(context)).flatMap((raw) => toPlatformDevice(raw, { companies: demo.companies, now }) ?? []);
  return rateDevices(devices, catalog, catalog.generatedAt.slice(0, 10));
};

describe('demo devices of other platforms', () => {
  it('show every version status on macOS and iOS/iPadOS', async () => {
    const devices = await load(600);
    for (const platform of ['macos', 'ios'] as const) {
      const statuses = new Set(devices.filter((device) => device.platform === platform).map(({ rating }) => rating?.status));
      expect([platform, VERSION_STATUSES.filter((status) => !statuses.has(status))]).toEqual([platform, []]);
    }
    expect(devices.filter(({ model, os }) => model.startsWith('iPhone') && os !== 'iOS')).toEqual([]);
    // No device runs a version that its model never had.
    expect(devices.filter(({ rating, model }) => rating && model && !['MacBook Pro', 'iPad'].includes(model) && rating.status !== 'notAssessable' && !rating.modelKnown)).toEqual([]);
  });

  it('stay usable without release data', async () => {
    const devices = await load(100, () => Promise.reject(new Error('404')));
    expect(devices.filter(({ platform, osVersion }) => platform === 'ios' && osVersion !== '').length).toBeGreaterThan(30);
  });
});
