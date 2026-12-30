// All beta dependencies. v1.0 offers none of these values. Everything else works without them.
import type { RawApp } from '../domain/apps';
import type { AppleHardware } from '../domain/platforms';
import { UNKNOWN } from '../domain/types';
import { graphGet, graphList, type GraphOptions } from './client';
import { createPagedLoad, type PagedLoad } from './paged';

/** skuNumber tells Home/Pro, Enterprise and LTSC apart, which have different support ends. */
export async function fetchSkuNumbers(options: GraphOptions): Promise<Map<string, number>> {
  const filter = encodeURIComponent("operatingSystem eq 'Windows'");
  const { items } = await graphList<{ id: string; skuNumber?: number | null }>(
    `/beta/deviceManagement/managedDevices?$select=id,skuNumber&$filter=${filter}`,
    options,
  );
  return new Map(items.flatMap(({ id, skuNumber }) => (skuNumber ? [[id, skuNumber] as const] : [])));
}

interface HardwareInformation {
  systemManagementBIOSVersion?: string | null;
  productName?: string | null;
}

/**
 * Hardware data of one device. The documentation only promises real values of hardwareInformation for a
 * single device with $select; v1.0 has no such property. DeviceManagementManagedDevices.Read.All is enough.
 */
async function fetchHardware(id: string, options: GraphOptions): Promise<HardwareInformation> {
  const { hardwareInformation } = await graphGet<{ hardwareInformation?: HardwareInformation | null }>(
    `/beta/deviceManagement/managedDevices/${encodeURIComponent(id)}?$select=hardwareInformation`,
    options,
  );
  return hardwareInformation ?? {};
}

export const fetchBiosVersion = async (id: string, options: GraphOptions): Promise<string | null> => (await fetchHardware(id, options)).systemManagementBIOSVersion ?? null;

/** Identifier of a Mac, iPhone or iPad such as "iPad8,12", or an empty text. Intune updates it about once a week. */
export async function fetchAppleHardware(id: string, options: GraphOptions): Promise<AppleHardware> {
  const { productName } = await fetchHardware(id, options);
  return { productName: typeof productName === 'string' ? productName.trim() : UNKNOWN };
}

/**
 * Apps that Intune detected on one device. The relationship managedDevice/detectedApps only exists in beta.
 * DeviceManagementManagedDevices.Read.All is enough.
 */
export const listDeviceApps = (id: string): PagedLoad<RawApp> => createPagedLoad(`/beta/deviceManagement/managedDevices/${encodeURIComponent(id)}/detectedApps`);
