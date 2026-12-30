import type { AppleCatalog } from '../../src/domain/appleVersions';
export interface Minimum {
  earlier: number;
  modelPages: number;
  macs: number;
  rows: number;
  models: number;
  releases: Record<'mac' | 'iphone' | 'ipad', number>;
}
export const SERVICE: string;
export const SUPPORT: string;
export function refresh(options: {
  load: {
    service: () => Promise<unknown>;
    page: (id: string) => Promise<string>;
    lists: (previous: AppleCatalog | null) => Promise<{ boards: Record<string, { DeviceID: string; MarketingName: string }>; names: Record<string, string>[] }>;
  };
  cached: AppleCatalog | null;
  committed: AppleCatalog | null;
  write: (catalog: AppleCatalog) => void;
  now: Date;
  log: (text: string) => void;
  minimum?: Minimum;
}): Promise<AppleCatalog>;
