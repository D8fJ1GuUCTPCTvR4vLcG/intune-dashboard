import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { createAppPool, type InstalledApp, type RawApp } from '../domain/apps';
import type { RawDevice } from '../domain/types';
import { toProblem } from './problems';
import type { DataSource, LoadContext } from './source';
import type { Loadable } from './useDashboard';
import { useDeviceQueue, type DeviceQueue } from './useDeviceQueue';

export type VersionDevice = Pick<RawDevice, 'id' | 'deviceName'>;

/** Whether the figures cover the whole tenant or only the evaluated devices of the selection. */
export type AppsMode = 'tenant' | 'selection';

export interface AppsData {
  mode: AppsMode;
  showTenant: () => void;
  /** Switches to the selected devices and reads those that are still missing. */
  evaluate: () => void;
  /** Keeps the devices read so far. */
  stop: () => void;
  /** Whether selected devices are still being read. */
  evaluating: boolean;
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
  /** Apps of single devices. */
  devices: DeviceQueue<InstalledApp[]>;
  /** Forgets everything, so that it is read again when it is needed. */
  reset: () => void;
}

const IDLE = { loading: true, data: null, problem: null };

const NO_DEVICES: ReadonlySet<string> = new Set();

/**
 * Loads app data on demand and keeps it in memory only: for the whole tenant or the selected devices while
 * `active`, and for the device whose apps are open. Leaving the view stops loading.
 */
export function useApps(source: DataSource, active: boolean, selection: readonly string[], openDeviceId: string | null): AppsData {
  const [mode, setMode] = useState<AppsMode>('tenant');
  // A larger selection must not start more requests than the user agreed to.
  const [approved, setApproved] = useState(NO_DEVICES);
  const [tenant, setTenant] = useState<Loadable<RawApp[]>>(IDLE);
  const [received, setReceived] = useState(0);
  const [throttledSeconds, setThrottled] = useState<number | null>(null);
  const [cancelled, setCancelled] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const versionDevices = useRef(new Map<string, VersionDevice[]>());
  const pool = useRef(createAppPool());
  const read = useCallback(async (deviceId: string, context: LoadContext) => pool.current(await source.deviceApps(deviceId, context)), [source]);
  const requested = useMemo(() => selection.filter((id) => approved.has(id)), [selection, approved]);
  const devices = useDeviceQueue(read, requested, active && mode === 'selection', openDeviceId);
  const { results, reset: resetDevices } = devices;
  const evaluating = mode === 'selection' && requested.some((id) => !results.has(id));

  const needed = active && mode === 'tenant' && tenant.data === null && !cancelled;
  useEffect(() => {
    if (!needed) return undefined;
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
  }, [source, needed, attempt]);

  const readDevices = useCallback<AppsData['readDevices']>(
    async (entryIds, context) => {
      const found = new Map<string, VersionDevice>();
      for (const id of entryIds) {
        const known = versionDevices.current.get(id) ?? (await source.appDevices(id, context));
        versionDevices.current.set(id, known);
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
  const showTenant = useCallback(() => setMode('tenant'), []);
  const evaluate = useCallback(() => {
    setMode('selection');
    setApproved((ids) => new Set([...ids, ...selection]));
  }, [selection]);
  const stop = useCallback(() => setApproved(new Set(results.keys())), [results]);
  const reset = useCallback(() => {
    setMode('tenant');
    setApproved(NO_DEVICES);
    versionDevices.current.clear();
    pool.current = createAppPool();
    resetDevices();
    setTenant(IDLE);
    load();
  }, [load, resetDevices]);

  return { mode, showTenant, evaluate, stop, evaluating, tenant, received, throttledSeconds, cancelled, cancel, load, readDevices, devices, reset };
}
