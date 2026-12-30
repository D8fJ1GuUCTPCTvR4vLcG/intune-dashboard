import { useCallback, useEffect, useState } from 'preact/hooks';
import type { AppleCatalog } from '../domain/appleVersions';
import type { DataSource } from './source';
import type { Loadable } from './useDashboard';

export async function loadAppleCatalog(signal: AbortSignal): Promise<AppleCatalog> {
  const response = await fetch(`${import.meta.env.BASE_URL}data/apple-releases.json`, { signal, cache: 'no-cache' });
  if (!response.ok) throw new Error(`Apple data: HTTP ${response.status}`);
  return (await response.json()) as AppleCatalog;
}

export interface AppleData extends Pick<Loadable<AppleCatalog>, 'loading' | 'data'> {
  /** Reads the file again as soon as it is needed. */
  reload: () => void;
}

/** Release data of Apple, which is loaded when it is needed for the first time. */
export function useAppleCatalog(source: DataSource, needed: boolean): AppleData {
  const [state, setState] = useState<Pick<AppleData, 'loading' | 'data'>>({ loading: true, data: null });
  const [attempt, setAttempt] = useState(0);
  const missing = state.data === null;
  useEffect(() => {
    if (!needed || !missing) return undefined;
    const controller = new AbortController();
    const { signal } = controller;
    setState({ loading: true, data: null });
    source.appleCatalog(signal).then(
      (data) => !signal.aborted && setState({ loading: false, data }),
      () => !signal.aborted && setState({ loading: false, data: null }),
    );
    return () => controller.abort();
  }, [source, needed, missing, attempt]);
  const reload = useCallback(() => {
    setState({ loading: true, data: null });
    setAttempt((value) => value + 1);
  }, []);
  return { ...state, reload };
}
