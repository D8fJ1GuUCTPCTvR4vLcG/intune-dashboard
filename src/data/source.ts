import type { AuthService } from '../auth/service';
import type { Feature } from '../auth/scopes';
import type { RawAlert } from '../domain/alerts';
import type { AppleCatalog } from '../domain/appleVersions';
import type { RawApp } from '../domain/apps';
import type { BiosCatalog } from '../domain/bios';
import type { Snapshot } from '../domain/snapshots';
import type { AppleHardware } from '../domain/platforms';
import type { RawDevice, ReleaseCatalog } from '../domain/types';
import { fetchAppleHardware, fetchBiosVersion, fetchSkuNumbers, listDeviceApps } from '../graph/beta';
import { PATIENCE, type GraphOptions } from '../graph/client';
import { fetchAlerts, fetchCompanies, fetchDevices, fetchTenantName, listAppDevices, listDetectedApps, listAllDevices } from '../graph/endpoints';
import type { PagedLoad } from '../graph/paged';
import { createThrottle } from '../graph/throttle';
import { loadAppleCatalog } from './appleCatalog';
import { loadBiosCatalog } from './biosCatalog';
import { deleteSnapshots, loadSnapshots, saveSnapshot } from './history';
import { loadReleaseCatalog } from './releases';

export interface LoadContext {
  signal: AbortSignal;
  onThrottle: (seconds: number) => void;
  /** Milliseconds until a throttled request gives up. */
  patience?: number;
}

/** A list that keeps the received pages, so that loading can stop and continue. */
export type ResumableList<T> = PagedLoad<T, LoadContext>;

/** Everything the dashboard reads. Implemented by Microsoft Graph and by the demo data. */
export interface DataSource {
  tenantId: string;
  /** Acquires a core token, which also reveals the optional permissions that are already granted. */
  prepare: (forceRefresh: boolean) => Promise<void>;
  isGranted: (feature: Feature) => boolean;
  catalog: (signal: AbortSignal) => Promise<ReleaseCatalog>;
  tenantName: (context: LoadContext) => Promise<string | null>;
  devices: (context: LoadContext, onProgress: (count: number) => void) => Promise<RawDevice[]>;
  /** Devices of all platforms, including Windows. Only loaded when needed. */
  allDevices: () => ResumableList<RawDevice>;
  skus: (context: LoadContext) => Promise<Map<string, number>>;
  companies: (userIds: Set<string>, context: LoadContext) => Promise<Map<string, string>>;
  alerts: (context: LoadContext) => Promise<{ items: RawAlert[]; truncated: boolean }>;
  /** Newest BIOS versions that Lenovo publishes. Only loaded when needed, like the installed versions. */
  biosCatalog: (signal: AbortSignal) => Promise<BiosCatalog>;
  /** Versions that Apple publishes. Only loaded when needed. */
  appleCatalog: (signal: AbortSignal) => Promise<AppleCatalog>;
  /** Installed BIOS version of one device, or null if Intune does not know it. */
  biosVersion: (deviceId: string, context: LoadContext) => Promise<string | null>;
  /** Hardware data of one Mac, iPhone or iPad. Only loaded when needed. */
  appleHardware: (deviceId: string, context: LoadContext) => Promise<AppleHardware>;
  /** Apps of the whole tenant, one entry per version. Like all app data only loaded when needed. */
  detectedApps: () => ResumableList<RawApp>;
  /** Devices of one entry. */
  appDevices: (entryId: string) => ResumableList<Pick<RawDevice, 'id' | 'deviceName'>>;
  /** Apps of one device. */
  deviceApps: (deviceId: string) => ResumableList<RawApp>;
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
  // Intune throttles all requests of the app together. The other services of Graph have limits of their own.
  const throttle = createThrottle();
  const intune = (context: LoadContext): GraphOptions => ({ ...options('core', context), throttle });
  const patient = <T>(list: PagedLoad<T>): ResumableList<T> => ({
    get count() {
      return list.count;
    },
    get items() {
      return list.items;
    },
    load: (context, onPage) => list.load(intune({ patience: PATIENCE, ...context }), onPage),
  });
  return {
    tenantId,
    prepare: async (forceRefresh) => {
      await auth.getToken('core', forceRefresh);
    },
    isGranted: auth.isGranted,
    catalog: loadReleaseCatalog,
    tenantName: (context) => fetchTenantName(options('core', context)),
    devices: (context, onProgress) => fetchDevices(intune(context), onProgress),
    allDevices: () => patient(listAllDevices()),
    skus: (context) => fetchSkuNumbers(intune(context)),
    companies: (userIds, context) => fetchCompanies(userIds, options('company', context)),
    alerts: (context) => fetchAlerts(options('alerts', context)),
    biosCatalog: loadBiosCatalog,
    appleCatalog: loadAppleCatalog,
    biosVersion: (deviceId, context) => fetchBiosVersion(deviceId, intune(context)),
    appleHardware: (deviceId, context) => fetchAppleHardware(deviceId, intune(context)),
    detectedApps: () => patient(listDetectedApps()),
    appDevices: (entryId) => patient(listAppDevices(entryId)),
    deviceApps: (deviceId) => patient(listDeviceApps(deviceId)),
    history: {
      load: () => loadSnapshots(tenantId),
      save: saveSnapshot,
      clear: () => deleteSnapshots(tenantId),
    },
  };
}
