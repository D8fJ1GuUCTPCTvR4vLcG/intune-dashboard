import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import type { RawApp } from '../domain/apps';
import type { RawDevice } from '../domain/types';
import { toProblem } from './problems';
import type { DataSource, LoadContext } from './source';
import type { Loadable } from './useDashboard';

export type VersionDevice = Pick<RawDevice, 'id' | 'deviceName'>;

export interface AppsData {
  /** Entries of "Discovered apps" for the whole tenant. */
  tenant: Loadable<RawApp[]>;
  /** Number of entries received so far. */
  received: number;
  throttledSeconds: number | null;
  /** The user stopped loading. */
  cancelled: boolean;
  cancel: () => void;
  /** Loads the entries again after a failure or a cancellation. */
  load: () => void;
  /** Devices of an app version that consists of the given entries. */
  readDevices: (entryIds: readonly string[], context: LoadContext) => Promise<VersionDevice[]>;
  /** Forgets everything, so that it is read again when it is needed. */
  reset: () => void;
}

const IDLE = { loading: true, data: null, problem: null };

/** Loads app data on demand and keeps it in memory only. Leaving the view stops loading. */
export function useApps(source: DataSource, active: boolean): AppsData {
  const [tenant, setTenant] = useState<Loadable<RawApp[]>>(IDLE);
  const [received, setReceived] = useState(0);
  const [throttledSeconds, setThrottled] = useState<number | null>(null);
  const [cancelled, setCancelled] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const devices = useRef(new Map<string, VersionDevice[]>());

  const hasData = tenant.data !== null;
  useEffect(() => {
    if (!active || hasData || cancelled) return undefined;
    const controller = new AbortController();
    const { signal } = controller;
    setTenant(IDLE);
    setReceived(0);
    const onProgress = (count: number) => {
      if (signal.aborted) return;
      setThrottled(null);
      setReceived(count);
    };
    source
      .detectedApps({ signal, onThrottle: (seconds) => !signal.aborted && setThrottled(seconds) }, onProgress)
      .then(
        (data) => !signal.aborted && setTenant({ loading: false, data, problem: null }),
        (error: unknown) => !signal.aborted && setTenant({ loading: false, data: null, problem: toProblem(error, 'core') }),
      )
      .finally(() => !signal.aborted && setThrottled(null));
    return () => {
      controller.abort();
      setThrottled(null);
    };
  }, [source, active, hasData, cancelled, attempt]);

  const readDevices = useCallback<AppsData['readDevices']>(
    async (entryIds, context) => {
      const found = new Map<string, VersionDevice>();
      for (const id of entryIds) {
        const known = devices.current.get(id) ?? (await source.appDevices(id, context));
        devices.current.set(id, known);
        for (const device of known) found.set(device.id, device);
      }
      return [...found.values()];
    },
    [source],
  );

  const cancel = useCallback(() => setCancelled(true), []);
  const load = useCallback(() => {
    setCancelled(false);
    setAttempt((value) => value + 1);
  }, []);
  const reset = useCallback(() => {
    devices.current.clear();
    setTenant(IDLE);
    load();
  }, [load]);

  return { tenant, received, throttledSeconds, cancelled, cancel, load, readDevices, reset };
}
