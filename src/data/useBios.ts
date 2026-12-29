import { useCallback, useEffect, useState } from 'preact/hooks';
import type { BiosCatalog, BiosReading } from '../domain/bios';
import type { DataSource, LoadContext } from './source';
import type { Loadable } from './useDashboard';
import { useDeviceQueue, type DeviceQueue } from './useDeviceQueue';

export interface BiosData extends Pick<DeviceQueue<unknown>, 'problem' | 'throttledSeconds' | 'retry' | 'reset'> {
  catalog: Pick<Loadable<BiosCatalog>, 'loading' | 'data'>;
  /** Answers of Intune by device ID. */
  readings: ReadonlyMap<string, BiosReading>;
}

/** Loads BIOS data on demand: for all given devices while `active`, and for a device with open details. */
export function useBios(source: DataSource, deviceIds: readonly string[], active: boolean, selectedId: string | null): BiosData {
  const read = useCallback(async (deviceId: string, context: LoadContext) => ({ version: await source.biosVersion(deviceId, context) }), [source]);
  const { results: readings, problem, throttledSeconds, attempt, retry, reset: resetReadings } = useDeviceQueue(read, deviceIds, active, selectedId);
  const [catalog, setCatalog] = useState<BiosData['catalog']>({ loading: true, data: null });
  const needed = active || selectedId !== null;

  const hasCatalog = catalog.data !== null;
  useEffect(() => {
    if (!needed || hasCatalog) return undefined;
    const controller = new AbortController();
    const { signal } = controller;
    setCatalog({ loading: true, data: null });
    source.biosCatalog(signal).then(
      (data) => !signal.aborted && setCatalog({ loading: false, data }),
      () => !signal.aborted && setCatalog({ loading: false, data: null }),
    );
    return () => controller.abort();
  }, [source, needed, hasCatalog, attempt]);

  const reset = useCallback(() => {
    setCatalog({ loading: true, data: null });
    resetReadings();
  }, [resetReadings]);

  return { catalog, readings, problem, throttledSeconds, retry, reset };
}
