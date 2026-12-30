import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { toProblem, type Problem } from './problems';
import type { ResumableList } from './source';

/** A list as it is shown while it loads. A complete list stays until a new one is complete. */
export interface ShownList<T> {
  entries: T[] | null;
  /** False while entries are missing, so that all figures are preliminary. */
  complete: boolean;
  /** When the list was completed. */
  loadedAt: Date | null;
}

export interface PagedList<T> {
  shown: ShownList<T>;
  loading: boolean;
  /** Why loading stopped. */
  problem: Problem | null;
  /** Number of entries received so far. */
  received: number;
  /** Time in milliseconds until which Graph wants no request. */
  throttledUntil: number | null;
  /** The user stopped loading. */
  cancelled: boolean;
  cancel: () => void;
  /** Continues with the missing pages. */
  load: () => void;
  /** Reads the list again as soon as it is wanted. */
  reload: () => void;
}

const NOTHING = { entries: null, complete: false, loadedAt: null };
/** Working through thousands of entries takes time, so not every page is shown on its own. */
const SHOW_MS = 1000;

/** Loads a list while it is `wanted` and keeps it in memory only. Loading stops with `wanted` and continues with the missing page. */
export function usePagedList<T>(create: () => ResumableList<T>, wanted: boolean): PagedList<T> {
  const [shown, setShown] = useState<ShownList<T>>(NOTHING);
  const [finished, setFinished] = useState(false);
  const [cancelled, setCancelled] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [received, setReceived] = useState(0);
  const [throttledUntil, setThrottled] = useState<number | null>(null);
  /** Counts the reloads, so that a reload also replaces a list that is being read. */
  const [round, setRound] = useState(0);
  const current = useRef<ResumableList<T> | null>(null);

  const loading = wanted && !finished && !cancelled && problem === null;
  useEffect(() => {
    if (!loading) return undefined;
    const controller = new AbortController();
    const { signal } = controller;
    const list = (current.current ??= create());
    let shownAt = 0;
    const show = () => {
      shownAt = Date.now();
      const entries = list.count > 0 ? list.items : null;
      setShown((state) => (state.complete ? state : { ...NOTHING, entries }));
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
        setShown({ entries, complete: true, loadedAt: new Date() });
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
  }, [create, loading, round]);

  const cancel = useCallback(() => setCancelled(true), []);
  const load = useCallback(() => {
    setCancelled(false);
    setProblem(null);
  }, []);
  const reload = useCallback(() => {
    current.current = null;
    setReceived(0);
    setFinished(false);
    setRound((value) => value + 1);
    load();
  }, [load]);

  return { shown, loading, problem, received, throttledUntil, cancelled, cancel, load, reload };
}
