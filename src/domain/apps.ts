// Installed apps as Intune lists them under "Discovered apps": grouping, versions and figures.
import { UNKNOWN } from './types';

/** Entry of Intune. There is one for each version of an app. */
export interface RawApp {
  id: string;
  displayName?: string | null;
  version?: string | null;
  publisher?: string | null;
  platform?: string | null;
  deviceCount?: number | null;
}

/** App on a single device. Missing values are UNKNOWN. */
export interface InstalledApp {
  name: string;
  version: string;
  publisher: string;
}

export interface AppVersion {
  /** UNKNOWN if Intune states none. */
  version: string;
  /** Devices with this version: as counted by Intune for the tenant, or the evaluated ones. */
  installations: number;
  /** Entries of Intune, only in tenant-wide figures. */
  entryIds: string[];
  /** Evaluated devices, only in figures of a selection. */
  deviceIds: string[];
}

export interface App {
  key: string;
  name: string;
  publisher: string;
  /** Newest first. Versions that cannot be compared and a missing version come last. */
  versions: AppVersion[];
  /** Number of different versions, without a missing one. */
  versionCount: number;
  /** A device with two versions counts twice. */
  installations: number;
  /** Each device counts once. Only known for a selection, because Intune only counts per version. */
  devices: number | null;
  /** Newest version among the detected ones, or null if it cannot be determined. */
  newest: string | null;
  newestInstallations: number;
}

const clean = (value: string | null | undefined) => value?.trim() ?? UNKNOWN;
export const toInstalledApp = ({ displayName, version, publisher }: RawApp): InstalledApp => ({ name: clean(displayName), version: clean(version), publisher: clean(publisher) });

const NUMERIC = /^\d+(\.\d+)*$/;
/** Without leading zeros the longer number is the greater one, however many digits it has. */
const compareNumbers = (a: string, b: string) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0);
const partsOf = (version: string) => version.split('.').map((part) => part.replace(/^0+(?=\d)/, ''));

/** Compares part by part, so that 1.10 is newer than 1.9. Null if one of them is more than numbers and dots. */
export function compareVersions(a: string, b: string): number | null {
  if (!NUMERIC.test(a) || !NUMERIC.test(b)) return null;
  const [left, right] = [partsOf(a), partsOf(b)];
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const order = compareNumbers(left[index] ?? '0', right[index] ?? '0');
    if (order !== 0) return order;
  }
  return 0;
}

function newestFirst(a: AppVersion, b: AppVersion): number {
  const rank = ({ version }: AppVersion) => (version === UNKNOWN ? 2 : NUMERIC.test(version) ? 0 : 1);
  return rank(a) - rank(b) || (compareVersions(b.version, a.version) ?? 0) || b.installations - a.installations || (a.version < b.version ? -1 : 1);
}

interface Group {
  key: string;
  name: string;
  publisher: string;
  versions: Map<string, AppVersion>;
  devices: number;
  lastDevice: string | null;
}

/** Upper and lower case and surrounding spaces make no difference. Similar names stay separate. */
function createGroups() {
  const groups = new Map<string, Group>();
  const publishers = new Map<string, string>();
  return {
    find({ name, version, publisher }: InstalledApp): { group: Group; entry: AppVersion } {
      const publisherKey = publisher.toLowerCase();
      const key = `${name.toLowerCase()}\n${publisherKey}`;
      let group = groups.get(key);
      if (!group) {
        // One spelling per publisher, so that it appears once in the filter.
        if (!publishers.has(publisherKey)) publishers.set(publisherKey, publisher);
        group = { key, name, publisher: publishers.get(publisherKey) ?? publisher, versions: new Map(), devices: 0, lastDevice: null };
        groups.set(key, group);
      }
      const versionKey = version.toLowerCase();
      let entry = group.versions.get(versionKey);
      if (!entry) {
        entry = { version, installations: 0, entryIds: [], deviceIds: [] };
        group.versions.set(versionKey, entry);
      }
      return { group, entry };
    },
    finish: (countsDevices: boolean): App[] =>
      [...groups.values()].map(({ key, name, publisher, versions, devices }) => {
        const sorted = [...versions.values()].sort(newestFirst);
        const known = sorted.filter(({ version }) => version !== UNKNOWN);
        const [first] = known;
        const comparable = known.length === 1 || known.every(({ version }) => NUMERIC.test(version));
        const newest = first && comparable ? first.version : null;
        // "1.0" and "1.0.0" are the same version.
        const same = newest === null ? [] : known.filter(({ version }) => version === newest || compareVersions(version, newest) === 0);
        const sum = (items: readonly AppVersion[]) => items.reduce((total, item) => total + item.installations, 0);
        return { key, name, publisher, versions: sorted, versionCount: known.length, installations: sum(sorted), devices: countsDevices ? devices : null, newest, newestInstallations: sum(same) };
      }),
  };
}

export interface TenantApps {
  apps: App[];
  /** Entries without a known platform. They are not part of the apps. */
  unknownPlatform: number;
}

const NO_PLATFORM = new Set(['', 'unknown', 'unknownfuturevalue']);

/** Windows apps of the whole tenant. */
export function groupTenantApps(entries: readonly RawApp[]): TenantApps {
  const groups = createGroups();
  let unknownPlatform = 0;
  for (const raw of entries) {
    const platform = clean(raw.platform).toLowerCase();
    if (NO_PLATFORM.has(platform)) unknownPlatform += 1;
    if (platform !== 'windows') continue;
    const { entry } = groups.find(toInstalledApp(raw));
    entry.installations += raw.deviceCount ?? 0;
    entry.entryIds.push(raw.id);
  }
  return { apps: groups.finish(false), unknownPlatform };
}

/** Apps of the given devices. Equal apps should be the same object, which makes this much faster. */
export function groupDeviceApps(devices: Iterable<readonly [string, readonly InstalledApp[]]>): App[] {
  const groups = createGroups();
  const found = new Map<InstalledApp, ReturnType<typeof groups.find>>();
  for (const [deviceId, installed] of devices) {
    for (const app of installed) {
      let target = found.get(app);
      if (!target) {
        target = groups.find(app);
        found.set(app, target);
      }
      const { group, entry } = target;
      if (group.lastDevice !== deviceId) {
        group.lastDevice = deviceId;
        group.devices += 1;
      }
      // Intune can list the same version twice, for example for two architectures.
      if (entry.deviceIds.at(-1) !== deviceId) {
        entry.deviceIds.push(deviceId);
        entry.installations += 1;
      }
    }
  }
  return groups.finish(true);
}

/** Lets devices share equal apps, because thousands of devices have mostly the same ones. */
export function createAppPool() {
  const pool = new Map<string, InstalledApp>();
  return (entries: readonly RawApp[]): InstalledApp[] => {
    const apps = entries.map((raw) => {
      const app = toInstalledApp(raw);
      const key = `${app.name}\n${app.version}\n${app.publisher}`;
      const known = pool.get(key);
      if (known) return known;
      pool.set(key, app);
      return app;
    });
    return [...new Set(apps)];
  };
}

export interface AppKpis {
  apps: number;
  versions: number;
  /** Apps with at least one entry that states no version. */
  withoutVersion: number;
  several: number;
  publishers: number;
  withoutPublisher: number;
}

export function appKpis(apps: readonly App[]): AppKpis {
  const count = (matches: (app: App) => boolean) => apps.filter(matches).length;
  return {
    apps: apps.length,
    versions: apps.reduce((sum, app) => sum + app.versionCount, 0),
    withoutVersion: count((app) => app.versions.length > app.versionCount),
    several: count((app) => app.versionCount > 1),
    publishers: new Set(apps.flatMap(({ publisher }) => publisher || [])).size,
    withoutPublisher: count((app) => app.publisher === UNKNOWN),
  };
}
