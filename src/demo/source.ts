// Synthetic data for the demo mode. Companies, users and devices are fictitious; only the Windows
// release catalog is real. Nothing here is used after a real sign-in.
import type { DataSource } from '../data/source';
import { loadReleaseCatalog } from '../data/releases';
import type { RawAlert } from '../domain/alerts';
import { toDevice } from '../domain/devices';
import { createPatchEvaluator } from '../domain/patch';
import { aggregate, localDay, type Snapshot } from '../domain/snapshots';
import type { RawDevice, ReleaseCatalog } from '../domain/types';

const DAY = 86_400_000;
const HISTORY_DAYS = 60;
const TENANT = 'demo';

const COMPANIES = ['Contoso GmbH', 'Fabrikam AG', 'Northwind KG', 'Adventure Works SE'];
const MODELS: [string, string[]][] = [
  ['Contoso Devices', ['Notebook 14', 'Notebook 16', 'Desktop Mini']],
  ['Fabrikam Hardware', ['ProBook X', 'Workstation Z']],
  ['Northwind PC', ['Tablet 12', 'Convertible 13']],
];
const FIRST = ['Anna', 'Ben', 'Clara', 'David', 'Emma', 'Felix', 'Greta', 'Hannes', 'Ida', 'Jonas'];
const LAST = ['Muster', 'Beispiel', 'Demo', 'Probe', 'Test', 'Vorlage'];
const BUILDS = [26200, 26200, 26200, 26100, 26100, 26100, 26300, 22631, 19045];
const COMPLIANCE = ['compliant', 'compliant', 'compliant', 'compliant', 'noncompliant', 'inGracePeriod', 'unknown'];
const THREATS = ['secured', 'secured', 'secured', 'secured', 'secured', 'lowSeverity', 'mediumSeverity', 'highSeverity', 'activated'];
const ALERTS = ['Verdächtiger PowerShell-Aufruf', 'Schadsoftware blockiert', 'Ungewöhnliche Anmeldung', 'Verdächtige Datei erkannt'];

/** Small deterministic generator (mulberry32), so that the demo looks the same on every visit. */
function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}

interface DemoDevice {
  raw: RawDevice;
  build: number;
  lagDays: number;
  sku: number;
}

function osVersionOn(device: DemoDevice, catalog: ReleaseCatalog, day: number): string {
  const limit = localDay(new Date(day - device.lagDays * DAY));
  const releases = catalog.versions.find((version) => version.build === device.build)?.releases ?? [];
  const installed = releases.find((item) => !item.hotpatch && item.type !== 'D' && item.type !== 'C' && item.date <= limit);
  return `10.0.${device.build}.${installed?.revision ?? 1}`;
}

export function createDemoSource(count: number, now = Date.now()): DataSource {
  const next = random(42);
  const pick = <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)] as T;
  const companies = new Map<string, string>();
  const devices = Array.from({ length: count }, (_, index): DemoDevice => {
    const id = `demo-${index}`;
    const [manufacturer, models] = pick(MODELS);
    const first = pick(FIRST);
    const last = pick(LAST);
    if (next() < 0.92) companies.set(id, pick(COMPANIES));
    return {
      build: pick(BUILDS),
      lagDays: next() < 0.75 ? Math.floor(next() * 14) : Math.floor(next() * 150),
      sku: next() < 0.8 ? 4 : 48,
      raw: {
        id,
        azureADDeviceId: id,
        userId: id,
        deviceName: `DEMO-${String(index + 1).padStart(4, '0')}`,
        userDisplayName: `${first} ${last}`,
        userPrincipalName: `${first}.${last}@demo.example`.toLowerCase(),
        manufacturer,
        model: pick(models),
        operatingSystem: 'Windows',
        complianceState: pick(COMPLIANCE),
        partnerReportedThreatState: pick(THREATS),
        deviceCategoryDisplayName: next() < 0.5 ? 'Außendienst (Demo)' : 'Unknown',
        lastSyncDateTime: new Date(now - next() * 10 * DAY).toISOString(),
      },
    };
  });
  const skus = new Map(devices.map((device) => [device.raw.id, device.sku]));
  const alerts = Array.from({ length: Math.min(40, count) }, (_, index): RawAlert => {
    const { raw } = pick(devices);
    return {
      id: `demo-alert-${index}`,
      title: pick(ALERTS),
      severity: pick(['informational', 'low', 'low', 'medium', 'medium', 'high']),
      status: pick(['new', 'inProgress', 'resolved', 'resolved']),
      productName: 'Demo Defender',
      createdDateTime: new Date(now - next() * 60 * DAY).toISOString(),
      evidence: [{ '@odata.type': '#microsoft.graph.security.deviceEvidence', azureAdDeviceId: raw.id, hostName: raw.deviceName ?? null }],
    };
  });

  let catalog: Promise<ReleaseCatalog> | null = null;
  const loadCatalog = (signal: AbortSignal) => {
    catalog ??= loadReleaseCatalog(signal).catch((error: unknown) => {
      catalog = null;
      throw error;
    });
    return catalog;
  };
  let cleared = false;

  return {
    tenantId: TENANT,
    prepare: () => Promise.resolve(),
    isGranted: () => true,
    catalog: loadCatalog,
    tenantName: () => Promise.resolve('Demo-Mandant'),
    devices: async ({ signal }) => {
      const releases = await loadCatalog(signal);
      return devices.map((device) => ({ ...device.raw, osVersion: osVersionOn(device, releases, now) }));
    },
    skus: () => Promise.resolve(skus),
    companies: () => Promise.resolve(companies),
    alerts: () => Promise.resolve({ items: alerts, truncated: false }),
    history: {
      load: async () => {
        if (cleared) return [];
        const releases = await loadCatalog(new AbortController().signal);
        return Array.from({ length: HISTORY_DAYS }, (_, index): Snapshot => {
          const time = now - (HISTORY_DAYS - 1 - index) * DAY;
          const date = localDay(new Date(time));
          const versions = releases.versions.map((version) => ({ ...version, releases: version.releases.filter((item) => item.date <= date) }));
          const evaluate = createPatchEvaluator({ ...releases, versions }, date);
          const rows = devices.map((device) =>
            toDevice({ ...device.raw, osVersion: osVersionOn(device, releases, time) }, evaluate, companies, skus),
          );
          return { tenantId: TENANT, date, rows: aggregate(rows) };
        });
      },
      save: () => Promise.resolve(),
      clear: () => {
        cleared = true;
        return Promise.resolve();
      },
    },
  };
}
