// Rates the versions of Macs, iPhones and iPads against Apple's release data.
import { isIdentifier, majorOf, modelKey } from '../../scripts/lib/apple-models.mjs';
import type { MessageRef } from '../i18n/types';
import { compareVersions as compareParts } from './apps';
import type { AppleCatalog, AppleClass, AppleRelease } from './appleVersions';
import { ageInDays } from './bios';
import { isApple, productNameOf, type PlatformDevice } from './platforms';
import { UNKNOWN } from './types';

/** The most urgent status first. */
export const VERSION_STATUSES = ['unsupported', 'outdated', 'latestOfMajor', 'current', 'notAssessable'] as const;
export type VersionStatus = (typeof VERSION_STATUSES)[number];

/** Time since the first newer version that the device could have installed. */
export const BEHIND_KEYS = ['none', 'upTo30', 'upTo90', 'over90', 'unknown'] as const;
export type BehindKey = (typeof BEHIND_KEYS)[number];
export const BEHIND_LIMIT = 30;
/** Values that mean "for more than 30 days". */
export const LONG_BEHIND: readonly BehindKey[] = ['upTo90', 'over90'];

/**
 * Apple publishes no end of support. A major version counts as abandoned if it received no security update for this
 * number of days although a newer one did. The README compares the value with the release history since 2018.
 */
export const SECURITY_PAUSE_DAYS = 180;

/** What told the model of a device. The product name is exact, while the model can be the name of a family. */
export const MATCH_KEYS = ['productName', 'model', 'none'] as const;
export type MatchKey = (typeof MATCH_KEYS)[number];

export interface ModelMatch {
  by: MatchKey;
  /** Name that Apple's data has for the product name. Null if the data does not contain it. */
  marketingName: string | null;
  /** The model that Intune reports belongs to another device than the product name. */
  contradiction: boolean;
}

export interface AppleRating {
  /** Null if neither the model nor the operating system tells an iPhone from an iPad. */
  item: AppleClass | null;
  status: VersionStatus;
  /** Whether the release data contains the model. Otherwise the device is rated against its class. */
  modelKnown: boolean;
  match: ModelMatch;
  reason: MessageRef;
  notes: MessageRef[];
  /** Entry of the installed version, or null if the release data does not contain it. */
  installed: AppleRelease | null;
  installedDays: number | null;
  /** Newest version that the model can run. Null for unknown models. */
  latestForModel: AppleRelease | null;
  /** Newest version of the device class. */
  latestOverall: AppleRelease | null;
  /** Newest update of the installed major version, for this model if it is known. */
  latestOfMajor: AppleRelease | null;
  lastSecurity: string | null;
  behindSince: string | null;
  behindDays: number | null;
  behind: BehindKey;
}

/** Version without build and additions: "26.2 (25C1)" and "26.2 (a)" are both 26.2. A missing security response makes no device outdated. */
export const versionOf = (text: string): string | null => /^(?:[a-z]+ )?(\d+(?:\.\d+)*)(?:\s*\(.*\))?$/i.exec(text.trim())?.[1] ?? null;

const compare = (a: string, b: string): number => compareParts(a, b) ?? 0;

/** What the device is evaluated by. */
type Ratable = Pick<PlatformDevice, 'platform' | 'model' | 'os' | 'osVersion' | 'hardware'>;

const kindOf = (name: string) => /^(iphone|ipad|ipod)/i.exec(name)?.[1]?.toLowerCase();

/** Intune can report iPads with "iOS", so the product name and the model come first. */
export function appleClassOf({ platform, model, os, hardware }: Omit<Ratable, 'osVersion'>): AppleClass | null {
  if (platform === 'macos') return 'mac';
  const name = kindOf(productNameOf({ hardware })) ?? kindOf(model) ?? kindOf(os);
  return name === 'iphone' || name === 'ipad' ? name : null;
}

export interface MajorVersion {
  major: number;
  latest: AppleRelease;
  /** Last release with published CVE entries. */
  lastSecurity: string | null;
  /** Estimate, see SECURITY_PAUSE_DAYS. */
  receives: boolean;
}

/** Major versions of a device class, the newest first. */
export function majorsOf(catalog: AppleCatalog, item: AppleClass): MajorVersion[] {
  const majors: MajorVersion[] = [];
  for (const release of catalog.releases[item]) {
    const major = majorOf(release.version);
    const known = majors.find((entry) => entry.major === major);
    if (!known) majors.push({ major, latest: release, lastSecurity: release.cve, receives: true });
    else if (release.cve && release.cve > (known.lastSecurity ?? '')) known.lastSecurity = release.cve;
  }
  // The age of the data counts, not today: missing updates of the data must not look like an end of support.
  const asOf = catalog.generatedAt.slice(0, 10);
  let newer = '';
  for (const entry of majors) {
    const { lastSecurity } = entry;
    entry.receives = newer === '' || lastSecurity === null || lastSecurity >= newer || (ageInDays(lastSecurity, asOf) ?? 0) <= SECURITY_PAUSE_DAYS;
    if (lastSecurity && lastSecurity > newer) newer = lastSecurity;
  }
  return majors;
}

const behindKey = (days: number): BehindKey => (days <= BEHIND_LIMIT ? 'upTo30' : days <= 90 ? 'upTo90' : 'over90');
const day = (date: string) => new Date(date);
const latest = (releases: readonly AppleRelease[]): AppleRelease | null => releases[0] ?? null;

/** Whether a name belongs to a family such as "MacBook Pro" or "iPad Air". */
const isInFamily = (name: string, family: string) => name.toLowerCase().startsWith(family) && !/[a-z0-9]/i.test(name.charAt(family.length));

/** Rates devices. Equal combinations of class, model and version are rated once. */
export function createAppleRater(catalog: AppleCatalog, today: string): (device: Ratable) => AppleRating {
  const majors = { mac: majorsOf(catalog, 'mac'), iphone: majorsOf(catalog, 'iphone'), ipad: majorsOf(catalog, 'ipad') };
  const byName = new Map<string, string[]>();
  for (const [id, { name }] of Object.entries(catalog.models)) byName.set(modelKey(name), [...(byName.get(modelKey(name)) ?? []), id]);
  const byId = new Map(Object.keys(catalog.models).map((id) => [id.toLowerCase(), id]));
  const sets = catalog.sets.map((ids) => new Set(ids));

  const nameOf = (id: string) => catalog.models[id]?.name ?? '';
  /** Models by identifier or name. */
  const lookUp = (name: string): string[] => {
    const id = isIdentifier(name) ? byId.get(name.toLowerCase()) : undefined;
    return id ? [id] : (byName.get(modelKey(name)) ?? []);
  };
  const usable = (item: AppleClass, ids: readonly string[], major: number): string[] => {
    const fitting = ids.filter((id) => (item === 'mac' ? !/^ip/i.test(id) : id.toLowerCase().startsWith(item)));
    // "iPad Air" is the name of the first generation, but Intune can also mean the family. A newer system reveals that.
    return fitting.every((id) => (catalog.models[id]?.max ?? 0) >= major) ? fitting : [];
  };

  /** A family is no contradiction, because it only says less than the product name. */
  const contradicts = (product: readonly string[], productName: string, model: string): boolean => {
    const [first, second] = [kindOf(productName), kindOf(model)];
    if (first && second && first !== second) return true;
    const ids = lookUp(model);
    if (product.length === 0 || ids.some((id) => product.includes(id))) return false;
    const family = model.toLowerCase();
    if (!/^[a-z ]+$/.test(family)) return ids.length > 0;
    return !product.some((id) => isInFamily(nameOf(id), family)) && [...byId.values()].some((id) => isInFamily(nameOf(id), family));
  };

  /** The product name decides. The model only counts if the product name is missing or the data does not contain it. */
  const matchOf = (item: AppleClass, productName: string, model: string, major: number, assessable: boolean): { ids: string[]; match: ModelMatch } => {
    const product = productName === UNKNOWN ? [] : lookUp(productName);
    // The model of a device with a beta is known as well, although its version is newer than the data.
    const [exact, reported] = [usable(item, product, assessable ? major : 0), usable(item, lookUp(model), major)];
    return {
      ids: exact.length > 0 ? exact : reported,
      match: {
        by: exact.length > 0 ? 'productName' : reported.length > 0 ? 'model' : 'none',
        marketingName: product[0] === undefined ? null : nameOf(product[0]),
        contradiction: contradicts(product, productName, model),
      },
    };
  };

  function rate(item: AppleClass | null, productName: string, model: string, osVersion: string): AppleRating {
    const version = versionOf(osVersion);
    const major = version ? majorOf(version) : 0;
    const line = item ? majors[item].find((entry) => entry.major === major) : undefined;
    const assessable = version !== null && line !== undefined && compare(version, line.latest.version) <= 0;
    const { ids, match } = item ? matchOf(item, productName, model, major, assessable) : { ids: [], match: { by: 'none', marketingName: null, contradiction: false } satisfies ModelMatch };
    const modelKnown = ids.length > 0;
    const base = {
      item, modelKnown, match, notes: [] as MessageRef[], installed: null, installedDays: null, latestForModel: null, latestOverall: item && latest(catalog.releases[item]),
      latestOfMajor: null, lastSecurity: null, behindSince: null, behindDays: null, behind: 'unknown',
    } satisfies Partial<AppleRating>;
    const unrated = (...reason: MessageRef): AppleRating => ({ ...base, status: 'notAssessable', reason });
    if (!item) return unrated('appleNote.noClass');
    if (!version) return unrated('appleNote.noVersion');
    const releases = catalog.releases[item];
    if (!line || !assessable) {
      const oldest = majors[item].at(-1);
      return oldest && major < oldest.major ? unrated('appleNote.olderThanData', { version: String(oldest.major) }) : unrated('appleNote.newerThanData', { date: day(catalog.generatedAt.slice(0, 10)) });
    }

    const max = Math.min(...ids.map((id) => catalog.models[id]?.max ?? 0));
    const listed = ({ version: other, devices }: AppleRelease) => majorOf(other) <= max && (devices === undefined || ids.every((id) => sets[devices]?.has(id)));
    const same = releases.filter((release) => compare(release.version, version) === 0);
    const installed = (modelKnown ? same.find(listed) : undefined) ?? latest(same);
    // A version that is installed is evidently available for the model, even if the data does not list it.
    const installable = (release: AppleRelease) => release === installed || listed(release);
    // Whether an unknown model can run a newer major version stays open.
    const inMajor = releases.filter((release) => majorOf(release.version) === major && (!modelKnown || installable(release)));
    const options = modelKnown ? releases.filter(installable) : inMajor;
    const latestForModel = modelKnown ? latest(options) : null;
    const latestOfMajor = latest(inMajor) ?? line.latest;
    const newest = releases[0] ?? line.latest;
    const newerMajorExists = majorOf(newest.version) > major;

    // A version that was released before the installed one, such as 27.0 before 26.7.5, does not start the delay.
    const newer = options.filter((release) => compare(release.version, version) > 0 && (installed ? release.date > installed.date : majorOf(release.version) === major));
    const behindSince = newer.map(({ date }) => date).sort()[0] ?? null;
    const behindDays = ageInDays(behindSince, today);

    const notes: MessageRef[] = [];
    if (!modelKnown) notes.push(['appleNote.unknownModel']);
    if (!installed) notes.push(['appleNote.versionMissing']);
    const rating = (status: VersionStatus, ...reason: MessageRef): AppleRating => ({
      item, status, modelKnown, match, reason, notes, installed, installedDays: ageInDays(installed?.date ?? null, today), latestForModel, latestOverall: newest, latestOfMajor, lastSecurity: line.lastSecurity,
      behindSince, behindDays, behind: behindDays !== null ? behindKey(behindDays) : modelKnown || !newerMajorExists ? 'none' : 'unknown',
    });

    const isNewestForModel = latestForModel !== null && compare(version, latestForModel.version) >= 0;
    const name = String(major);
    if (!line.receives && line.lastSecurity) {
      if (isNewestForModel) notes.unshift(['appleNote.noNewerForModel']);
      return rating('unsupported', 'appleNote.unsupported', { major: name, date: day(line.lastSecurity), days: SECURITY_PAUSE_DAYS });
    }
    if (compare(version, newest.version) === 0) return rating('current', 'appleNote.current');
    if (isNewestForModel) return rating('current', 'appleNote.currentForModel', { version: newest.version });
    if (compare(latestOfMajor.version, version) > 0) return rating('outdated', 'appleNote.outdated', { major: name, version: latestOfMajor.version, date: day(latestOfMajor.date) });
    // Newer updates of the major version exist, but only for other models or for the other device class.
    const siblings = item === 'mac' ? releases : [...catalog.releases.iphone, ...catalog.releases.ipad];
    if (siblings.some((release) => majorOf(release.version) === major && compare(release.version, version) > 0)) {
      return latestForModel ? rating('outdated', 'appleNote.needsMajor', { major: name, version: latestForModel.version }) : rating('outdated', 'appleNote.classNeedsMajor', { major: name });
    }
    return latestForModel ? rating('latestOfMajor', 'appleNote.latestOfMajor', { major: name, version: latestForModel.version }) : rating('latestOfMajor', 'appleNote.latestOfMajorUnknown', { major: name, version: newest.version });
  }

  const known = new Map<string, AppleRating>();
  return (device) => {
    const item = appleClassOf(device);
    const productName = productNameOf(device);
    const key = [item, productName, device.model, device.osVersion].join('\n');
    const rating = known.get(key) ?? rate(item, productName, device.model, device.osVersion);
    known.set(key, rating);
    return rating;
  };
}

/** Adds the rating to the Apple devices. */
export function rateDevices(devices: readonly PlatformDevice[], catalog: AppleCatalog, today: string): PlatformDevice[] {
  const rate = createAppleRater(catalog, today);
  return devices.map((device) => (isApple(device.platform) ? { ...device, rating: rate(device) } : device));
}

/** Why the product name did not tell the model. */
export type Mismatch = 'pending' | 'failed' | 'missing' | 'notInData';

/** Null if the product name told the model, or if there is no release data to compare it with. */
export function mismatchOf(device: Pick<PlatformDevice, 'hardware' | 'rating'>): Mismatch | null {
  const { hardware, rating } = device;
  if (hardware === undefined) return 'pending';
  if (hardware === 'failed') return 'failed';
  if (hardware.productName === UNKNOWN) return 'missing';
  return rating && rating.match.by !== 'productName' ? 'notInData' : null;
}

/** Version to compare the device with: the newest one for its model, or for its class if the model is unknown. */
export const latestFor = ({ latestForModel, latestOverall }: AppleRating): AppleRelease | null => latestForModel ?? latestOverall;

export interface VersionKpis {
  /** Devices with a status other than "not assessable". */
  assessable: number;
  longBehind: number;
  status: Record<VersionStatus, number>;
}

export function versionKpis(ratings: readonly (AppleRating | null | undefined)[]): VersionKpis {
  const status: VersionKpis['status'] = { unsupported: 0, outdated: 0, latestOfMajor: 0, current: 0, notAssessable: 0 };
  let longBehind = 0;
  for (const rating of ratings) {
    if (!rating) continue;
    status[rating.status] += 1;
    if (LONG_BEHIND.includes(rating.behind)) longBehind += 1;
  }
  const { notAssessable, ...rated } = status;
  return { assessable: Object.values(rated).reduce((sum, count) => sum + count, 0), longBehind, status: { ...rated, notAssessable } };
}
