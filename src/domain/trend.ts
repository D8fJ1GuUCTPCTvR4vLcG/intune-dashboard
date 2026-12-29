import { filterRows, type SnapshotKey } from './view';
import type { Snapshot } from './snapshots';
import type { PatchLevel } from './types';

/** Device counts of one day. Null means that the stored snapshot does not contain the metric. */
export interface TrendDay extends Record<PatchLevel, number | null> {
  date: string;
  total: number;
  current: number;
  unsupported: number;
  stale: number | null;
  /** Written before patch level and support were separated: "behind2" then means two or more months. */
  legacy: boolean;
}

export function trendPoints(snapshots: readonly Snapshot[], filters: Record<SnapshotKey, string[]>): TrendDay[] {
  return snapshots
    .map(({ date, rows }): TrendDay => {
      const legacy = rows.some((row) => row.unsupported === undefined);
      const day = { date, total: 0, current: 0, behind1: 0, behind2: 0, behind3plus: 0, unknown: 0, unsupported: 0, stale: 0 };
      for (const row of filterRows(rows, filters)) {
        day.total += row.count;
        day[row.level] += row.count;
        day.unsupported += row.unsupported ?? 0;
        day.stale += row.stale ?? 0;
      }
      return legacy ? { ...day, behind3plus: null, stale: null, legacy } : { ...day, legacy };
    })
    .filter((day) => day.total > 0);
}
