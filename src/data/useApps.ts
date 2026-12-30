import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { createAppPool, type InstalledApp, type RawApp } from '../domain/apps';
import type { RawDevice } from '../domain/types';
import { toProblem, type Problem } from './problems';
import type { AppList, DataSource, LoadContext } from './source';
import { useDeviceQueue, type DeviceQueue } from './useDeviceQueue';

export type VersionDevice = Pick<RawDevice, 'id' | 'deviceName'>;

/** Whether the figures cover the whole tenant or only the evaluated devices of the selection. */
export type AppsMode = 'tenant' | 'selection';

/** "Discovered apps" of the whole tenant as they are shown. */
export interface TenantList {
  entries: RawApp[] | null;
  /** False while entries are missing, so that all figures are preliminary. */
  complete: boolean;
  /** When the list was completed. */
  loadedAt: Date | null;
}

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
  /** A complete list stays until a new one is complete. */
  tenant: TenantList;
  /** Whether the tenant-wide list is being read. */
  loading: boolean;
  /** Device filters are active, so the user decides whether to load the whole tenant. */
  choosing: boolean;
  /** Why loading the tenant-wide list stopped. */
  problem: Problem | null;
  /** Number of entries received so far. */
  received: number;
  /** Time in milliseconds until which Graph wants no request. */
  throttledUntil: number | null;
  /** The user stopped loading. */
  cancelled: boolean;
  cancel: () => void;
  /** Starts loading the tenant-wide list or continues with the missing pages. */
  load: () => void;
  /** Devices of an app version that consists of the given entries. */
  readDevices: (entryIds: readonly string[], context: LoadContext) => Promise<VersionDevice[]>;
  /** Apps of single devices. */
  devices: DeviceQueue<InstalledApp[]>;
  /** Reads the data of the current mode again. */
  reload: () => void;
}

const NOTHING: TenantList = { entries: null, complete: false, loadedAt: null };
const NO_DEVICES: ReadonlySet<string> = new Set();
/** Grouping thousands of entries takes time, so not every page is shown on its own. */
const SHOW_MS = 1000;

/** Returns the same list for the same ID, so that it continues where it stopped. */
function listOf<T>(lists: Map<string, AppList<T>>, id: string, create: (id: string) => AppList<T>): AppList<T> {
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
  const [tenant, setTenant] = useState(NOTHING);
  const [requested, setRequested] = useState(false);
  const [finished, setFinished] = useState(false);
  const [cancelled, setCancelled] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [received, setReceived] = useState(0);
  const [throttledUntil, setThrottled] = useState<number | null>(null);
  const tenantList = useRef<AppList<RawApp> | null>(null);
  const versionLists = useRef(new Map<string, AppList<VersionDevice>>());
  const deviceLists = useRef(new Map<string, AppList<RawApp>>());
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
  const loading = active && mode === 'tenant' && !choosing && !finished && !cancelled && problem === null;
  useEffect(() => {
    if (!loading) return undefined;
    const controller = new AbortController();
    const { signal } = controller;
    const list = (tenantList.current ??= source.detectedApps());
    // A filter that is set later does not stop loading.
    setRequested(true);
    let shownAt = 0;
    const show = () => {
      shownAt = Date.now();
      const entries = list.count > 0 ? list.items : null;
      setTenant((shown) => (shown.complete ? shown : { ...NOTHING, entries }));
    };
    const onThrottle = (seconds: number) => {
      if (signal.aborted) return;
      setThrottled(Date.now() + seconds * 1000);
      show();
    };
    const onPage = () => {
      if (signal.aborted) return;
      setThrottled(null);
      setReceived(list.count);
      if (Date.now() - shownAt >= SHOW_MS) show();
    };
    list.load({ signal, onThrottle }, onPage).then(
      (entries) => {
        if (signal.aborted) return;
        setTenant({ entries, complete: true, loadedAt: new Date() });
        setFinished(true);
      },
      (error: unknown) => {
        if (!signal.aborted) setProblem(toProblem(error, 'core'));
      },
    );
    return () => {
      controller.abort();
      setThrottled(null);
      show();
    };
  }, [source, loading]);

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

  const cancel = useCallback(() => setCancelled(true), []);
  const load = useCallback(() => {
    setRequested(true);
    setCancelled(false);
    setProblem(null);
  }, []);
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
    tenantList.current = null;
    versionLists.current.clear();
    setReceived(0);
    setFinished(false);
    load();
  }, [mode, load, resetDevices]);

  return { mode, showTenant, evaluate, stop, evaluating, evaluatedAt, tenant, loading, choosing, problem, received, throttledUntil, cancelled, cancel, load, readDevices, devices, reload };
}
