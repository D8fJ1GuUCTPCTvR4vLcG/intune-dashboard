export interface WindowsBuild {
  build: number;
  /** Null when Intune reports no revision. */
  revision: number | null;
}

/** Parses "10.0.26100.4652" as well as "26100.4652". */
export function parseBuild(osVersion: string | null | undefined): WindowsBuild | null {
  const match = /^(?:\d{1,2}\.\d{1,2}\.)?(\d{4,6})(?:\.(\d+))?$/.exec((osVersion ?? '').trim());
  if (!match) return null;
  const revision = match[2] === undefined ? 0 : Number(match[2]);
  return { build: Number(match[1]), revision: revision > 0 ? revision : null };
}

export const formatBuild = ({ build, revision }: WindowsBuild): string =>
  revision === null ? String(build) : `${build}.${revision}`;
