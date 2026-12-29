import type { AuthService } from '../auth/service';
import type { Feature } from '../auth/scopes';
import type { RawAlert } from '../domain/alerts';
import type { RawApp } from '../domain/apps';
import type { BiosCatalog } from '../domain/bios';
import type { Snapshot } from '../domain/snapshots';
import type { RawDevice, ReleaseCatalog } from '../domain/types';
import { fetchBiosVersion, fetchDeviceApps, fetchSkuNumbers } from '../graph/beta';
import type { GraphOptions } from '../graph/client';
import { fetchAlerts, fetchAppDevices, fetchCompanies, fetchDetectedApps, fetchDevices, fetchTenantName } from '../graph/endpoints';
import { loadBiosCatalog } from './biosCatalog';
import { deleteSnapshots, loadSnapshots, saveSnapshot } from './history';
import { loadReleaseCatalog } from './releases';

export interface LoadContext {
  signal: AbortSignal;
  onThrottle: (seconds: number) => void;
}

/** Everything the dashboard reads. Implemented by Microsoft Graph and by the demo data. */
export interface DataSource {
  tenantId: string;
  /** Acquires a core token, which also reveals the optional permissions that are already granted. */
  prepare: (forceRefresh: boolean) => Promise<void>;
  isGranted: (feature: Feature) => boolean;
  catalog: (signal: AbortSignal) => Promise<ReleaseCatalog>;
  tenantName: (context: LoadContext) => Promise<string | null>;
  devices: (context: LoadContext, onProgress: (count: number) => void) => Promise<RawDevice[]>;
  skus: (context: LoadContext) => Promise<Map<string, number>>;
  companies: (userIds: Set<string>, context: LoadContext) => Promise<Map<string, string>>;
  alerts: (context: LoadContext) => Promise<{ items: RawAlert[]; truncated: boolean }>;
  /** Newest BIOS versions that Lenovo publishes. Only loaded when needed, like the installed versions. */
  biosCatalog: (signal: AbortSignal) => Promise<BiosCatalog>;
  /** Installed BIOS version of one device, or null if Intune does not know it. */
  biosVersion: (deviceId: string, context: LoadContext) => Promise<string | null>;
  /** Apps of the whole tenant, one entry per version. Like all app data only loaded when needed. */
  detectedApps: (context: LoadContext, onProgress: (count: number) => void) => Promise<RawApp[]>;
  /** Devices of one entry. */
  appDevices: (entryId: string, context: LoadContext) => Promise<Pick<RawDevice, 'id' | 'deviceName'>[]>;
  /** Apps of one device. */
  deviceApps: (deviceId: string, context: LoadContext) => Promise<RawApp[]>;
  history: {
    load: () => Promise<Snapshot[]>;
    save: (snapshot: Snapshot) => Promise<void>;
    clear: () => Promise<void>;
  };
}

export function createGraphSource(auth: AuthService, tenantId: string): DataSource {
  const options = (feature: Feature, context: LoadContext): GraphOptions => ({
    ...context,
    getToken: (forceRefresh) => auth.getToken(feature, forceRefresh),
  });
  return {
    tenantId,
    prepare: async (forceRefresh) => {
      await auth.getToken('core', forceRefresh);
    },
    isGranted: auth.isGranted,
    catalog: loadReleaseCatalog,
    tenantName: (context) => fetchTenantName(options('core', context)),
    devices: (context, onProgress) => fetchDevices(options('core', context), onProgress),
    skus: (context) => fetchSkuNumbers(options('core', context)),
    companies: (userIds, context) => fetchCompanies(userIds, options('company', context)),
    alerts: (context) => fetchAlerts(options('alerts', context)),
    biosCatalog: loadBiosCatalog,
    biosVersion: (deviceId, context) => fetchBiosVersion(deviceId, options('core', context)),
    detectedApps: (context, onProgress) => fetchDetectedApps(options('core', context), onProgress),
    appDevices: (entryId, context) => fetchAppDevices(entryId, options('core', context)),
    deviceApps: (deviceId, context) => fetchDeviceApps(deviceId, options('core', context)),
    history: {
      load: () => loadSnapshots(tenantId),
      save: saveSnapshot,
      clear: () => deleteSnapshots(tenantId),
    },
  };
}
