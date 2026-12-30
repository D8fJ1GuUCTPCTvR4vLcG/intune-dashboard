// Synthetic devices with macOS, iOS/iPadOS and Android, and a few that belong to no view. Names, models and serial numbers are invented.
import type { DataSource } from '../data/source';
import type { RawDevice } from '../domain/types';
import { sleep } from '../graph/client';
import { demoList } from './list';
import { random } from './random';

const DAY = 86_400_000;
const LIST_MS = 600;

interface Kind {
  prefix: string;
  /** Devices per 100 Windows devices. */
  share: number;
  systems: string[];
  manufacturers: string[];
  models: string[];
  versions: string[];
  agents: string[];
  /** Share of personal devices. */
  personal: number;
}

const KINDS: Kind[] = [
  {
    prefix: 'MAC', share: 14, systems: ['macOS'], manufacturers: ['Apple'], models: ['Demo MacBook 14', 'Demo MacBook 16', 'Demo iMac'], personal: 0.15,
    versions: ['26.2 (25C1)', '26.1 (25B1)', '26.0.1 (25A2)', '15.10 (24H1)', '15.7.2 (24G3)', '15.2 (24C1)', '14.8 (23J1)', '13.7.8 (22H7)'],
    agents: ['mdm', 'mdm', 'mdm', 'intuneClient', 'jamf', 'msSense'],
  },
  {
    prefix: 'IOS', share: 40, systems: ['iOS', 'iOS', 'iOS', 'iPadOS'], manufacturers: ['Apple'], models: ['Demo iPhone A', 'Demo iPhone B', 'Demo iPad 11', 'Demo iPad 13'], personal: 0.35,
    versions: ['26.2', '26.1', '26.0', '18.10', '18.7.2', '18.6', '18.2', '17.7.10', '17.7.9', '16.7.12', '16.7.2', '15.8.5', '15.8.4', '12.5.7'],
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
export function createDemoPlatforms(count: number, companyNames: readonly string[], now: number, windows: readonly RawDevice[]): Pick<DataSource, 'allDevices'> & { companies: Map<string, string> } {
  const next = random(77);
  const pick = <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)] as T;
  const companies = new Map<string, string>();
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
      const version = kind.versions[Math.floor(next() ** 1.8 * kind.versions.length)] ?? null;
      const withSerial = !personal || next() < 0.3;
      return {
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
    }),
  );
  return {
    companies,
    allDevices: () => demoList(async (signal) => {
      await sleep(LIST_MS, signal);
      return [...windows, ...others];
    }),
  };
}
