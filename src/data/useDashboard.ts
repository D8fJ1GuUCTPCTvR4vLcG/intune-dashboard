import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Feature } from '../auth/scopes';
import { linkAlerts, toAlert } from '../domain/alerts';
import { toDevice } from '../domain/devices';
import { createPatchEvaluator } from '../domain/patch';
import { aggregate, localDay, type Snapshot } from '../domain/snapshots';
import type { Device, RawDevice, ReleaseCatalog, SecurityAlert } from '../domain/types';
import type { RawAlert } from '../domain/alerts';
import { sleep } from '../graph/client';
import { NotGrantedError, toProblem, type Problem } from './problems';
import type { DataSource, LoadContext } from './source';

/** State of one source. Older data stays visible while it is refreshed or after an error. */
export interface Loadable<T> {
  loading: boolean;
  data: T | null;
  problem: Problem | null;
}

interface Raw {
  devices: Loadable<RawDevice[]>;
  catalog: Loadable<ReleaseCatalog>;
  companies: Loadable<Map<string, string>>;
  skus: Loadable<Map<string, number>>;
  alerts: Loadable<{ items: RawAlert[]; truncated: boolean }>;
  tenantName: Loadable<string | null>;
  history: Loadable<Snapshot[]>;
}

export interface DashboardData {
  devices: Loadable<Device[]>;
  alerts: Loadable<SecurityAlert[]>;
  alertsTruncated: boolean;
  catalog: Loadable<ReleaseCatalog>;
  /** Companies of the primary users of Windows devices. */
  companies: Loadable<Map<string, string>>;
  skus: Loadable<unknown>;
  history: Loadable<Snapshot[]>;
  tenantName: string | null;
  refreshedAt: Date | null;
  /** Number of devices received so far. */
  progress: number;
  /** Time in milliseconds until which Graph wants no request. */
  throttledUntil: number | null;
  waitingForConsent: boolean;
  refresh: () => void;
  clearHistory: () => Promise<void>;
}

const idle = { loading: true, data: null, problem: null };
const initial: Raw = { devices: idle, catalog: idle, companies: idle, skus: idle, alerts: idle, tenantName: idle, history: idle };

/** Consent usually takes effect within seconds, occasionally within a few minutes. */
const CONSENT_DELAYS = [0, 5, 10, 20, 30, 30];

async function waitForConsent(source: DataSource, features: Feature[], signal: AbortSignal): Promise<void> {
  for (const seconds of CONSENT_DELAYS) {
    await sleep(seconds * 1000, signal);
    const ready = await source.prepare(true).then(
      () => features.every((feature) => source.isGranted(feature)),
      () => false,
    );
    if (ready) return;
  }
}

export function useDashboard(source: DataSource, consentedFeatures: Feature[]): DashboardData {
  const [raw, setRaw] = useState<Raw>(initial);
  const [refreshedAt, setRefreshedAt] = useState<Date | null>(null);
  const [progress, setProgress] = useState(0);
  const [throttledUntil, setThrottled] = useState<number | null>(null);
  const [waitingForConsent, setWaiting] = useState(false);
  const pendingConsent = useRef(consentedFeatures);
  const controller = useRef<AbortController | null>(null);

  const refresh = useCallback(() => {
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    const { signal } = current;
    const context: LoadContext = { signal, onThrottle: (seconds) => !signal.aborted && setThrottled(Date.now() + seconds * 1000) };

    /** Runs one source in isolation, so that its failure never affects the others. */
    const track = async <K extends keyof Raw>(key: K, feature: Feature, load: () => Promise<Raw[K]['data']>): Promise<Raw[K]['data']> => {
      setRaw((state) => ({ ...state, [key]: { ...state[key], loading: true } }));
      try {
        const data = await load();
        if (!signal.aborted) setRaw((state) => ({ ...state, [key]: { loading: false, data, problem: null } }));
        return data;
      } catch (error) {
        if (!signal.aborted) {
          setRaw((state) => ({ ...state, [key]: { ...state[key], loading: false, problem: toProblem(error, feature) } }));
        }
        return null;
      }
    };
    const optional = <T>(feature: Feature, load: () => Promise<T>): Promise<T> =>
      source.isGranted(feature) ? load() : Promise.reject(new NotGrantedError());

    const run = async () => {
      setProgress(0);
      setThrottled(null);
      const catalogJob = track('catalog', 'core', () => source.catalog(signal));
      if (pendingConsent.current.length > 0) {
        setWaiting(true);
        await waitForConsent(source, pendingConsent.current, signal);
        pendingConsent.current = [];
        setWaiting(false);
      }
      // One token request first: it is shared by all core calls and reveals optional permissions.
      const token = source.prepare(false);
      const ready = <T>(load: () => Promise<T>) => token.then(load);

      const devicesJob = track('devices', 'core', () => ready(() => source.devices(context, setProgress)));
      const skusJob = track('skus', 'core', () => ready(() => source.skus(context)));
      const companiesJob = track('companies', 'company', async () => {
        await token;
        return optional('company', async () => {
          const devices = await devicesJob;
          const ids = new Set((devices ?? []).flatMap((device) => (device.userId ? [device.userId] : [])));
          return ids.size > 0 ? source.companies(ids, context) : new Map<string, string>();
        });
      });
      const otherJobs = [
        track('tenantName', 'core', () => ready(() => source.tenantName(context))),
        track('alerts', 'alerts', () => ready(() => optional('alerts', () => source.alerts(context)))),
      ];

      const [devices, catalog, companies, skus] = await Promise.all([devicesJob, catalogJob, companiesJob, skusJob]);
      if (signal.aborted) return;
      setThrottled(null);
      if (devices) setRefreshedAt(new Date());
      await track('history', 'core', async () => {
        if (devices && catalog && devices.length > 0) {
          const today = localDay(new Date());
          const evaluate = createPatchEvaluator(catalog, today);
          const context = { evaluate, releasesKnown: true, companies: companies ?? new Map<string, string>(), skus: skus ?? new Map<string, number>(), now: Date.now() };
          const rows = devices.map((device) => toDevice(device, context));
          await source.history.save({ tenantId: source.tenantId, date: today, format: 2, rows: aggregate(rows) });
        }
        return source.history.load();
      });
      await Promise.all(otherJobs);
    };
    run().catch((error: unknown) => {
      if (!signal.aborted) throw error;
    });
  }, [source]);

  useEffect(() => {
    refresh();
    return () => controller.current?.abort();
  }, [refresh]);

  // Rows appear once every source that shapes them has settled, so that values do not jump.
  const enriching = raw.companies.data === null && raw.companies.problem === null;
  const editionPending = raw.skus.data === null && raw.skus.problem === null;
  const catalogPending = raw.catalog.data === null && raw.catalog.problem === null;
  const devices = useMemo<Device[] | null>(() => {
    if (!raw.devices.data || enriching || editionPending || catalogPending) return null;
    const evaluate = createPatchEvaluator(raw.catalog.data, localDay(new Date()));
    const context = { evaluate, releasesKnown: raw.catalog.data !== null, companies: raw.companies.data ?? new Map<string, string>(), skus: raw.skus.data ?? new Map<string, number>(), now: Date.now() };
    return raw.devices.data.map((device) => toDevice(device, context));
  }, [raw.devices.data, raw.catalog.data, raw.companies.data, raw.skus.data, enriching, editionPending, catalogPending]);

  const alerts = useMemo(
    () => raw.alerts.data && linkAlerts(raw.alerts.data.items.map(toAlert), devices ?? []),
    [raw.alerts.data, devices],
  );

  const clearHistory = useCallback(async () => {
    await source.history.clear();
    const data = await source.history.load();
    setRaw((state) => ({ ...state, history: { loading: false, data, problem: null } }));
  }, [source]);

  return {
    devices: { data: devices, problem: raw.devices.problem, loading: raw.devices.loading || (devices === null && !raw.devices.problem) },
    alerts: { ...raw.alerts, data: alerts },
    alertsTruncated: raw.alerts.data?.truncated ?? false,
    catalog: raw.catalog,
    companies: raw.companies,
    skus: raw.skus,
    history: raw.history,
    tenantName: raw.tenantName.data,
    refreshedAt,
    progress,
    throttledUntil,
    waitingForConsent,
    refresh,
    clearHistory,
  };
}
