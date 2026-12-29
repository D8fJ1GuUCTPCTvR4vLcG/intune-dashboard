import type { BiosCatalog } from '../domain/bios';

export async function loadBiosCatalog(signal: AbortSignal): Promise<BiosCatalog> {
  const response = await fetch(`${import.meta.env.BASE_URL}data/lenovo-bios.json`, { signal, cache: 'no-cache' });
  if (!response.ok) throw new Error(`BIOS data: HTTP ${response.status}`);
  return (await response.json()) as BiosCatalog;
}
