// All beta dependencies. v1.0 offers neither value. Everything else works without them.
import { graphGet, graphList, type GraphOptions } from './client';

/** skuNumber tells Home/Pro, Enterprise and LTSC apart, which have different support ends. */
export async function fetchSkuNumbers(options: GraphOptions): Promise<Map<string, number>> {
  const filter = encodeURIComponent("operatingSystem eq 'Windows'");
  const { items } = await graphList<{ id: string; skuNumber?: number | null }>(
    `/beta/deviceManagement/managedDevices?$select=id,skuNumber&$filter=${filter}`,
    options,
  );
  return new Map(items.flatMap(({ id, skuNumber }) => (skuNumber ? [[id, skuNumber] as const] : [])));
}

/**
 * BIOS version of one device. The documentation only promises real values of hardwareInformation for a
 * single device with $select; v1.0 has no such property. DeviceManagementManagedDevices.Read.All is enough.
 */
export async function fetchBiosVersion(id: string, options: GraphOptions): Promise<string | null> {
  const { hardwareInformation } = await graphGet<{ hardwareInformation?: { systemManagementBIOSVersion?: string | null } | null }>(
    `/beta/deviceManagement/managedDevices/${encodeURIComponent(id)}?$select=hardwareInformation`,
    options,
  );
  return hardwareInformation?.systemManagementBIOSVersion ?? null;
}
