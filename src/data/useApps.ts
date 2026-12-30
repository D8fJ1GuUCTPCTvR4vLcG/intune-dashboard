import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { createAppPool, type InstalledApp, type RawApp } from '../domain/apps';
import type { RawDevice } from '../domain/types';
import type { DataSource, LoadContext, ResumableList } from './source';
import { useDeviceQueue, type DeviceQueue } from './useDeviceQueue';
import { usePagedList, type PagedList } from './usePagedList';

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
  /** When the evaluation of devices started. */
  evaluatedAt: Date | null;
  /** "Discovered apps" of the whole tenant. */
  tenant: PagedList<RawApp>;
  /** Device filters are active, so the user decides whether to load the whole tenant. */
  choosing: boolean;
  /** Starts loading the tenant-wide list or continues with the missing pages. */
  load: () => void;
  /** Devices of an app version that consists of the given entries. */
  readDevices: (entryIds: readonly string[], context: LoadContext) => Promise<VersionDevice[]>;
  /** Apps of single devices. */
  devices: DeviceQueue<InstalledApp[]>;
  /** Reads the data of the current mode again. */
  reload: () => void;
}

const NO_DEVICES: ReadonlySet<string> = new Set();

/** Returns the same list for the same ID, so that it continues where it stopped. */
function listOf<T>(lists: Map<string, ResumableList<T>>, id: string, create: (id: string) => ResumableList<T>): ResumableList<T> {
  const list = lists.get(id) ?? create(id);
  lists.set(id, list);
  return list;
}

/**
 * Loads app data on demand and keeps it in memory only: for the whole tenant or the selected devices while
 * `active`, and for the device whose apps are open. Leaving the view stops loading, returning continues it.
 * The whole tenant is not loaded on its own while the selection is `filtered`.
 */
export function useApps(source: DataSource, active: boolean, selection: readonly string[], filtered: boolean, openDeviceId: string | null): AppsData {
  const [mode, setMode] = useState<AppsMode>('tenant');
  // A larger selection must not start more requests than the user agreed to.
  const [approved, setApproved] = useState(NO_DEVICES);
  const [evaluatedAt, setEvaluatedAt] = useState<Date | null>(null);
  const [requested, setRequested] = useState(false);
  const versionLists = useRef(new Map<string, ResumableList<VersionDevice>>());
  const deviceLists = useRef(new Map<string, ResumableList<RawApp>>());
  const pool = useRef(createAppPool());
  const read = useCallback(
    async (deviceId: string, context: LoadContext) => {
      const apps = pool.current(await listOf(deviceLists.current, deviceId, source.deviceApps).load(context));
      deviceLists.current.delete(deviceId);
      return apps;
    },
    [source],
  );
  const wanted = useMemo(() => selection.filter((id) => approved.has(id)), [selection, approved]);
  const devices = useDeviceQueue(read, wanted, active && mode === 'selection', openDeviceId);
  const { results, problem: devicesProblem, retry: retryDevices, reset: resetDevices } = devices;
  const evaluating = mode === 'selection' && devicesProblem === null && wanted.some((id) => !results.has(id));

  const choosing = filtered && !requested;
  const tenant = usePagedList(source.detectedApps, active && mode === 'tenant' && !choosing);
  const { loading, load: loadTenant, reload: reloadTenant } = tenant;
  useEffect(() => {
    // A filter that is set later does not stop loading.
    if (loading) setRequested(true);
  }, [loading]);

  const readDevices = useCallback<AppsData['readDevices']>(
    async (entryIds, context) => {
      const found = new Map<string, VersionDevice>();
      for (const id of entryIds) {
        for (const device of await listOf(versionLists.current, id, source.appDevices).load(context)) found.set(device.id, device);
      }
      return [...found.values()];
    },
    [source],
  );

  const load = useCallback(() => {
    setRequested(true);
    loadTenant();
  }, [loadTenant]);
  const showTenant = useCallback(() => {
    setMode('tenant');
    setRequested(true);
  }, []);
  const evaluate = useCallback(() => {
    setMode('selection');
    setApproved((ids) => new Set([...ids, ...selection]));
    setEvaluatedAt((date) => date ?? new Date());
    if (devicesProblem) retryDevices();
  }, [selection, devicesProblem, retryDevices]);
  const stop = useCallback(() => setApproved(new Set(results.keys())), [results]);
  const reload = useCallback(() => {
    if (mode === 'selection') {
      deviceLists.current.clear();
      pool.current = createAppPool();
      setEvaluatedAt(new Date());
      resetDevices();
      return;
    }
    versionLists.current.clear();
    setRequested(true);
    reloadTenant();
  }, [mode, reloadTenant, resetDevices]);

  return { mode, showTenant, evaluate, stop, evaluating, evaluatedAt, tenant, choosing, load, readDevices, devices, reload };
}
