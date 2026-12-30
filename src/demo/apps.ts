// Synthetic app inventory for the demo mode. Vendors, apps and versions are invented.
import type { ResumableList, DataSource } from '../data/source';
import type { RawApp } from '../domain/apps';
import { GraphError, sleep } from '../graph/client';
import { random } from './random';

interface DemoApp {
  name: string;
  publisher: string | null;
  /** Newest first. */
  versions: (string | null)[];
  /** Share of the devices that have the app. */
  spread: number;
}

const VENDORS = ['Contoso Ltd.', 'Fabrikam, Inc.', 'Northwind Software', 'Tailspin Tools', 'Litware, Inc.', 'Proseware', 'Adventure Works Apps', 'Wingtip Labs'];
const PRODUCTS = ['Reader', 'Backup', 'VPN Client', 'Scanner', 'Notes', 'Planner', 'Chat', 'Updater', 'Archiver', 'Mail', 'Designer', 'Remote Help', 'Print Queue', 'File Sync', 'Password Safe'];

/** Cases that need special treatment. */
const SPECIAL: DemoApp[] = [
  { name: 'Contoso Browser', publisher: 'Contoso Ltd.', versions: ['143.0.10.2', '143.0.9.8', '142.0.31.7', '142.0.12.4', '141.0.55.1', '138.0.2.9', '9.12.4.0'], spread: 0.98 },
  { name: 'Fabrikam Runtime (x64)', publisher: 'Fabrikam, Inc.', versions: ['14.40', '14.38.1', '14.9'], spread: 0.9 },
  { name: 'Fabrikam Runtime (x86)', publisher: 'Fabrikam, Inc.', versions: ['14.40', '14.38.1'], spread: 0.7 },
  { name: 'Litware CAD', publisher: 'Litware, Inc.', versions: ['2026 SP1', '2025 R2', '2024'], spread: 0.12 },
  { name: 'Proseware Editor', publisher: 'Proseware', versions: ['3.2.0-beta', '3.1.4'], spread: 0.2 },
  { name: 'Label Printer Tool', publisher: null, versions: ['1.10', '1.9', '1.2'], spread: 0.15 },
  { name: 'Legacy Inventory Agent', publisher: null, versions: [null], spread: 0.08 },
  { name: 'Northwind Driver Pack', publisher: 'Northwind Software', versions: ['6.4.1', null], spread: 0.45 },
];

function catalog(): DemoApp[] {
  const next = random(7);
  const number = (limit: number) => Math.floor(next() * limit);
  const regular = VENDORS.flatMap((publisher) =>
    PRODUCTS.map((product): DemoApp => {
      const [vendor = ''] = publisher.split(/[ ,]/);
      const major = 1 + number(24);
      const versions = Array.from({ length: 1 + number(5) }, (_, index) => `${major}.${12 - index * 2}.${number(40)}`);
      return { name: `${vendor} ${product}`, publisher, versions, spread: next() ** 2 * 0.8 };
    }),
  );
  return [...SPECIAL, ...regular];
}

const LIST_MS = 300;
const RESPONSE_MS = 30;
/** Repeats every 50 devices. */
const isWithoutApps = (index: number) => index % 50 === 13;
const failsAtFirst = (index: number) => index % 50 === 31;

export function createDemoApps(devices: readonly { id: string; deviceName?: string | null }[]): Pick<DataSource, 'detectedApps' | 'appDevices' | 'deviceApps'> {
  const apps = catalog();
  let inventory: { entries: RawApp[]; perDevice: Map<string, RawApp[]>; perEntry: Map<string, typeof devices[number][]> } | null = null;

  /** Tenant-wide figures and single devices come from the same installations, so they match. */
  const build = () => {
    if (inventory) return inventory;
    const entries = apps.map((app, index) =>
      app.versions.map((version, position): RawApp => ({ id: `demo-app-${index}-${position}`, displayName: app.name, version, publisher: app.publisher, platform: 'windows', deviceCount: 0 })),
    );
    const perDevice = new Map<string, RawApp[]>();
    const perEntry = new Map<string, typeof devices[number][]>();
    devices.forEach((device, index) => {
      const next = random(1000 + index);
      const installed: RawApp[] = [];
      apps.forEach((app, appIndex) => {
        if (isWithoutApps(index) || next() >= app.spread) return;
        const versions = entries[appIndex] ?? [];
        // Most devices have a recent version, and a few keep an older one next to it.
        const position = Math.floor(next() ** 2 * versions.length);
        installed.push(...versions.slice(position, next() < 0.04 ? position + 2 : position + 1));
      });
      perDevice.set(device.id, installed);
      for (const entry of installed) {
        entry.deviceCount = (entry.deviceCount ?? 0) + 1;
        const known = perEntry.get(entry.id);
        if (known) known.push(device);
        else perEntry.set(entry.id, [device]);
      }
    });
    const list = entries.flat().filter((entry) => entry.deviceCount);
    // Intune can count devices that the list of devices does not contain.
    const [first] = list;
    if (first) first.deviceCount = (first.deviceCount ?? 0) + 3;
    const other = ['unknown', 'unknown', 'iOS'].map((platform, index): RawApp => ({ id: `demo-other-${index}`, displayName: `Demo Mobile ${index + 1}`, version: '1.0', publisher: 'Contoso Ltd.', platform, deviceCount: 2 }));
    inventory = { entries: [...list, ...other], perDevice, perEntry };
    return inventory;
  };

  const calls = new Map<string, number>();
  /** Answers in one piece. */
  const list = <T,>(read: (signal: AbortSignal) => Promise<T[]>): ResumableList<T> => {
    let items: T[] = [];
    return {
      get count() {
        return items.length;
      },
      get items() {
        return items;
      },
      load: async ({ signal }) => (items = await read(signal)),
    };
  };
  return {
    detectedApps: () => list(async (signal) => {
      await sleep(LIST_MS, signal);
      return build().entries;
    }),
    appDevices: (entryId) => list(async (signal) => {
      await sleep(LIST_MS, signal);
      return build().perEntry.get(entryId) ?? [];
    }),
    deviceApps: (deviceId) => list(async (signal) => {
      await sleep(RESPONSE_MS, signal);
      if (failsAtFirst(Number(deviceId.replace(/\D/g, '')))) {
        // Every second attempt succeeds, so that a retry can be tried out.
        const call = (calls.get(deviceId) ?? 0) + 1;
        calls.set(deviceId, call);
        if (call % 2 === 1) throw new GraphError('server', 503, 'demo');
      }
      return build().perDevice.get(deviceId) ?? [];
    }),
  };
}
