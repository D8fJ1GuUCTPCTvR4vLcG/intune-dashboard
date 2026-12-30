// Synthetic devices with macOS, iOS/iPadOS and Android, and a few that belong to no view. Names and serial numbers are invented.
import type { DataSource } from '../data/source';
import type { AppleCatalog } from '../domain/appleVersions';
import type { RawDevice } from '../domain/types';
import { GraphError, sleep } from '../graph/client';
import { DEMO_MACS, DEMO_MOBILES, demoProductName, demoVersion, failsAtFirst } from './appleDevices';
import { demoList } from './list';
import { random } from './random';

const DAY = 86_400_000;
const LIST_MS = 600;
const RESPONSE_MS = 120;

interface Kind {
  prefix: string;
  /** Devices per 100 Windows devices. */
  share: number;
  systems: string[];
  manufacturers: string[];
  models: string[];
  /** Empty for Apple devices, whose versions come from the release data. */
  versions: string[];
  agents: string[];
  /** Share of personal devices. */
  personal: number;
}

const KINDS: Kind[] = [
  {
    prefix: 'MAC', share: 14, systems: ['macOS'], manufacturers: ['Apple'], models: Object.keys(DEMO_MACS), personal: 0.15,
    versions: [],
    agents: ['mdm', 'mdm', 'mdm', 'intuneClient', 'jamf', 'msSense'],
  },
  {
    prefix: 'IOS', share: 40, systems: ['iOS', 'iOS', 'iOS', 'iPadOS'], manufacturers: ['Apple'], models: Object.keys(DEMO_MOBILES), personal: 0.35,
    versions: [],
    agents: ['mdm', 'mdm', 'mdm', 'mdm', 'unknown'],
  },
  {
    prefix: 'AND', share: 28, systems: ['Android', 'Android', 'Android', 'AndroidEnterprise', 'AndroidForWork'], manufacturers: ['Fabrikam Mobile', 'Northwind Mobile'], models: ['Demo Phone 9', 'Demo Phone 10', 'Demo Tab', 'Demo Scanner'], personal: 0.45,
    versions: ['16.0', '15.0', '14.0', '13.0', '12.0', '11', '10', '9.0'],
    agents: ['mdm', 'mdm', 'googleCloudDevicePolicyController', 'intuneAosp'],
  },
  { prefix: 'LNX', share: 1.2, systems: ['Linux'], manufacturers: ['Contoso Devices'], models: ['Notebook 14'], versions: ['24.04'], agents: ['intuneClient'], personal: 0 },
  { prefix: 'CHR', share: 0.5, systems: ['ChromeOS'], manufacturers: ['Contoso Devices'], models: ['Notebook 11'], versions: ['140'], agents: ['google'], personal: 0 },
];
const COMPLIANCE = ['compliant', 'compliant', 'compliant', 'compliant', 'compliant', 'compliant', 'compliant', 'noncompliant', 'inGracePeriod', 'unknown'];
const FIRST = ['Lena', 'Milo', 'Nora', 'Oskar', 'Paula', 'Quirin', 'Rosa', 'Samuel'];
const LAST = ['Muster', 'Beispiel', 'Demo', 'Probe', 'Test', 'Vorlage'];

/** Uses its own random numbers, so that the Windows devices of the demo stay the same. */
export function createDemoPlatforms(count: number, companyNames: readonly string[], now: number, windows: readonly RawDevice[], loadCatalog: (signal: AbortSignal) => Promise<AppleCatalog>): Pick<DataSource, 'allDevices' | 'appleHardware'> & { companies: Map<string, string> } {
  const next = random(77);
  const pick = <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)] as T;
  const companies = new Map<string, string>();
  /** Position from 0 to 1 that decides about the version of an Apple device. */
  const positions = new Map<string, number>();
  const others = KINDS.flatMap((kind) =>
    Array.from({ length: Math.ceil((count * kind.share) / 100) }, (_, index): RawDevice => {
      const id = `demo-${kind.prefix.toLowerCase()}-${index}`;
      const personal = next() < kind.personal;
      const hasUser = next() < 0.94;
      const [first, last] = [pick(FIRST), pick(LAST)];
      if (hasUser && next() < 0.95) companies.set(id, pick(companyNames));
      const syncAge = next();
      const days = syncAge < 0.88 ? next() * 8 : 15 + next() * 120;
      // Newer versions are more frequent.
      const position = next();
      const isApple = kind.versions.length === 0;
      const version = isApple ? '' : (kind.versions[Math.floor(position ** 1.8 * kind.versions.length)] ?? null);
      const withSerial = !personal || next() < 0.3;
      const device = {
        id,
        userId: hasUser ? id : null,
        deviceName: `${kind.prefix}-${2000 + index}`,
        userDisplayName: hasUser ? `${first} ${last}` : null,
        userPrincipalName: hasUser ? `${first}.${last}@demo.example`.toLowerCase() : null,
        manufacturer: pick(kind.manufacturers),
        model: next() < 0.02 ? '' : pick(kind.models),
        serialNumber: withSerial ? `DEMO${kind.prefix}${String(Math.floor(next() * 1e5)).padStart(5, '0')}` : '',
        managedDeviceOwnerType: next() < 0.02 ? 'unknown' : personal ? 'personal' : 'company',
        operatingSystem: pick(kind.systems),
        osVersion: next() < 0.01 ? null : version,
        complianceState: pick(COMPLIANCE),
        managementAgent: pick(kind.agents),
        deviceCategoryDisplayName: hasUser ? 'Unknown' : 'Kiosk (Demo)',
        lastSyncDateTime: syncAge > 0.985 ? '0001-01-01T00:00:00Z' : new Date(now - days * DAY).toISOString(),
      };
      // Only iPads can report either system.
      if (device.model.startsWith('iPhone')) device.operatingSystem = 'iOS';
      if (isApple && device.osVersion !== null) positions.set(id, position);
      return device;
    }),
  );
  const models = new Map(others.map(({ id, model }) => [id, model ?? '']));
  const asked = new Set<string>();
  let catalog: AppleCatalog | null = null;
  return {
    companies,
    appleHardware: async (deviceId, { signal }) => {
      await sleep(RESPONSE_MS, signal);
      const index = Number(deviceId.replace(/\D/g, ''));
      // The second attempt succeeds, so that a retry can be tried out.
      if (failsAtFirst(index) && !asked.has(deviceId)) {
        asked.add(deviceId);
        throw new GraphError('server', 503, 'demo');
      }
      return { productName: demoProductName(catalog, models.get(deviceId) ?? '', index) };
    },
    allDevices: () => demoList(async (signal) => {
      const [loaded] = await Promise.all([loadCatalog(signal).catch(() => null), sleep(LIST_MS, signal)]);
      signal.throwIfAborted();
      catalog = loaded;
      return [
        ...windows,
        ...others.map((device) => {
          const position = positions.get(device.id);
          return position === undefined ? device : { ...device, osVersion: demoVersion(loaded, device.operatingSystem === 'macOS' ? 'mac' : 'iphone', device.model ?? '', position) };
        }),
      ];
    }),
  };
}
