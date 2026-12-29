import { formatBuild, parseBuild } from './build';
import type { Device, Edition, OsFamily, PatchLevel, Release, ReleaseCatalog, SupportEnd, WindowsVersion } from './types';

export interface PatchState {
  osFamily: OsFamily;
  featureVersion: string;
  build: string;
  level: PatchLevel;
  monthsBehind: number | null;
  supported: boolean | null;
  supportEnd: SupportEnd;
  note: string;
  release: Release | null;
  latestBuild: string | null;
  latestKb: string | null;
}

export const UNKNOWN_VERSION = 'Unbekannt';

export const monthIndex = (month: string): number => Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1;

/** Key of a version in filters, links and the stored history. */
export const versionLabel = ({ product, version }: WindowsVersion): string => `${version} (${product})`;

/** Name for display, for example "Windows 11 24H2". */
export function versionName({ featureVersion, osFamily }: Pick<Device, 'featureVersion' | 'osFamily'>): string {
  const match = /^(.+) \((.+)\)$/.exec(featureVersion);
  return match ? `${match[2] ?? ''} ${match[1] ?? ''}` : `${osFamily} (Version unbekannt)`;
}

/** Windows 11 starts at build 22000. Windows 10 spans 10240 to 19045. */
export function osFamilyOf(build: number | undefined): OsFamily {
  if (build === undefined || build < 10240) return 'Andere';
  return build >= 22000 ? 'Windows 11' : 'Windows 10';
}

const published = (release: Release, today: string) => !release.hotpatch && release.date <= today;

/** Optional previews (C/D) are not required, so only security and out-of-band releases set the target. */
export const latestRequired = (version: WindowsVersion, today: string): Release | undefined =>
  version.releases.find((item) => published(item, today) && (item.type === 'B' || item.type === 'OOB'));

/** Month of the newest Patch Tuesday over all versions, YYYY-MM. */
export function latestPatchMonth(catalog: ReleaseCatalog, today: string): string | null {
  const months = catalog.versions.flatMap(({ releases }) => releases.find((item) => published(item, today) && item.type === 'B')?.month ?? []);
  return months.sort().at(-1) ?? null;
}

export const isOver = (end: SupportEnd, today: string): boolean => end !== null && (end === 'ended' || end < today);

/** An unknown edition only counts as unsupported once no edition is supported any more. */
export function supportState({ support }: WindowsVersion, edition: Edition, today: string): { supported: boolean | null; supportEnd: SupportEnd } {
  if (edition !== 'unknown') {
    const supportEnd = support[edition];
    return { supported: supportEnd !== null && !isOver(supportEnd, today), supportEnd };
  }
  const ends = Object.values(support).filter((end) => end !== null);
  if (ends.every((end) => isOver(end, today))) return { supported: false, supportEnd: ends.filter((end) => end !== 'ended').sort().at(-1) ?? 'ended' };
  return { supported: isOver(support.consumer, today) ? null : true, supportEnd: null };
}

export function levelFromMonths(months: number): PatchLevel {
  if (months <= 0) return 'current';
  return months === 1 ? 'behind1' : months === 2 ? 'behind2' : 'behind3plus';
}

export type PatchEvaluator = (osVersion: string | null | undefined, edition: Edition) => PatchState;

export function createPatchEvaluator(catalog: ReleaseCatalog | null, today: string): PatchEvaluator {
  const newestMonth = catalog && latestPatchMonth(catalog, today);
  const versions = new Map(
    (catalog?.versions ?? []).map((version) => [
      version.build,
      {
        version,
        latest: latestRequired(version, today),
        releases: new Map(version.releases.map((item) => [item.revision, item])),
      },
    ]),
  );

  return (osVersion, edition) => {
    const parsed = parseBuild(osVersion);
    const base: PatchState = {
      osFamily: osFamilyOf(parsed?.build),
      featureVersion: UNKNOWN_VERSION,
      build: parsed ? formatBuild(parsed) : UNKNOWN_VERSION,
      level: 'unknown',
      monthsBehind: null,
      supported: null,
      supportEnd: null,
      note: '',
      release: null,
      latestBuild: null,
      latestKb: null,
    };

    if (!parsed) return { ...base, note: 'Intune meldet keine auswertbare Betriebssystemversion.' };
    if (!catalog) return { ...base, note: 'Die Windows-Releasedaten sind nicht verfügbar.' };
    const entry = versions.get(parsed.build);
    if (!entry) return { ...base, note: 'Dieser Build ist in den Releasedaten nicht enthalten, z. B. ein Insider-Build.' };

    const { version, latest, releases } = entry;
    const release = parsed.revision === null ? null : (releases.get(parsed.revision) ?? null);
    const support = supportState(version, edition, today);
    const known: PatchState = {
      ...base,
      ...support,
      featureVersion: versionLabel(version),
      release,
      latestBuild: latest ? formatBuild({ build: version.build, revision: latest.revision }) : null,
      latestKb: latest?.kb ?? null,
    };

    if (parsed.revision === null) return { ...known, note: 'Intune meldet keine Revisionsnummer.' };
    if (!latest) return { ...known, note: 'Für diese Version ist kein Sicherheitsupdate bekannt.' };
    if (!release) {
      // Revisions are never guessed. Only a supported version can be ahead of the release data.
      return parsed.revision > latest.revision && support.supported !== false
        ? { ...known, level: 'current', monthsBehind: 0, note: 'Neuer als der Stand der Releasedaten.' }
        : { ...known, note: 'Diese Revision ist in den Releasedaten nicht enthalten.' };
    }

    // An expired version may get no more updates, so it is measured against the newest Patch Tuesday overall.
    const target = support.supported === false && newestMonth && newestMonth > latest.month ? newestMonth : latest.month;
    const monthsBehind = Math.max(0, monthIndex(target) - monthIndex(release.month));
    const level = levelFromMonths(monthsBehind);
    let note = '';
    if (support.supported === false) {
      note =
        release.month > '2025-10' && version.product === 'Windows 10'
          ? 'Der reguläre Support ist beendet. Der Patchstand deutet auf Extended Security Updates (ESU) hin.'
          : 'Der Support für diese Version und Edition ist beendet.';
    } else if (support.supported === null) {
      note = 'Edition unbekannt: Für Home und Pro ist der Support dieser Version bereits beendet.';
    } else if (level === 'current' && !release.hotpatch && parsed.revision < latest.revision) {
      note = `Aktueller Monat, aber ${latest.kb ?? 'ein Update'} vom ${latest.date} (Revision ${latest.revision}) ist neuer.`;
    }
    return { ...known, level, monthsBehind, note };
  };
}
