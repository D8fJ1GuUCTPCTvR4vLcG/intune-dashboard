import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { toProblem, type Problem } from './problems';
import { isThrottled, readEach } from './queue';
import type { LoadContext } from './source';

export interface DeviceQueue<T> {
  /** Answers by device ID, only in memory. */
  results: ReadonlyMap<string, T | 'failed'>;
  /** Why loading stopped. */
  problem: Problem | null;
  /** Time in milliseconds until which Graph wants no request. */
  throttledUntil: number | null;
  /** Counts retries and resets, for data that is loaded together with the devices. */
  attempt: number;
  /** Reads failed and missing devices. */
  retry: () => void;
  /** Forgets everything, so that it is read again when it is needed. */
  reset: () => void;
}

/** Results are collected, so that thousands of answers do not redraw the page thousands of times. */
const REDRAW_MS = 250;

/**
 * Reads data of single devices on demand: for all given devices while `active`, and for a selected device.
 * Loading stops when it is no longer needed and continues with the missing devices later. A device of the running queue can
 * be `urgent`. It is read next, but not twice.
 */
export function useDeviceQueue<T>(read: (deviceId: string, context: LoadContext) => Promise<T>, deviceIds: readonly string[], active: boolean, selectedId: string | null, urgentId: string | null = null): DeviceQueue<T> {
  const urgent = useRef(urgentId);
  urgent.current = urgentId;
  const store = useRef(new Map<string, T | 'failed'>());
  const [results, setResults] = useState<DeviceQueue<T>['results']>(new Map());
  const [problem, setProblem] = useState<Problem | null>(null);
  const [throttledUntil, setThrottled] = useState<number | null>(null);
  const [attempt, setAttempt] = useState(0);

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
        setThrottled(pausedUntil);
      };
      const redraw = () => {
        clearTimeout(timer);
        timer = undefined;
        setResults(new Map(store.current));
      };
      const add = (id: string, result: T | 'failed') => {
        store.current.set(id, result);
        timer ??= setTimeout(() => {
          // Answers to requests from before the pause still arrive. They do not end it.
          if (Date.now() >= pausedUntil) setThrottled(null);
          redraw();
        }, REDRAW_MS);
      };
      setProblem(null);
      readEach(missing, { read, onResult: add, onFailure: (id) => add(id, 'failed'), urgent: () => urgent.current, signal, onThrottle })
        .catch((error: unknown) => {
          if (signal.aborted) return;
          // Throttled devices did not fail. They are only still missing.
          if (!isThrottled(error)) for (const id of missing) if (!store.current.has(id)) store.current.set(id, 'failed');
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
    [read],
  );

  // The device list is rebuilt when companies or editions arrive, but its devices stay the same.
  const key = deviceIds.join();
  const ids = useMemo(() => (key ? key.split(',') : []), [key]);
  useEffect(() => (active ? load(ids) : undefined), [active, ids, load, attempt]);
  useEffect(() => (selectedId ? load([selectedId]) : undefined), [selectedId, load, attempt]);

  const restart = useCallback((keep: (result: T | 'failed') => boolean) => {
    store.current = new Map([...store.current].filter(([, result]) => keep(result)));
    setResults(new Map(store.current));
    setProblem(null);
    setAttempt((value) => value + 1);
  }, []);
  const retry = useCallback(() => restart((result) => result !== 'failed'), [restart]);
  const reset = useCallback(() => restart(() => false), [restart]);

  return { results, problem, throttledUntil, attempt, retry, reset };
}
