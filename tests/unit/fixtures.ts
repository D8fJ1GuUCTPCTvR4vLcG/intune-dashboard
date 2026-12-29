import type { Device, ReleaseCatalog } from '../../src/domain/types';

/** Synthetic catalog: revisions, KB numbers and dates are invented for the tests. */
export const catalog: ReleaseCatalog = {
  generatedAt: '2026-06-20T00:00:00.000Z',
  sources: [],
  versions: [
    {
      product: 'Windows 11',
      version: '24H2',
      build: 26100,
      support: { consumer: '2026-05-31', enterprise: '2027-10-12', ltsc: '2029-10-09', iotLtsc: '2034-10-10' },
      releases: [
        { revision: 650, kb: 'KB9000650', date: '2026-06-25', month: '2026-06', type: 'D' },
        { revision: 610, kb: 'KB9000610', date: '2026-06-12', month: '2026-06', type: 'OOB' },
        { revision: 600, kb: 'KB9000600', date: '2026-06-09', month: '2026-06', type: 'B' },
        { revision: 590, kb: 'KB9000590', date: '2026-06-09', month: '2026-06', type: 'B', hotpatch: true },
        { revision: 500, kb: 'KB9000500', date: '2026-05-12', month: '2026-05', type: 'B' },
        { revision: 400, kb: 'KB9000400', date: '2026-04-14', month: '2026-04', type: 'B' },
      ],
    },
    {
      product: 'Windows 10',
      version: '22H2',
      build: 19045,
      support: { consumer: 'ended', enterprise: 'ended', ltsc: null, iotLtsc: null },
      releases: [
        { revision: 900, kb: 'KB9001900', date: '2026-06-09', month: '2026-06', type: 'B' },
        { revision: 800, kb: 'KB9001800', date: '2025-10-14', month: '2025-10', type: 'B' },
      ],
    },
  ],
};

export const device = (values: Partial<Device>): Device => ({
  id: 'd1',
  entraDeviceId: '',
  name: 'DEMO-1',
  user: 'Demo',
  upn: '',
  company: 'Contoso',
  companySource: 'user',
  manufacturer: 'Fabrikam',
  model: 'Model',
  serialNumber: 'SN-1',
  ownership: 'company',
  osFamily: 'Windows 11',
  featureVersion: '24H2 (Windows 11)',
  build: '26100.600',
  edition: 'enterprise',
  patchLevel: 'current',
  monthsBehind: 0,
  supported: true,
  supportEnd: '2027-10-12',
  patchNote: null,
  patchMonth: '2026-06',
  kb: 'KB9000600',
  kbDate: '2026-06-09',
  latestBuild: '26100.610',
  latestKb: 'KB9000610',
  compliance: 'compliant',
  threat: 'none',
  threatState: 'secured',
  lastSync: '2026-06-29T08:00:00Z',
  daysSinceSync: 1,
  stale: false,
  updateRisk: { score: 0, level: 'low', reasons: [] },
  ...values,
});
