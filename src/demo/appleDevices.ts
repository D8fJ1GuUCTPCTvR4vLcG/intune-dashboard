// Models and versions of the Apple devices in the demo. The devices are invented, the models and versions are real, so that the
// rating always fits the release data.
import { compareIdentifiers, majorOf } from '../../scripts/lib/apple-models.mjs';
import type { AppleCatalog, AppleClass } from '../domain/appleVersions';

/** Name as reported by Intune, and the oldest major version that the model ran. */
export const DEMO_MACS: Readonly<Record<string, number>> = {
  'MacBook Pro (14-inch, 2023)': 13,
  'MacBook Air (13-inch, M3, 2024)': 14,
  'iMac (24-inch, 2023, Two ports)': 14,
  'Mac mini (2018)': 11,
  'MacBook Pro (13-inch, 2017, Two Thunderbolt 3 ports)': 11,
  'MacBook Pro': 14,
};
export const DEMO_MOBILES: Readonly<Record<string, number>> = {
  'iPhone 15': 17,
  'iPhone 16 Pro': 18,
  'iPhone 13': 15,
  'iPhone XR': 13,
  'iPhone 8': 13,
  'iPad (A16)': 18,
  'iPad Air (5th generation)': 15,
  'iPad (8th generation)': 14,
  'iPad (6th generation)': 13,
  iPad: 18,
};
/** Version before the release data is known, or if it is missing. */
const oldest = (model: string) => String(DEMO_MACS[model] ?? DEMO_MOBILES[model] ?? 18);

/** Version for a model of a class, or an iPad if its name says so, chosen by a number from 0 to 1: low numbers stand for well maintained devices. */
export function demoVersion(catalog: AppleCatalog | null, kind: AppleClass, model: string, position: number): string {
  if (!catalog) return oldest(model);
  const item: AppleClass = model.startsWith('iPad') ? 'ipad' : kind;
  const id = Object.keys(catalog.models).filter((key) => catalog.models[key]?.name === model).sort(compareIdentifiers)[0];
  const max = id === undefined ? Infinity : (catalog.models[id]?.max ?? 0);
  const versions = catalog.releases[item].filter(
    ({ version, devices }) => majorOf(version) >= Number(oldest(model)) && majorOf(version) <= max && (devices === undefined || id === undefined || catalog.sets[devices]?.includes(id)),
  );
  const majors = [...new Set(versions.map(({ version }) => majorOf(version)))];
  const newestOf = (index: number) => versions.find(({ version }) => majorOf(version) === majors[Math.min(index, majors.length - 1)]);
  const choice =
    position < 0.45 ? versions[0]
    : position < 0.6 ? versions[1]
    : position < 0.7 ? versions[3]
    : position < 0.86 ? newestOf(1)
    : position < 0.94 ? newestOf(2)
    : position < 0.98 ? versions[Math.floor(versions.length / 2)]
    : null;
  // Like a beta, the last one is newer than the release data.
  return choice === null ? `${majorOf(catalog.releases[item][0]?.version ?? '0')}.99` : (choice?.version ?? oldest(model));
}
