import { formatBuild, parseBuild } from './build';
import type { Edition, PatchLevel, Release, ReleaseCatalog, SupportEnd, WindowsVersion } from './types';

export interface PatchState {
  featureVersion: string;
  build: string;
  level: PatchLevel;
  note: string;
  release: Release | null;
}

export const UNKNOWN_VERSION = 'Unbekannt';

export const monthIndex = (month: string): number => Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1;

export const versionLabel = ({ product, version }: WindowsVersion): string => `${version} (${product})`;

/** Optional previews (C/D) are not required, so only security and out-of-band releases set the target. */
export function latestRequired(version: WindowsVersion): Release | undefined {
  return version.releases.find((item) => !item.hotpatch && (item.type === 'B' || item.type === 'OOB'));
}

const isOver = (end: SupportEnd, today: string): boolean => end !== null && (end === 'ended' || end < today);

/** An unknown edition only counts as unsupported once no edition is supported any more. */
export function isUnsupported(version: WindowsVersion, edition: Edition, today: string): boolean {
  const { support } = version;
  if (edition !== 'unknown') return support[edition] === null || isOver(support[edition], today);
  return Object.values(support).every((end) => end === null || isOver(end, today));
}

export type PatchEvaluator = (osVersion: string | null | undefined, edition: Edition) => PatchState;

export function createPatchEvaluator(catalog: ReleaseCatalog | null, today: string): PatchEvaluator {
  const versions = new Map(
    (catalog?.versions ?? []).map((version) => [
      version.build,
      {
        version,
        latest: latestRequired(version),
        releases: new Map(version.releases.map((item) => [item.revision, item])),
      },
    ]),
  );

  return (osVersion, edition) => {
    const parsed = parseBuild(osVersion);
    const build = parsed ? formatBuild(parsed) : UNKNOWN_VERSION;
    const unknown = (note: string, featureVersion = UNKNOWN_VERSION): PatchState => ({
      featureVersion,
      build,
      level: 'unknown',
      note,
      release: null,
    });

    if (!parsed) return unknown('Intune meldet keine auswertbare Betriebssystemversion.');
    if (!catalog) return unknown('Die Windows-Releasedaten sind nicht verfügbar.');
    const entry = versions.get(parsed.build);
    if (!entry) return unknown('Dieser Build ist in den Releasedaten nicht enthalten, z. B. ein Insider-Build.');

    const { version, latest, releases } = entry;
    const featureVersion = versionLabel(version);
    const release = parsed.revision === null ? null : (releases.get(parsed.revision) ?? null);

    if (isUnsupported(version, edition, today)) {
      const note =
        release && release.month > '2025-10' && version.product === 'Windows 10'
          ? 'Der reguläre Support ist beendet. Der Patchstand deutet auf Extended Security Updates (ESU) hin.'
          : 'Der Support für diese Version und Edition ist beendet.';
      return { featureVersion, build, level: 'unsupported', note, release };
    }

    const editionNote =
      edition === 'unknown' && isOver(version.support.consumer, today)
        ? 'Edition unbekannt: Für Home und Pro ist der Support dieser Version bereits beendet.'
        : '';
    if (parsed.revision === null) return unknown('Intune meldet keine Revisionsnummer.', featureVersion);
    if (!latest) return unknown('Für diese Version ist kein Sicherheitsupdate bekannt.', featureVersion);
    if (!release) {
      return parsed.revision > latest.revision
        ? { featureVersion, build, level: 'current', note: 'Neuer als der Stand der Releasedaten.', release }
        : unknown('Diese Revision ist in den Releasedaten nicht enthalten.', featureVersion);
    }
    const behind = monthIndex(latest.month) - monthIndex(release.month);
    const level = behind <= 0 ? 'current' : behind === 1 ? 'behind1' : 'behind2';
    const revisionNote =
      level === 'current' && !release.hotpatch && parsed.revision < latest.revision
        ? `Aktueller Monat, aber ${latest.kb ?? 'ein Update'} vom ${latest.date} (Revision ${latest.revision}) ist neuer.`
        : '';
    return { featureVersion, build, level, note: editionNote || revisionNote, release };
  };
}
