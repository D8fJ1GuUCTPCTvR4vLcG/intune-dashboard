// Filters, search, sorting and figures of the views for macOS, iOS/iPadOS and Android.
import { inEveryLanguage } from '../i18n/languages';
import { BEHIND_KEYS, latestFor, MATCH_KEYS, VERSION_STATUSES, versionKpis, type VersionKpis, type VersionStatus } from './appleRating';
import { compareOsVersions, COMPLIANCE_STATES, MANAGED_BY, productNameOf, type PlatformDevice } from './platforms';
import { createSearch, known } from './search';
import { UNKNOWN } from './types';
import { APPLE_KEYS, countValues, listMatcher, PLATFORM_KEYS, sortItems, type AppleKey, type Compare, type PlatformKey, type PlatformSortKey, type ViewState } from './view';

type ListKey = 'company' | PlatformKey | AppleKey;

const VALUE: Record<ListKey, (device: PlatformDevice) => string> = {
  company: (device) => device.company,
  managed: (device) => device.managedBy,
  ownership: (device) => device.ownership,
  compliance: (device) => device.compliance,
  osVersion: (device) => device.osVersion,
  model: (device) => device.model,
  versionStatus: ({ rating }) => rating?.status ?? UNKNOWN,
  behind: ({ rating }) => rating?.behind ?? UNKNOWN,
  productName: productNameOf,
  match: ({ rating }) => rating?.match.by ?? UNKNOWN,
};

/** Every value is found by its names in all languages and by the value of Graph. */
const namesOf = (names: string[], value: string) => [...names, value].join(' ');

/** Search with the same syntax as for Windows devices, in the fields that exist here. */
export const platformSearch = createSearch<PlatformDevice>({
  name: (device) => known(device.name),
  user: (device) => `${device.user} ${device.upn}`,
  company: (device) => known(device.company),
  build: (device) => known(device.osVersion),
  serial: (device) => device.serialNumber,
  model: (device) => `${known(device.manufacturer)} ${known(device.model)}`,
  // Finds the name that Apple's data has for it as well.
  product: (device) => (device.hardware === undefined || device.hardware === 'failed' ? '' : `${known(productNameOf(device))} ${device.rating?.match.marketingName ?? ''}`),
  managed: ({ managedBy }) => {
    const name = MANAGED_BY.find((key) => key === managedBy);
    return name ? namesOf(inEveryLanguage(`managedBy.${name}`), '') : known(managedBy);
  },
  ownership: ({ ownership }) => namesOf(inEveryLanguage(`ownership.${ownership}`), ownership),
  compliance: ({ compliance }) => namesOf(inEveryLanguage(`compliance.${compliance}`), compliance),
});

export function filterPlatform(devices: readonly PlatformDevice[], state: ViewState): PlatformDevice[] {
  const inLists = listMatcher<ListKey, PlatformDevice>(['company', ...PLATFORM_KEYS, ...APPLE_KEYS], VALUE, state);
  const terms = platformSearch.parse(state.q);
  return devices.filter((device) => inLists(device) && (state.sync === 'any' || (state.sync === 'stale') === device.stale) && platformSearch.matches(device, terms));
}

const rankOf = (compliance: string) => (COMPLIANCE_STATES as readonly string[]).indexOf(compliance);

/** Order of values with a fixed meaning. */
const byOrder = (values: readonly string[]) => (a: string, b: string) => values.indexOf(a) - values.indexOf(b);
const ORDER: Partial<Record<ListKey, Compare>> = { osVersion: compareOsVersions, compliance: byOrder(COMPLIANCE_STATES), versionStatus: byOrder(VERSION_STATUSES), behind: byOrder(BEHIND_KEYS), match: byOrder(MATCH_KEYS) };

/** Options of a filter with counts that respect all other filters. */
export const platformOptions = (devices: readonly PlatformDevice[], state: ViewState, key: ListKey, compare: Compare): [string, number][] =>
  countValues(
    filterPlatform(devices, { ...state, [key]: [] }).map(VALUE[key]),
    state[key],
    key,
    ORDER[key] ?? compare,
  );

/** Number of devices with each status by OS version. The same version can be the newest one for some models only. */
export function statusByVersion(devices: readonly PlatformDevice[], state: ViewState): Map<string, [VersionStatus, number][]> {
  const versions = new Map<string, Map<VersionStatus, number>>();
  for (const { osVersion, rating } of filterPlatform(devices, { ...state, osVersion: [] })) {
    if (!rating) continue;
    const counts = versions.get(osVersion) ?? new Map<VersionStatus, number>();
    counts.set(rating.status, (counts.get(rating.status) ?? 0) + 1);
    versions.set(osVersion, counts);
  }
  return new Map([...versions].map(([version, counts]) => [version, VERSION_STATUSES.flatMap((status): [VersionStatus, number][] => (counts.has(status) ? [[status, counts.get(status) ?? 0]] : []))]));
}

export interface UnmatchedModel {
  model: string;
  /** One of the devices, for its product name or the reason why there is none. */
  device: PlatformDevice;
  count: number;
}

/** Reported product names come first, then the reasons why there is none. */
function productNameRank({ hardware }: PlatformDevice): string {
  if (hardware === undefined) return '3';
  if (hardware === 'failed') return '2';
  return hardware.productName === UNKNOWN ? '1' : `0${hardware.productName}`;
}

const order = (a: string, b: string) => (a === b ? 0 : a < b ? -1 : 1);

/** Reported values of the devices whose model Apple's data does not contain, the most frequent first. */
export function unmatchedModels(devices: readonly PlatformDevice[]): UnmatchedModel[] {
  const models = new Map<string, UnmatchedModel>();
  for (const device of devices) {
    if (device.rating?.match.by !== 'none') continue;
    const { hardware, model } = device;
    const key = [model, typeof hardware === 'object' ? `=${hardware.productName}` : hardware].join('\n');
    const known = models.get(key);
    if (known) known.count += 1;
    else models.set(key, { model, device, count: 1 });
  }
  return [...models.values()].sort((a, b) => b.count - a.count || order(a.model, b.model) || order(productNameRank(a.device), productNameRank(b.device)));
}

/** Devices that never checked in come first. */
const lastSeen = ({ lastSync }: PlatformDevice) => (lastSync === null ? -Infinity : Date.parse(lastSync));
const longestAgoFirst = (a: PlatformDevice, b: PlatformDevice) => {
  const [first, second] = [lastSeen(a), lastSeen(b)];
  return first === second ? 0 : first - second;
};

/** The most urgent compliance state comes first. Equal values are ordered by the time since the last check-in. */
export function sortPlatform(devices: readonly PlatformDevice[], { sort, descending }: Pick<ViewState, 'sort' | 'descending'>, compare: Compare): PlatformDevice[] {
  const ranked = (version: (device: PlatformDevice) => string) => new Map([...new Set(devices.map(version))].sort(compareOsVersions).map((value, index) => [value, index]));
  const latestOf = ({ rating }: PlatformDevice) => (rating && latestFor(rating)?.version) ?? UNKNOWN;
  const versions = sort === 'osVersion' ? ranked((device) => device.osVersion) : sort === 'latestVersion' ? ranked(latestOf) : null;
  const values: Record<PlatformSortKey, (device: PlatformDevice) => string | number | null> = {
    name: (device) => device.name || null,
    managed: (device) => device.managedBy || null,
    ownership: (device) => device.ownership,
    compliance: (device) => rankOf(device.compliance),
    osVersion: (device) => (device.osVersion === UNKNOWN ? null : (versions?.get(device.osVersion) ?? null)),
    sync: (device) => (device.lastSync === null ? null : Date.parse(device.lastSync)),
    model: (device) => device.model || null,
    serial: (device) => device.serialNumber || null,
    productName: (device) => productNameOf(device) || null,
    versionStatus: ({ rating }) => (rating ? VERSION_STATUSES.indexOf(rating.status) : null),
    latestVersion: (device) => (latestOf(device) === UNKNOWN ? null : (versions?.get(latestOf(device)) ?? null)),
    behind: ({ rating }) => (rating?.behind === 'none' ? 0 : (rating?.behindDays ?? null)),
  };
  return sortItems(devices, values[sort as PlatformSortKey], descending, (device) => device.name, compare, sort === 'compliance' ? longestAgoFirst : undefined);
}

export interface PlatformKpis {
  total: number;
  compliant: number;
  noncompliant: number;
  stale: number;
  personal: number;
  versions: VersionKpis;
}

export function platformKpis(devices: readonly PlatformDevice[]): PlatformKpis {
  const count = (test: (device: PlatformDevice) => boolean) => devices.filter(test).length;
  return {
    total: devices.length,
    compliant: count((device) => device.compliance === 'compliant'),
    noncompliant: count((device) => device.compliance === 'noncompliant'),
    stale: count((device) => device.stale),
    personal: count((device) => device.ownership === 'personal'),
    versions: versionKpis(devices.map(({ rating }) => rating)),
  };
}
