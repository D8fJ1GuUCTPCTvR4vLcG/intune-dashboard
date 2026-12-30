import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { platformOf, toPlatformDevice, type PlatformDevice } from '../domain/platforms';
import type { RawDevice } from '../domain/types';
import { NotGrantedError, toProblem, type Problem } from './problems';
import type { DataSource } from './source';
import type { Loadable } from './useDashboard';
import { usePagedList, type PagedList } from './usePagedList';

type Names = ReadonlyMap<string, string>;

export interface PlatformsData {
  list: PagedList<RawDevice>;
  /** Devices with another operating system than Windows, or null as long as there are none. */
  devices: PlatformDevice[] | null;
  /** The companies of the primary users are still being read. */
  companiesLoading: boolean;
  companiesProblem: Problem | null;
  retryCompanies: () => void;
  /** Reads the devices again as soon as one of their views is open. */
  reload: () => void;
}

const NO_NAMES: Names = new Map();

/**
 * Devices with macOS, iOS/iPadOS and Android. One list serves all three views. It is loaded when one of them is opened
 * for the first time, and stays in memory only.
 */
export function usePlatforms(source: DataSource, active: boolean, windowsCompanies: Loadable<Map<string, string>>): PlatformsData {
  const list = usePagedList(source.allDevices, active);
  const { reload: reloadList, loading } = list;
  // The list also contains the Windows devices. Their users were already asked for.
  const all = list.shown.entries;
  const entries = useMemo(() => all?.filter(({ operatingSystem }) => platformOf(operatingSystem) !== 'windows') ?? null, [all]);
  const [companies, setCompanies] = useState<{ of: RawDevice[] | null; names: Names; problem: Problem | null }>({ of: null, names: NO_NAMES, problem: null });
  /** Users whose company was read. Many of them have none. */
  const asked = useRef(new Set<string>());

  // A partial list also gets its companies once loading stops. The companies of the Windows users come first, because most users are the same.
  const companiesLoading = active && entries !== null && !loading && companies.of !== entries;
  const canRead = companiesLoading && !windowsCompanies.loading;
  const known = windowsCompanies.data;
  useEffect(() => {
    if (!canRead) return undefined;
    const controller = new AbortController();
    const { signal } = controller;
    const read = async () => {
      if (!source.isGranted('company')) throw new NotGrantedError();
      const ids = new Set(entries.flatMap(({ userId }) => (userId && !known?.has(userId) && !asked.current.has(userId) ? [userId] : [])));
      const names = ids.size > 0 ? await source.companies(ids, { signal, onThrottle: () => undefined }) : NO_NAMES;
      signal.throwIfAborted();
      const first = asked.current.size === 0;
      for (const id of ids) asked.current.add(id);
      setCompanies((state) => ({ of: entries, names: new Map([...(first ? [] : state.names), ...names]), problem: null }));
    };
    read().catch((error: unknown) => {
      if (!signal.aborted) setCompanies((state) => ({ ...state, of: entries, problem: toProblem(error, 'company') }));
    });
    return () => controller.abort();
  }, [canRead, entries, known, source]);

  const { names } = companies;
  const devices = useMemo(() => {
    if (!entries) return null;
    const context = { companies: new Map([...names, ...(known ?? [])]), now: Date.now() };
    return entries.flatMap((raw) => toPlatformDevice(raw, context) ?? []);
  }, [entries, names, known]);

  const retryCompanies = useCallback(() => setCompanies((state) => ({ ...state, of: null })), []);
  const reload = useCallback(() => {
    asked.current.clear();
    reloadList();
  }, [reloadList]);
  return { list, devices, companiesLoading, companiesProblem: companies.problem, retryCompanies, reload };
}
