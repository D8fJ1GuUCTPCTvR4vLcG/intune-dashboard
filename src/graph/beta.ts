// The only beta dependency. skuNumber tells Home/Pro, Enterprise and LTSC apart, which have different
// support ends. v1.0 has no such property. Everything works without it: the edition is then unknown.
import { graphList, type GraphOptions } from './client';

export async function fetchSkuNumbers(options: GraphOptions): Promise<Map<string, number>> {
  const filter = encodeURIComponent("operatingSystem eq 'Windows'");
  const { items } = await graphList<{ id: string; skuNumber?: number | null }>(
    `/beta/deviceManagement/managedDevices?$select=id,skuNumber&$filter=${filter}`,
    options,
  );
  return new Map(items.flatMap(({ id, skuNumber }) => (skuNumber ? [[id, skuNumber] as const] : [])));
}
