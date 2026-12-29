// BIOS status of Lenovo devices: compares the version that Intune reports with Lenovo's public catalogs.
import { compareBios, parseBiosId } from '../../scripts/lib/bios-id.mjs';
import type { Device } from './types';

/** 1 = critical, 2 = recommended, 3 = optional, as defined by Lenovo. */
export type BiosSeverity = 1 | 2 | 3;

export interface BiosRelease {
  /** For example "N3AET93" or "M1XKT63A". Null if Lenovo only publishes a version number. */
  id: string | null;
  /** First four characters of the ID. Versions are only comparable within a family. */
  family: string;
  code: string | null;
  /** For example "1.58". */
  number: string | null;
  /** Release date, YYYY-MM-DD. */
  date: string | null;
  /** Null if Lenovo states no severity for exactly this version. */
  severity: BiosSeverity | null;
}

export interface BiosCatalog {
  generatedAt: string;
  sources: string[];
  releases: BiosRelease[];
  /** Newest release per BIOS family of each machine type, as indexes into `releases`. */
  types: Record<string, { model: string; bios: number[] }>;
}

export const BIOS_STATUSES = ['current', 'outdated', 'incomparable', 'notInCatalog', 'noData', 'failed'] as const;
export type BiosStatus = (typeof BIOS_STATUSES)[number];
/** Statuses that count for the share of up-to-date devices. */
export const ASSESSABLE: readonly BiosStatus[] = ['current', 'outdated'];
export const NOT_ASSESSABLE = BIOS_STATUSES.filter((status) => !ASSESSABLE.includes(status));

/** Answer of Intune for one device. */
export type BiosReading = { version: string | null } | 'failed';

export interface DeviceBios {
  device: Device;
  machineType: string | null;
  /** Model name of the catalog. */
  modelName: string | null;
  installed: string | null;
  latest: BiosRelease | null;
  /** Null while the device is being checked, or without catalog. */
  status: BiosStatus | null;
  /** Intune has not answered yet. */
  pending: boolean;
  note: string;
}

/** Lenovo clients. ThinkSystem servers have no machine type in their model and other firmware. */
export const isLenovo = ({ manufacturer, model }: Pick<Device, 'manufacturer' | 'model'>): boolean =>
  manufacturer.toLowerCase() === 'lenovo' && !model.toLowerCase().includes('thinksystem');

/**
 * The model is the machine type, usually with the rest of the model number: "21HH0013GE" or "82QT".
 * Product names such as "ThinkPad X1" are not assignable.
 */
export const machineTypeOf = (model: string): string | null => /^(\d[0-9A-Z]{3}|F0[0-9A-Z]{2})[0-9A-Z]{0,8}$/.exec(model.trim().toUpperCase())?.[1] ?? null;

export interface InstalledBios {
  family: string | null;
  code: string | null;
  number: string | null;
}

const NUMBER = /^\d+(?:\.\d+)+$/;

/** Reads "N3AET93W (1.58 )", "M1XKT63A_1.0.0.3F" or "1.27". Null for any other format. */
export function parseInstalled(text: string): InstalledBios | null {
  const value = text.trim();
  if (NUMBER.test(value)) return { family: null, code: null, number: value };
  const [, name = '', inBrackets = ''] = /^([0-9A-Za-z]+)(?:\s*\(\s*([^)]*?)\s*\)|_\S*)?$/.exec(value) ?? [];
  const id = parseBiosId(name);
  return id && { family: id.family, code: id.code, number: NUMBER.test(inBrackets) ? inBrackets : null };
}

type Comparison = Pick<DeviceBios, 'latest' | 'status' | 'note'>;

const newest = (releases: readonly BiosRelease[]): BiosRelease | null =>
  releases.reduce<BiosRelease | null>((best, item) => (best === null || (item.date ?? '') > (best.date ?? '') ? item : best), null);

/** Compares only within one BIOS family. "Outdated" needs proof that the installed version is older. */
export function compareInstalled(text: string, releases: readonly BiosRelease[]): Comparison {
  const incomparable = (latest: BiosRelease | null, note: string): Comparison => ({ latest, status: 'incomparable', note });
  const installed = parseInstalled(text);
  if (!installed) return incomparable(newest(releases), 'Das Format der installierten Version ist unbekannt.');
  const latest = installed.family ? releases.find((item) => item.family === installed.family) : releases.length === 1 ? releases[0] : undefined;
  if (!latest) {
    return incomparable(
      newest(releases),
      installed.family
        ? `Der Lenovo-Katalog enthält für diesen Maschinentyp keine Version der BIOS-Familie ${installed.family}.`
        : 'Für diesen Maschinentyp gibt es mehrere BIOS-Familien. Ohne BIOS-ID ist nicht erkennbar, welche installiert ist.',
    );
  }
  const order = compareBios(installed, latest);
  if (order === null) return incomparable(latest, 'Die installierte und die neueste Version haben unterschiedliche Formate.');
  if (order > 0) return { latest, status: 'current', note: 'Die installierte Version ist neuer als der Lenovo-Katalog.' };
  return { latest, status: order === 0 ? 'current' : 'outdated', note: '' };
}

export function assessBios(device: Device, reading: BiosReading | undefined, catalog: BiosCatalog | null): DeviceBios {
  const machineType = machineTypeOf(device.model);
  const entry = machineType === null ? undefined : catalog?.types[machineType];
  const releases = entry?.bios.flatMap((index) => catalog?.releases[index] ?? []) ?? [];
  const installed = (typeof reading === 'object' && reading.version?.trim()) || null;
  const base = { device, machineType, modelName: entry?.model ?? null, installed, latest: newest(releases), pending: reading === undefined, note: '' };
  if (reading === undefined) return { ...base, status: null };
  if (reading === 'failed') return { ...base, status: 'failed', note: 'Intune hat die BIOS-Version dieses Geräts nicht geliefert.' };
  if (!catalog) return { ...base, status: null };
  if (releases.length === 0) {
    const note = machineType ? `Lenovo veröffentlicht für den Maschinentyp ${machineType} keine BIOS-Daten in den ausgewerteten Katalogen.` : 'Aus dem Modell in Intune lässt sich kein Lenovo-Maschinentyp ableiten.';
    return { ...base, status: 'notInCatalog', note };
  }
  if (!installed) return { ...base, status: 'noData', note: 'Intune kennt die BIOS-Version dieses Geräts nicht.' };
  return { ...base, ...compareInstalled(installed, releases) };
}

/** "1.58 (N3AET93)", or only the part that Lenovo publishes. */
export const biosName = ({ id, number }: BiosRelease): string => (id && number ? `${number} (${id})` : (id ?? number ?? '–'));

/** Whole days since the release, counted by calendar day. */
export const ageInDays = (date: string | null, today: string): number | null =>
  date === null ? null : Math.max(0, Math.round((Date.parse(today) - Date.parse(date)) / 86_400_000));

export interface BiosKpis {
  total: number;
  checked: number;
  assessable: number;
  outdatedCritical: number;
  notAssessable: number;
  status: Record<BiosStatus, number>;
}

export function biosKpis(items: readonly DeviceBios[]): BiosKpis {
  const status = Object.fromEntries(BIOS_STATUSES.map((key) => [key, 0])) as Record<BiosStatus, number>;
  let outdatedCritical = 0;
  let checked = 0;
  for (const item of items) {
    if (!item.pending) checked += 1;
    if (item.status) status[item.status] += 1;
    if (item.status === 'outdated' && item.latest?.severity === 1) outdatedCritical += 1;
  }
  const sum = (keys: readonly BiosStatus[]) => keys.reduce((total, key) => total + status[key], 0);
  return { total: items.length, checked, assessable: sum(ASSESSABLE), outdatedCritical, notAssessable: sum(NOT_ASSESSABLE), status };
}

export interface ModelBios {
  key: string;
  machineType: string;
  modelName: string;
  latest: BiosRelease;
  devices: number;
  outdated: number;
}

/** One row per machine type and BIOS family in use. Devices without a usable version join the first one. */
export function biosByModel(items: readonly DeviceBios[]): ModelBios[] {
  const rows = new Map<string, ModelBios>();
  const rowOf = ({ machineType, modelName, latest }: DeviceBios) => {
    if (!machineType || !latest) return undefined;
    const key = `${machineType}:${latest.family}`;
    let row = rows.get(key);
    if (!row) rows.set(key, (row = { key, machineType, modelName: modelName ?? '', latest, devices: 0, outdated: 0 }));
    return row;
  };
  const compared = (item: DeviceBios) => item.status !== null && ASSESSABLE.includes(item.status);
  for (const item of items.filter(compared)) {
    const row = rowOf(item);
    if (!row) continue;
    row.devices += 1;
    if (item.status === 'outdated') row.outdated += 1;
  }
  const first = new Map([...rows.values()].reverse().map((row) => [row.machineType, row]));
  for (const item of items.filter((other) => !compared(other))) {
    const row = first.get(item.machineType ?? '') ?? rowOf(item);
    if (row) row.devices += 1;
  }
  return [...rows.values()].sort((a, b) => (b.latest.date ?? '').localeCompare(a.latest.date ?? '') || a.machineType.localeCompare(b.machineType));
}

export const RELEASE_AGES = [7, 30, 90, 180] as const;

/** Number of machine types whose latest BIOS is at most this many days old. */
export const recentReleases = (rows: readonly ModelBios[], today: string): { days: number; types: number }[] =>
  RELEASE_AGES.map((days) => ({
    days,
    types: new Set(rows.filter((row) => (ageInDays(row.latest.date, today) ?? Infinity) <= days).map((row) => row.machineType)).size,
  }));

/** Page of the machine type on Lenovo's support site. */
export const lenovoSupportUrl = (machineType: string): string => `https://pcsupport.lenovo.com/products/${encodeURIComponent(machineType)}/downloads/driver-list`;
