// Filters, sorting and options of the BIOS view.
import { biosName, type BiosSeverity, type BiosStatus, type DeviceBios } from './bios';
import type { Device } from './types';
import { BIOS_KEYS, countValues, filterDevices, listMatcher, sortItems, type BiosKey, type BiosSortKey, type Compare, type SeverityKey, type ViewState } from './view';

export const NO_MACHINE_TYPE = 'none';

const SEVERITIES: Record<BiosSeverity, SeverityKey> = { 1: 'critical', 2: 'recommended', 3: 'optional' };
/** Null without a latest version, "unknown" if Lenovo states none for it. */
export const severityOf = ({ latest }: Pick<DeviceBios, 'latest'>): SeverityKey | null => latest && (latest.severity ? SEVERITIES[latest.severity] : 'unknown');

const VALUE: Record<BiosKey, (item: DeviceBios) => string | undefined> = {
  bios: (item) => item.status ?? undefined,
  severity: (item) => severityOf(item) ?? undefined,
  machine: (item) => item.machineType ?? NO_MACHINE_TYPE,
};

const matchesBios = (state: ViewState) => listMatcher(BIOS_KEYS, VALUE, state);

/** Devices that match the BIOS filters only, for the options of the other filters. */
export const biosMatches = (items: readonly DeviceBios[], state: ViewState): Device[] => items.filter(matchesBios(state)).map((item) => item.device);

/** Applies the filters of all views and the BIOS filters. */
export function filterBios(items: readonly DeviceBios[], state: ViewState): DeviceBios[] {
  const matching = new Set<Device>(filterDevices(items.map((item) => item.device), state));
  return items.filter((item) => matching.has(item.device)).filter(matchesBios(state));
}

/** Options of a BIOS filter with counts that respect all other filters. */
export const biosOptions = (items: readonly DeviceBios[], state: ViewState, key: BiosKey, compare: Compare): [string, number][] =>
  countValues(filterBios(items, { ...state, [key]: [] }).flatMap((item) => VALUE[key](item) ?? []), state[key], key, compare);

const STATUS_RANK: Record<BiosStatus, number> = { outdated: 0, incomparable: 10, noData: 20, notInCatalog: 30, failed: 40, current: 60 };
const PENDING_RANK = 50;

/** Outdated devices first, the most severe update on top. */
const rank = ({ status, latest }: DeviceBios) => (status === null ? PENDING_RANK : STATUS_RANK[status] + (status === 'outdated' ? (latest?.severity ?? 4) : 0));

const SORT_VALUE: Record<BiosSortKey, (item: DeviceBios) => string | number | null> = {
  name: ({ device }) => device.name || null,
  company: ({ device }) => device.company || null,
  user: ({ device }) => device.user || device.upn || null,
  model: (item) => (item.modelName ?? item.device.model) || null,
  machine: (item) => item.machineType,
  serial: ({ device }) => device.serialNumber || null,
  installed: (item) => item.installed,
  latest: (item) => item.latest && biosName(item.latest),
  released: (item) => (item.latest?.date ? Date.parse(item.latest.date) : null),
  severity: (item) => item.latest?.severity ?? null,
  bios: rank,
  sync: ({ device }) => (device.lastSync === null ? null : Date.parse(device.lastSync)),
};

export const sortBios = (items: readonly DeviceBios[], { sort, descending }: Pick<ViewState, 'sort' | 'descending'>, compare: Compare): DeviceBios[] =>
  sortItems(items, SORT_VALUE[sort as BiosSortKey], descending, (item) => item.device.name, compare);
