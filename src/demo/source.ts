// Synthetic data for the demo mode. Companies, users and devices are fictitious; only the Windows
// release catalog is real. Nothing here is used after a real sign-in.
import type { DataSource } from '../data/source';
import { loadAppleCatalog } from '../data/appleCatalog';
import { loadReleaseCatalog } from '../data/releases';
import type { RawAlert } from '../domain/alerts';
import { toDevice } from '../domain/devices';
import { createPatchEvaluator } from '../domain/patch';
import { aggregate, localDay, type Snapshot } from '../domain/snapshots';
import { UNKNOWN, type RawDevice, type ReleaseCatalog } from '../domain/types';
import { DEMO_ALERTS } from './alerts';
import { createDemoApps } from './apps';
import { createDemoBiosReader, demoBiosCatalog, demoLenovo, isDemoLenovo } from './bios';
import { createDemoPlatforms } from './platforms';
import { random } from './random';

const DAY = 86_400_000;
const HISTORY_DAYS = 60;
const TENANT = 'demo';

/** Company, prefix of its device names, and relative size. */
const COMPANIES: [string, string, number][] = [
  ['Contoso GmbH', 'CON', 24],
  ['Contoso Retail', 'CRT', 9],
  ['Fabrikam AG', 'FAB', 21],
  ['Fabrikam Services GmbH', 'FSV', 6],
  ['Northwind Handels KG', 'NWT', 16],
  ['Northwind Klinik', 'NWK', 7],
  ['Adventure Works SE', 'ADV', 10],
  ['Tailspin Spielwaren', 'TSP', 7],
];
const SITES = ['BER', 'HAM', 'MUC', 'KOE', 'FRA', 'LEJ'];
const MODELS: [string, string[]][] = [
  ['Contoso Devices', ['Notebook 14', 'Notebook 16', 'Desktop Mini']],
  ['Fabrikam Hardware', ['ProBook X', 'Workstation Z']],
  ['Northwind PC', ['Tablet 12', 'Convertible 13']],
];
const FIRST = ['Anna', 'Ben', 'Clara', 'David', 'Emma', 'Felix', 'Greta', 'Hannes', 'Ida', 'Jonas'];
const LAST = ['Muster', 'Beispiel', 'Demo', 'Probe', 'Test', 'Vorlage'];
/** Build and relative frequency. The first one stands for an Insider build without release data. */
const BUILDS: [number, number][] = [
  [29999, 1],
  [28000, 2],
  [26300, 9],
  [26200, 30],
  [26100, 32],
  [22631, 8],
  [22621, 4],
  [22000, 1],
  [19045, 14],
  [19044, 2],
  [19042, 1],
];
/** Days until a device installs an update: from, to and relative frequency. */
const LAGS: [number, number, number][] = [
  [0, 16, 60],
  [22, 48, 18],
  [50, 76, 7],
  [77, 330, 15],
];
const COMPLIANCE = ['compliant', 'compliant', 'compliant', 'compliant', 'compliant', 'compliant', 'noncompliant', 'inGracePeriod', 'unknown'];
const THREATS = ['secured', 'secured', 'secured', 'secured', 'secured', 'secured', 'lowSeverity', 'mediumSeverity', 'highSeverity', 'activated'];

interface DemoDevice {
  raw: RawDevice;
  build: number;
  lagDays: number;
  sku: number;
}

function osVersionOn(device: DemoDevice, catalog: ReleaseCatalog, day: number): string {
  const limit = localDay(new Date(day - device.lagDays * DAY));
  const releases = catalog.versions.find((version) => version.build === device.build)?.releases ?? [];
  const required = releases.filter((item) => !item.hotpatch && item.type !== 'D' && item.type !== 'C');
  // A version that is younger than the lag starts with its first release.
  const installed = required.find((item) => item.date <= limit) ?? required.at(-1);
  return `10.0.${device.build}.${installed?.revision ?? 1}`;
}

export function createDemoSource(count: number, now = Date.now()): DataSource {
  const next = random(42);
  const pick = <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)] as T;
  const weighted = <T extends readonly [...unknown[], number]>(items: readonly T[]): T => {
    const weight = (item: T) => item.at(-1) as number;
    let rest = next() * items.reduce((sum, item) => sum + weight(item), 0);
    return items.find((item) => (rest -= weight(item)) < 0) ?? (items[0] as T);
  };
  const companies = new Map<string, string>();
  const devices = Array.from({ length: count }, (_, index): DemoDevice => {
    const id = `demo-${index}`;
    const [company, prefix] = weighted(COMPANIES);
    const [manufacturer, models] = pick(MODELS);
    const first = pick(FIRST);
    const last = pick(LAST);
    const hasUser = next() < 0.95;
    if (hasUser && next() < 0.97) companies.set(id, company);
    const [from, to] = weighted(LAGS);
    const syncAge = next();
    const daysSinceSync = syncAge < 0.92 ? next() * 6 : 15 + next() * 60;
    return {
      build: weighted(BUILDS)[0],
      lagDays: from + Math.floor(next() * (to - from)),
      sku: next() < 0.2 ? 48 : 4,
      raw: {
        id,
        azureADDeviceId: id,
        userId: hasUser ? id : null,
        deviceName: `${prefix}-${pick(SITES)}-${1000 + index}`,
        userDisplayName: hasUser ? `${first} ${last}` : null,
        userPrincipalName: hasUser ? `${first}.${last}@demo.example`.toLowerCase() : null,
        manufacturer,
        model: pick(models),
        ...(isDemoLenovo(index) ? demoLenovo(index) : {}),
        serialNumber: `DEMO${String(Math.floor(next() * 1e7)).padStart(7, '0')}`,
        managedDeviceOwnerType: next() < 0.93 ? 'company' : 'personal',
        operatingSystem: 'Windows',
        complianceState: pick(COMPLIANCE),
        partnerReportedThreatState: pick(THREATS),
        deviceCategoryDisplayName: hasUser ? 'Unknown' : 'Kiosk (Demo)',
        lastSyncDateTime: syncAge > 0.995 ? '0001-01-01T00:00:00Z' : new Date(now - daysSinceSync * DAY).toISOString(),
      },
    };
  });
  const skus = new Map(devices.map((device) => [device.raw.id, device.sku]));
  const alerts = Array.from({ length: Math.min(40, count) }, (_, index): RawAlert => {
    const { raw } = pick(devices);
    return {
      id: `demo-alert-${index}`,
      title: pick(DEMO_ALERTS),
      severity: pick(['informational', 'low', 'low', 'medium', 'medium', 'high']),
      status: pick(['new', 'inProgress', 'resolved', 'resolved']),
      productName: 'Demo Defender',
      createdDateTime: new Date(now - next() * 60 * DAY).toISOString(),
      evidence: [{ '@odata.type': '#microsoft.graph.security.deviceEvidence', azureAdDeviceId: raw.id, hostName: raw.deviceName ?? null }],
    };
  });

  const platforms = createDemoPlatforms(count, COMPANIES.map(([name]) => name), now, devices.map((device) => device.raw), loadAppleCatalog);
  let catalog: Promise<ReleaseCatalog> | null = null;
  const loadCatalog = (signal: AbortSignal) => {
    catalog ??= loadReleaseCatalog(signal).catch((error: unknown) => {
      catalog = null;
      throw error;
    });
    return catalog;
  };
  let cleared = false;
  const readBios = createDemoBiosReader();

  return {
    tenantId: TENANT,
    prepare: () => Promise.resolve(),
    isGranted: () => true,
    catalog: loadCatalog,
    tenantName: () => Promise.resolve('Contoso (Demo)'),
    devices: async ({ signal }) => {
      const releases = await loadCatalog(signal);
      return devices.map((device) => ({ ...device.raw, osVersion: osVersionOn(device, releases, now) }));
    },
    skus: () => Promise.resolve(skus),
    allDevices: platforms.allDevices,
    companies: () => Promise.resolve(new Map([...companies, ...platforms.companies])),
    alerts: () => Promise.resolve({ items: alerts, truncated: false }),
    biosCatalog: () => Promise.resolve(demoBiosCatalog(now)),
    appleCatalog: loadAppleCatalog,
    biosVersion: (deviceId, { signal }) => readBios(deviceId, signal),
    appleHardware: () => Promise.resolve({ productName: UNKNOWN }),
    ...createDemoApps(devices.map((device) => device.raw)),
    history: {
      load: async () => {
        if (cleared) return [];
        const releases = await loadCatalog(new AbortController().signal);
        const history: Snapshot[] = [];
        for (let index = 0; index < HISTORY_DAYS; index += 1) {
          // Lets the browser draw and react between two days, which matters with thousands of devices.
          await new Promise((resolve) => setTimeout(resolve));
          const time = now - (HISTORY_DAYS - 1 - index) * DAY;
          const date = localDay(new Date(time));
          const context = { evaluate: createPatchEvaluator(releases, date), releasesKnown: true, companies, skus, now: time };
          // Every device keeps its sync age, so that the share of stale devices stays plausible.
          const shift = (sync: string | null | undefined) => (sync ? new Date(Math.max(0, Date.parse(sync) - (now - time))).toISOString() : null);
          const rows = devices.map((device) =>
            toDevice({ ...device.raw, osVersion: osVersionOn(device, releases, time), lastSyncDateTime: shift(device.raw.lastSyncDateTime) }, context),
          );
          history.push({ tenantId: TENANT, date, format: 2, rows: aggregate(rows) });
        }
        return history;
      },
      save: () => Promise.resolve(),
      clear: () => {
        cleared = true;
        return Promise.resolve();
      },
    },
  };
}
