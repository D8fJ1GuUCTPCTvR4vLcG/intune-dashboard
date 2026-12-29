// State of the page: view, filters, search, sorting and paging. It lives in the URL fragment, which
// browsers never send to the web server.
import { matchesSearch, parseSearch } from './search';
import { PATCH_LEVELS, THREAT_LEVELS, UPDATE_RISK_LEVELS, type Device } from './types';

/** Filters that a stored snapshot can answer as well. */
export const SNAPSHOT_KEYS = ['company', 'version', 'build', 'manufacturer'] as const;
export type SnapshotKey = (typeof SNAPSHOT_KEYS)[number];
export const LIST_KEYS = [...SNAPSHOT_KEYS, 'os', 'status', 'month', 'risk', 'threat'] as const;
export type ListKey = (typeof LIST_KEYS)[number];

export const SORT_KEYS = ['name', 'company', 'user', 'build', 'months', 'sync', 'compliance', 'risk'] as const;
export type SortKey = (typeof SORT_KEYS)[number];
export const PAGE_SIZES = [25, 50, 100, 250] as const;

export interface ViewState extends Record<ListKey, string[]> {
  q: string;
  sync: 'any' | 'stale' | 'active';
  unsupported: boolean;
  sort: SortKey;
  descending: boolean;
  page: number;
  size: number;
}

export const VIEWS = ['overview', 'patches', 'alerts', 'permissions'] as const;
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

const NO_LISTS = { version: [], build: [], manufacturer: [], os: [], status: [], month: [], risk: [], threat: [] };

/** Filters that a click on a tile, chart or alert sets. Company, search, sorting and paging stay. */
export const noDrillDown = () => ({ ...NO_LISTS, sync: 'any', unsupported: false }) satisfies Partial<ViewState>;

/** Everything that "reset filters" clears. */
export const noFilters = () => ({ ...noDrillDown(), company: [], q: '' }) satisfies Partial<ViewState>;

export const defaultState = (): ViewState => ({ ...noFilters(), sort: 'risk', descending: true, page: 1, size: 50 });

export const isFiltered = (state: ViewState): boolean =>
  LIST_KEYS.some((key) => state[key].length > 0) || state.q.trim() !== '' || state.sync !== 'any' || state.unsupported;

export const toggle = (list: readonly string[], value: string): string[] =>
  list.includes(value) ? list.filter((item) => item !== value) : [...list, value];

const ALLOWED: Partial<Record<ListKey, readonly string[]>> = { status: PATCH_LEVELS, risk: UPDATE_RISK_LEVELS, threat: THREAT_LEVELS };

export function parseHash(hash: string): Route {
  const [path = '', query = ''] = hash.replace(/^#\/?/, '').split('?');
  const params = new URLSearchParams(query);
  const state = defaultState();
  for (const key of LIST_KEYS) {
    state[key] = [...new Set(params.getAll(key).filter((value) => value !== '' && (ALLOWED[key]?.includes(value) ?? true)))];
  }
  state.q = params.get('q') ?? '';
  const sync = params.get('sync');
  if (sync === 'stale' || sync === 'active') state.sync = sync;
  state.unsupported = params.get('unsupported') === '1';
  state.sort = SORT_KEYS.find((key) => key === params.get('sort')) ?? state.sort;
  state.descending = params.has('dir') ? params.get('dir') === 'desc' : state.descending;
  const page = Number(params.get('page'));
  if (Number.isInteger(page) && page > 0) state.page = page;
  state.size = PAGE_SIZES.find((size) => size === Number(params.get('size'))) ?? state.size;
  const [view, section] = MOVED[path] ?? [VIEWS.find((item) => item === path) ?? 'overview', null];
  return { view, section, state };
}

/** Only values that differ from the default are written, so links stay short. */
export function formatHash(view: View, state: ViewState): string {
  const base = defaultState();
  const params = new URLSearchParams();
  for (const key of LIST_KEYS) for (const value of state[key]) params.append(key, value);
  if (state.q) params.set('q', state.q);
  if (state.sync !== 'any') params.set('sync', state.sync);
  if (state.unsupported) params.set('unsupported', '1');
  if (state.sort !== base.sort) params.set('sort', state.sort);
  if (state.descending !== base.descending) params.set('dir', state.descending ? 'desc' : 'asc');
  if (state.page !== base.page) params.set('page', String(state.page));
  if (state.size !== base.size) params.set('size', String(state.size));
  const query = params.toString();
  return `#/${view}${query ? `?${query}` : ''}`;
}

/** Text that only changes with the filters, not with sorting or paging. */
export const filterKey = (state: ViewState): string => {
  const { sort, descending, page, size } = defaultState();
  return formatHash('overview', { ...state, sort, descending, page, size });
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
function listMatcher<K extends ListKey, T>(keys: readonly K[], values: Record<K, (item: T) => string | undefined>, state: Record<K, string[]>) {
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

/** Options of one filter with counts that respect all other filters. */
export function filterOptions(devices: readonly Device[], state: ViewState, key: SnapshotKey): [string, number][] {
  const counts = new Map(state[key].map((value) => [value, 0]));
  for (const device of filterDevices(devices, { ...state, [key]: [] })) {
    const value = SNAPSHOT_VALUE[key](device);
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  const direction = key === 'version' || key === 'build' ? -1 : 1;
  return [...counts].sort(([a], [b]) => direction * a.localeCompare(b, 'de', { numeric: true }));
}

const SORT_VALUE: Record<SortKey, (device: Device) => string | number | null> = {
  name: (d) => d.name,
  company: (d) => d.company,
  user: (d) => d.user || d.upn || null,
  build: (d) => d.build,
  months: (d) => d.monthsBehind,
  sync: (d) => (d.lastSync === null ? null : Date.parse(d.lastSync)),
  compliance: (d) => d.compliance,
  risk: (d) => d.updateRisk?.score ?? null,
};

const collator = new Intl.Collator('de', { numeric: true, sensitivity: 'base' });

/** Missing values come last in both directions. Equal values are ordered by device name. */
export function sortDevices(devices: readonly Device[], { sort, descending }: Pick<ViewState, 'sort' | 'descending'>): Device[] {
  const factor = descending ? -1 : 1;
  return devices
    .map((device) => ({ device, value: SORT_VALUE[sort](device) }))
    .sort((a, b) => {
      if (a.value === null || b.value === null) {
        if (a.value !== b.value) return a.value === null ? 1 : -1;
      } else {
        const order = typeof a.value === 'number' && typeof b.value === 'number' ? a.value - b.value : collator.compare(String(a.value), String(b.value));
        if (order !== 0) return order * factor;
      }
      return collator.compare(a.device.name, b.device.name);
    })
    .map(({ device }) => device);
}

export function paginate<T>(items: readonly T[], page: number, size: number): { items: T[]; page: number; pages: number } {
  const pages = Math.max(1, Math.ceil(items.length / size));
  const current = Math.min(Math.max(1, page), pages);
  return { items: items.slice((current - 1) * size, current * size), page: current, pages };
}
