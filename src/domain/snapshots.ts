import type { Device, PatchLevel } from './types';
import type { Filterable } from './filters';

/** Number of devices that share all filterable values. No device or user is identifiable. */
export interface SnapshotRow extends Filterable {
  /** Older snapshots can contain "unsupported" as a level. */
  level: PatchLevel | 'unsupported';
  count: number;
  /** Devices on an unsupported version. Missing in older snapshots. */
  unsupported?: number;
  /** Devices without a recent sync. Missing in older snapshots. */
  stale?: number;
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
  const rows = new Map<string, SnapshotRow & { unsupported: number; stale: number }>();
  for (const { company, featureVersion, build, manufacturer, patchLevel: level, supported, stale } of devices) {
    const key = JSON.stringify([company, featureVersion, build, manufacturer, level]);
    let row = rows.get(key);
    if (!row) rows.set(key, (row = { company, featureVersion, build, manufacturer, level, count: 0, unsupported: 0, stale: 0 }));
    row.count += 1;
    if (supported === false) row.unsupported += 1;
    if (stale) row.stale += 1;
  }
  return [...rows.values()];
}
