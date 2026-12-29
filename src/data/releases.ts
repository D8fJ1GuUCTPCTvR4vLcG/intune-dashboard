import type { ReleaseCatalog } from '../domain/types';

export const RELEASE_DATA_MAX_AGE_DAYS = 7;

export async function loadReleaseCatalog(signal: AbortSignal): Promise<ReleaseCatalog> {
  const response = await fetch(`${import.meta.env.BASE_URL}data/windows-releases.json`, { signal, cache: 'no-cache' });
  if (!response.ok) throw new Error(`Release data: HTTP ${response.status}`);
  return (await response.json()) as ReleaseCatalog;
}

export const isOutdated = (catalog: { generatedAt: string }, now: Date): boolean =>
  now.getTime() - Date.parse(catalog.generatedAt) > RELEASE_DATA_MAX_AGE_DAYS * 86_400_000;
