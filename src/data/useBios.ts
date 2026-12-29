import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { BiosCatalog, BiosReading } from '../domain/bios';
import { readBiosVersions } from './biosQueue';
import { toProblem, type Problem } from './problems';
import type { DataSource } from './source';
import type { Loadable } from './useDashboard';

export interface BiosData {
  catalog: Pick<Loadable<BiosCatalog>, 'loading' | 'data'>;
  /** Answers of Intune by device ID, only in memory. */
  readings: ReadonlyMap<string, BiosReading>;
  /** Why loading stopped. */
  problem: Problem | null;
  throttledSeconds: number | null;
  /** Reads failed devices again, and the catalog if it is missing. */
  retry: () => void;
  /** Forgets everything, so that it is read again when it is needed. */
  reset: () => void;
}

/** Results are collected, so that thousands of answers do not redraw the page thousands of times. */
const REDRAW_MS = 250;

/**
 * Loads BIOS data on demand: for all given devices while `active`, and for a device with open details.
 * Loading stops when it is no longer needed and continues with the missing devices later.
 */
export function useBios(source: DataSource, deviceIds: readonly string[], active: boolean, selectedId: string | null): BiosData {
  const store = useRef(new Map<string, BiosReading>());
  const [readings, setReadings] = useState<ReadonlyMap<string, BiosReading>>(new Map());
  const [catalog, setCatalog] = useState<BiosData['catalog']>({ loading: true, data: null });
  const [problem, setProblem] = useState<Problem | null>(null);
  const [throttledSeconds, setThrottled] = useState<number | null>(null);
  const [attempt, setAttempt] = useState(0);
  const needed = active || selectedId !== null;

  const load = useCallback(
    (ids: readonly string[]) => {
      const missing = ids.filter((id) => !store.current.has(id));
      if (missing.length === 0) return undefined;
      const controller = new AbortController();
      const { signal } = controller;
      let timer: ReturnType<typeof setTimeout> | undefined;
      let pausedUntil = 0;
      const onThrottle = (seconds: number) => {
        if (signal.aborted) return;
        pausedUntil = Date.now() + seconds * 1000;
        setThrottled(seconds);
      };
      const redraw = () => {
        clearTimeout(timer);
        timer = undefined;
        setReadings(new Map(store.current));
      };
      const onReading = (id: string, reading: BiosReading) => {
        store.current.set(id, reading);
        timer ??= setTimeout(() => {
          // Answers to requests from before the pause still arrive. They do not end it.
          if (Date.now() >= pausedUntil) setThrottled(null);
          redraw();
        }, REDRAW_MS);
      };
      setProblem(null);
      readBiosVersions(missing, { read: source.biosVersion, onReading, signal, onThrottle })
        .catch((error: unknown) => {
          if (signal.aborted) return;
          for (const id of missing) if (!store.current.has(id)) store.current.set(id, 'failed');
          setProblem(toProblem(error, 'core'));
        })
        .finally(() => {
          if (signal.aborted) return;
          setThrottled(null);
          redraw();
        });
      return () => {
        controller.abort();
        setThrottled(null);
        if (timer !== undefined) redraw();
      };
    },
    [source],
  );

  // The device list is rebuilt when companies or editions arrive, but its devices stay the same.
  const key = deviceIds.join();
  const ids = useMemo(() => (key ? key.split(',') : []), [key]);
  useEffect(() => (active ? load(ids) : undefined), [active, ids, load, attempt]);
  useEffect(() => (selectedId ? load([selectedId]) : undefined), [selectedId, load, attempt]);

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

  const restart = useCallback((keep: (reading: BiosReading) => boolean) => {
    store.current = new Map([...store.current].filter(([, reading]) => keep(reading)));
    setReadings(new Map(store.current));
    setProblem(null);
    setAttempt((value) => value + 1);
  }, []);
  const retry = useCallback(() => restart((reading) => reading !== 'failed'), [restart]);
  const reset = useCallback(() => {
    setCatalog({ loading: true, data: null });
    restart(() => false);
  }, [restart]);

  return { catalog, readings, problem, throttledSeconds, retry, reset };
}
