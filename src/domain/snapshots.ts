import type { Device, PatchLevel } from './types';
import type { Filterable } from './filters';

/** Number of devices that share all filterable values. No device or user is identifiable. */
export interface SnapshotRow extends Filterable {
  level: PatchLevel;
  count: number;
}

export interface Snapshot {
  tenantId: string;
  /** Local calendar day, YYYY-MM-DD. */
  date: string;
  rows: SnapshotRow[];
}

export const localDay = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

export function aggregate(devices: readonly Device[]): SnapshotRow[] {
  const rows = new Map<string, SnapshotRow>();
  for (const { company, featureVersion, build, manufacturer, patchLevel: level } of devices) {
    const key = JSON.stringify([company, featureVersion, build, manufacturer, level]);
    const row = rows.get(key);
    if (row) row.count += 1;
    else rows.set(key, { company, featureVersion, build, manufacturer, level, count: 1 });
  }
  return [...rows.values()];
}
