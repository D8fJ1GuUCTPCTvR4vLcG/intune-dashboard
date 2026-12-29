// State of the page: view, filters, search, sorting and paging. It lives in the URL fragment, which
// browsers never send to the web server.
import { BIOS_STATUSES } from './bios';
import { matchesSearch, parseSearch } from './search';
import { PATCH_LEVELS, THREAT_LEVELS, UNKNOWN, UPDATE_RISK_LEVELS, type Device } from './types';

/** Filters that a stored snapshot can answer as well. */
export const SNAPSHOT_KEYS = ['company', 'version', 'build', 'manufacturer'] as const;
export type SnapshotKey = (typeof SNAPSHOT_KEYS)[number];
export const LIST_KEYS = [...SNAPSHOT_KEYS, 'os', 'status', 'month', 'risk', 'threat'] as const;
export type ListKey = (typeof LIST_KEYS)[number];
/** Filters of the BIOS view only, because the other views must not wait for BIOS data. */
export const BIOS_KEYS = ['bios', 'severity', 'machine'] as const;
export type BiosKey = (typeof BIOS_KEYS)[number];
/** Filters of the apps view only. */
export const APP_KEYS = ['publisher'] as const;
export type AppKey = (typeof APP_KEYS)[number];
export const FILTER_KEYS = [...LIST_KEYS, ...BIOS_KEYS, ...APP_KEYS] as const;
export type FilterKey = (typeof FILTER_KEYS)[number];

export const SEVERITY_KEYS = ['critical', 'recommended', 'optional', 'unknown'] as const;
export type SeverityKey = (typeof SEVERITY_KEYS)[number];

export const SORT_KEYS = ['name', 'company', 'user', 'build', 'months', 'sync', 'compliance', 'risk'] as const;
export type SortKey = (typeof SORT_KEYS)[number];
export const BIOS_SORT_KEYS = ['name', 'company', 'user', 'model', 'machine', 'serial', 'installed', 'latest', 'released', 'severity', 'bios', 'sync'] as const;
export type BiosSortKey = (typeof BIOS_SORT_KEYS)[number];
export const APP_SORT_KEYS = ['app', 'publisher', 'versions', 'newest', 'share', 'installations'] as const;
export type AppSortKey = (typeof APP_SORT_KEYS)[number];
export const PAGE_SIZES = [25, 50, 100, 250] as const;

export interface ViewState extends Record<FilterKey, string[]> {
  q: string;
  sync: 'any' | 'stale' | 'active';
  unsupported: boolean;
  /** Search for apps. "q" searches devices. */
  app: string;
  /** Only apps with several versions. */
  several: boolean;
  sort: SortKey | BiosSortKey | AppSortKey;
  descending: boolean;
  page: number;
  size: number;
}

export const VIEWS = ['overview', 'patches', 'bios', 'apps', 'alerts', 'permissions'] as const;
export type View = (typeof VIEWS)[number];

export interface Route {
  view: View;
  /** Element to scroll to, for links of earlier versions that pointed to a separate view. */
  section: string | null;
  state: ViewState;
}

const MOVED: Record<string, [View, string]> = {
  devices: ['overview', 'devices'],
  trend: ['overview', 'trend'],
  risk: ['alerts', 'threats'],
};

const NO_LISTS = { version: [], build: [], manufacturer: [], os: [], status: [], month: [], risk: [], threat: [], bios: [], severity: [], machine: [] };

/** Filters that a click on a tile, chart or alert sets. Company, search, sorting and paging stay. */
export const noDrillDown = () => ({ ...NO_LISTS, sync: 'any', unsupported: false }) satisfies Partial<ViewState>;

/** Everything that restricts the devices. */
export const noDeviceFilters = () => ({ ...noDrillDown(), company: [], q: '' }) satisfies Partial<ViewState>;
/** Everything that restricts the apps. */
export const noAppFilters = () => ({ publisher: [], app: '', several: false }) satisfies Partial<ViewState>;
/** Everything that "reset filters" clears. */
export const noFilters = () => ({ ...noDeviceFilters(), ...noAppFilters() }) satisfies Partial<ViewState>;

/** Views with the same table keep its order and page. */
export const tableOf = (view: View): 'devices' | 'bios' | 'apps' => (view === 'bios' || view === 'apps' ? view : 'devices');

const DEFAULT_SORT = {
  devices: { sort: 'risk', descending: true },
  bios: { sort: 'bios', descending: false },
  apps: { sort: 'installations', descending: true },
} as const;

export const defaultState = (view: View = 'overview'): ViewState => ({
  ...noFilters(),
  ...DEFAULT_SORT[tableOf(view)],
  page: 1,
  size: 50,
});

const TABLE_KEYS: Record<ReturnType<typeof tableOf>, { sort: readonly ViewState['sort'][]; filters: readonly FilterKey[] }> = {
  devices: { sort: SORT_KEYS, filters: LIST_KEYS },
  bios: { sort: BIOS_SORT_KEYS, filters: [...LIST_KEYS, ...BIOS_KEYS] },
  apps: { sort: APP_SORT_KEYS, filters: [...LIST_KEYS, ...APP_KEYS] },
};
const sortKeysOf = (view: View) => TABLE_KEYS[tableOf(view)].sort;
const filterKeysOf = (view: View) => TABLE_KEYS[tableOf(view)].filters;

/** Whether the devices are restricted. */
export const isFiltered = (state: ViewState): boolean =>
  [...LIST_KEYS, ...BIOS_KEYS].some((key) => state[key].length > 0) || state.q.trim() !== '' || state.sync !== 'any' || state.unsupported;
export const filtersApps = (state: ViewState): boolean => state.publisher.length > 0 || state.app.trim() !== '' || state.several;

export const toggle = (list: readonly string[], value: string): string[] =>
  list.includes(value) ? list.filter((item) => item !== value) : [...list, value];

const CAN_BE_UNKNOWN: readonly FilterKey[] = [...SNAPSHOT_KEYS, ...APP_KEYS];

const ALLOWED: Partial<Record<FilterKey, readonly string[]>> = {
  status: PATCH_LEVELS,
  risk: UPDATE_RISK_LEVELS,
  threat: THREAT_LEVELS,
  bios: BIOS_STATUSES,
  severity: SEVERITY_KEYS,
};

/** Values that older versions wrote in German. Their links and stored snapshots still have to work. */
const LEGACY_UNKNOWN = 'Unbekannt';
const LEGACY_VALUES: Partial<Record<FilterKey, Record<string, string>>> = {
  company: { [LEGACY_UNKNOWN]: UNKNOWN },
  version: { [LEGACY_UNKNOWN]: UNKNOWN },
  build: { [LEGACY_UNKNOWN]: UNKNOWN },
  manufacturer: { [LEGACY_UNKNOWN]: UNKNOWN },
  os: { Andere: 'other' },
};
/** Marks a link whose values are not legacy values, for example of a company that is really called "Unbekannt". */
const FORMAT_KEY = 'v';
const FORMAT = '2';

/** Translates one value of an older version. */
export const fromLegacy = (key: FilterKey, value: string): string => LEGACY_VALUES[key]?.[value] ?? value;

export function parseHash(hash: string): Route {
  const [path = '', query = ''] = hash.replace(/^#\/?/, '').split('?');
  const params = new URLSearchParams(query);
  const [view, section] = MOVED[path] ?? [VIEWS.find((item) => item === path) ?? 'overview', null];
  const state = defaultState(view);
  const isLegacy = params.get(FORMAT_KEY) !== FORMAT;
  for (const key of filterKeysOf(view)) {
    const values = params.getAll(key).map((value) => (isLegacy ? fromLegacy(key, value) : value));
    state[key] = [...new Set(values.filter((value) => ALLOWED[key]?.includes(value) ?? (value !== UNKNOWN || CAN_BE_UNKNOWN.includes(key))))];
  }
  state.q = params.get('q') ?? '';
  const sync = params.get('sync');
  if (sync === 'stale' || sync === 'active') state.sync = sync;
  state.unsupported = params.get('unsupported') === '1';
  if (view === 'apps') {
    state.app = params.get('app') ?? '';
    state.several = params.get('several') === '1';
  }
  state.sort = sortKeysOf(view).find((key) => key === params.get('sort')) ?? state.sort;
  state.descending = params.has('dir') ? params.get('dir') === 'desc' : state.descending;
  const page = Number(params.get('page'));
  if (Number.isInteger(page) && page > 0) state.page = page;
  state.size = PAGE_SIZES.find((size) => size === Number(params.get('size'))) ?? state.size;
  return { view, section, state };
}

/** Only values that differ from the default are written, so links stay short. */
export function formatHash(view: View, state: ViewState): string {
  const base = defaultState(view);
  const params = new URLSearchParams();
  for (const key of filterKeysOf(view)) for (const value of state[key]) params.append(key, value);
  if ([...params].some(([key, value]) => fromLegacy(key as FilterKey, value) !== value)) params.set(FORMAT_KEY, FORMAT);
  if (state.q) params.set('q', state.q);
  if (state.sync !== 'any') params.set('sync', state.sync);
  if (state.unsupported) params.set('unsupported', '1');
  if (view === 'apps') {
    if (state.app) params.set('app', state.app);
    if (state.several) params.set('several', '1');
  }
  // The tables have different columns, so the order does not carry over.
  if (sortKeysOf(view).includes(state.sort)) {
    if (state.sort !== base.sort) params.set('sort', state.sort);
    if (state.descending !== base.descending) params.set('dir', state.descending ? 'desc' : 'asc');
  }
  if (state.page !== base.page) params.set('page', String(state.page));
  if (state.size !== base.size) params.set('size', String(state.size));
  const query = params.toString();
  return `#/${view}${query ? `?${query}` : ''}`;
}

/** Text that only changes with the filters, not with sorting or paging. */
export const filterKey = (view: View, state: ViewState): string => {
  const { sort, descending, page, size } = defaultState(view);
  return formatHash(view, { ...state, sort, descending, page, size });
};

/** Everything a snapshot filter can be applied to: devices and aggregated snapshot rows. */
export interface Filterable {
  company: string;
  featureVersion: string;
  build: string;
  manufacturer: string;
}

const SNAPSHOT_VALUE: Record<SnapshotKey, (item: Filterable) => string> = {
  company: (item) => item.company,
  version: (item) => item.featureVersion,
  build: (item) => item.build,
  manufacturer: (item) => item.manufacturer,
};

export const UNKNOWN_MONTH = 'unknown';

const VALUE: Record<ListKey, (device: Device) => string | undefined> = {
  ...SNAPSHOT_VALUE,
  os: (device) => device.osFamily,
  status: (device) => device.patchLevel,
  month: (device) => device.patchMonth ?? UNKNOWN_MONTH,
  risk: (device) => device.updateRisk?.level,
  threat: (device) => device.threat,
};

/** Values within one filter are alternatives; different filters must all match. */
export function listMatcher<K extends FilterKey, T>(keys: readonly K[], values: Record<K, (item: T) => string | undefined>, state: Record<K, string[]>) {
  const active = keys.filter((key) => state[key].length > 0).map((key) => [values[key], new Set<string | undefined>(state[key])] as const);
  return (item: T) => active.every(([value, selected]) => selected.has(value(item)));
}

export function filterRows<T extends Filterable>(rows: readonly T[], state: Record<SnapshotKey, string[]>): T[] {
  return rows.filter(listMatcher<SnapshotKey, Filterable>(SNAPSHOT_KEYS, SNAPSHOT_VALUE, state));
}

export function filterDevices(devices: readonly Device[], state: ViewState): Device[] {
  const inLists = listMatcher(LIST_KEYS, VALUE, state);
  const terms = parseSearch(state.q);
  return devices.filter(
    (device) =>
      inLists(device) &&
      (state.sync === 'any' || (state.sync === 'stale') === device.stale) &&
      (!state.unsupported || device.supported === false) &&
      matchesSearch(device, terms),
  );
}

/** Order of texts in the active language. */
export type Compare = (a: string, b: string) => number;

/** Options of one filter with counts that respect all other filters. */
export function filterOptions(devices: readonly Device[], state: ViewState, key: SnapshotKey, compare: Compare): [string, number][] {
  return countValues(filterDevices(devices, { ...state, [key]: [] }).map(SNAPSHOT_VALUE[key]), state[key], key, compare);
}

/** Selected values stay in the list even if no item has them any more. Unknown values come last. */
export function countValues(values: readonly string[], selected: readonly string[], key: FilterKey, compare: Compare): [string, number][] {
  const counts = new Map(selected.map((value) => [value, 0]));
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  const direction = key === 'version' || key === 'build' ? -1 : 1;
  return [...counts].sort(([a], [b]) => Number(a === UNKNOWN) - Number(b === UNKNOWN) || direction * compare(a, b));
}

const SORT_VALUE: Record<SortKey, (device: Device) => string | number | null> = {
  name: (d) => d.name || null,
  company: (d) => d.company || null,
  user: (d) => d.user || d.upn || null,
  build: (d) => d.build || null,
  months: (d) => d.monthsBehind,
  sync: (d) => (d.lastSync === null ? null : Date.parse(d.lastSync)),
  compliance: (d) => d.compliance,
  risk: (d) => d.updateRisk?.score ?? null,
};

export const sortDevices = (devices: readonly Device[], { sort, descending }: Pick<ViewState, 'sort' | 'descending'>, compare: Compare): Device[] =>
  sortItems(devices, SORT_VALUE[sort as SortKey], descending, (device) => device.name, compare);

/** Missing values come last in both directions. Equal values are ordered by name. */
export function sortItems<T>(items: readonly T[], valueOf: (item: T) => string | number | null, descending: boolean, nameOf: (item: T) => string, compare: Compare): T[] {
  const factor = descending ? -1 : 1;
  return items
    .map((item) => ({ item, value: valueOf(item) }))
    .sort((a, b) => {
      if (a.value === null || b.value === null) {
        if (a.value !== b.value) return a.value === null ? 1 : -1;
      } else {
        const order = typeof a.value === 'number' && typeof b.value === 'number' ? a.value - b.value : compare(String(a.value), String(b.value));
        if (order !== 0) return order * factor;
      }
      return compare(nameOf(a.item), nameOf(b.item));
    })
    .map(({ item }) => item);
}

export function paginate<T>(items: readonly T[], page: number, size: number): { items: T[]; page: number; pages: number } {
  const pages = Math.max(1, Math.ceil(items.length / size));
  const current = Math.min(Math.max(1, page), pages);
  return { items: items.slice((current - 1) * size, current * size), page: current, pages };
}
