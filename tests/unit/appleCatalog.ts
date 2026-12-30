import type { AppleCatalog } from '../../src/domain/appleVersions';

/** Small catalog with invented versions and dates, so that no test depends on Apple. */
export const appleCatalog = (generatedAt = '2026-12-30T04:00:00.000Z'): AppleCatalog => ({
  generatedAt,
  sources: [],
  systemNames: { 15: 'Sequoia', 26: 'Tahoe', 27: 'Golden Gate' },
  releases: {
    mac: [
      { version: '27.1', date: '2026-12-14', cve: '2026-12-14' },
      { version: '27', date: '2026-09-14', cve: '2026-09-14' },
      { version: '26.2', date: '2026-12-01', cve: '2026-12-01' },
      { version: '26.1', date: '2026-10-01', cve: '2026-10-01' },
      { version: '26', date: '2025-09-15', cve: '2025-09-15' },
      { version: '15.2', date: '2026-03-01', cve: '2026-03-01' },
      { version: '15', date: '2024-09-16', cve: '2024-09-16' },
    ],
    iphone: [
      { version: '27.1', date: '2026-12-14', cve: '2026-12-14', devices: 0 },
      { version: '27', date: '2026-09-14', cve: '2026-09-14', devices: 0 },
      { version: '26.1', date: '2026-10-01', cve: '2026-10-01', devices: 0 },
      { version: '26', date: '2025-09-15', cve: '2025-09-15', devices: 0 },
      { version: '18.7.2', date: '2026-09-20', cve: '2026-09-20', devices: 1 },
      { version: '18.7.1', date: '2025-08-20', cve: '2025-08-20', devices: 1 },
      { version: '16.7.1', date: '2025-04-20', cve: null, devices: 2 },
      { version: '16.7', date: '2025-03-31', cve: '2025-03-31', devices: 3 },
    ],
    ipad: [
      { version: '27.1', date: '2026-12-14', cve: '2026-12-14', devices: 4 },
      { version: '27', date: '2026-09-14', cve: '2026-09-14', devices: 4 },
      { version: '26.2', date: '2026-12-20', cve: '2026-12-20', devices: 5 },
      { version: '26.1', date: '2026-10-01', cve: '2026-10-01', devices: 6 },
      { version: '26', date: '2025-09-15', cve: '2025-09-15', devices: 6 },
      { version: '16.7', date: '2025-03-31', cve: '2025-03-31', devices: 7 },
    ],
  },
  sets: [['iPhone14,5'], ['iPhone11,8', 'iPhone14,5'], [], ['iPhone10,3', 'iPhone11,8', 'iPhone14,5'], ['iPad14,8', 'iPad15,7'], ['iPad11,6'], ['iPad11,6', 'iPad14,8', 'iPad15,7'], ['iPad4,1']],
  models: {
    'Mac16,10': { name: 'Mac mini (2024)', max: 27 },
    'Mac16,11': { name: 'Mac mini (2024)', max: 27 },
    'MacBookPro18,3': { name: 'MacBook Pro (14-inch, 2021)', max: 27 },
    'Macmini8,1': { name: 'Mac mini (2018)', max: 26 },
    'iPad11,6': { name: 'iPad (8th generation)', max: 26 },
    'iPad14,8': { name: 'iPad Air 11-inch (M2)', max: 27 },
    'iPad15,7': { name: 'iPad (A16)', max: 27 },
    'iPad4,1': { name: 'iPad Air', max: 16 },
    'iPhone10,3': { name: 'iPhone X', max: 16 },
    'iPhone11,8': { name: 'iPhone XR', max: 18 },
    'iPhone14,5': { name: 'iPhone 13', max: 27 },
  },
});
