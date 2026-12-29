export const FILTER_KEYS = ['company', 'version', 'build', 'manufacturer'] as const;
export type FilterKey = (typeof FILTER_KEYS)[number];
export type Filters = Record<FilterKey, string[]>;

export const VIEWS = ['overview', 'devices', 'patches', 'trend', 'risk', 'alerts', 'permissions'] as const;
export type View = (typeof VIEWS)[number];

/** Everything a filter can be applied to: devices and aggregated snapshot rows. */
export interface Filterable {
  company: string;
  featureVersion: string;
  build: string;
  manufacturer: string;
}

export const emptyFilters = (): Filters => ({ company: [], version: [], build: [], manufacturer: [] });

const VALUE: Record<FilterKey, (item: Filterable) => string> = {
  company: (item) => item.company,
  version: (item) => item.featureVersion,
  build: (item) => item.build,
  manufacturer: (item) => item.manufacturer,
};

export const isFiltered = (filters: Filters): boolean => FILTER_KEYS.some((key) => filters[key].length > 0);

/** Values within one filter are alternatives; different filters must all match. */
export function applyFilters<T extends Filterable>(items: readonly T[], filters: Filters): T[] {
  const active = FILTER_KEYS.filter((key) => filters[key].length > 0).map(
    (key) => [VALUE[key], new Set(filters[key])] as const,
  );
  return items.filter((item) => active.every(([value, selected]) => selected.has(value(item))));
}

/** Options of one filter with counts that respect all other filters. */
export function filterOptions(items: readonly Filterable[], filters: Filters, key: FilterKey): [string, number][] {
  const counts = new Map(filters[key].map((value) => [value, 0]));
  for (const item of applyFilters(items, { ...filters, [key]: [] })) {
    const value = VALUE[key](item);
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  const direction = key === 'version' || key === 'build' ? -1 : 1;
  return [...counts].sort(([a], [b]) => direction * a.localeCompare(b, 'de', { numeric: true }));
}

/** The state lives in the fragment, which browsers never send to the web server. */
export function parseHash(hash: string): { view: View; filters: Filters } {
  const [path = '', query = ''] = hash.replace(/^#\/?/, '').split('?');
  const params = new URLSearchParams(query);
  const filters = emptyFilters();
  for (const key of FILTER_KEYS) filters[key] = [...new Set(params.getAll(key).filter(Boolean))];
  return { view: VIEWS.find((view) => view === path) ?? 'overview', filters };
}

export function formatHash(view: View, filters: Filters): string {
  const params = new URLSearchParams();
  for (const key of FILTER_KEYS) for (const value of filters[key]) params.append(key, value);
  const query = params.toString();
  return `#/${view}${query ? `?${query}` : ''}`;
}
