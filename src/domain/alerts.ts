import type { AlertSeverity, AlertStatus, Device, SecurityAlert } from './types';

export interface RawAlert {
  id: string;
  title?: string | null;
  severity?: string | null;
  status?: string | null;
  productName?: string | null;
  serviceSource?: string | null;
  createdDateTime?: string | null;
  alertWebUrl?: string | null;
  evidence?: RawEvidence[] | null;
}

export interface RawEvidence {
  '@odata.type'?: string;
  azureAdDeviceId?: string | null;
  deviceDnsName?: string | null;
  hostName?: string | null;
}

const SEVERITIES: readonly string[] = ['high', 'medium', 'low', 'informational'];
const STATUSES: readonly string[] = ['new', 'inProgress', 'resolved'];

/** Only links to Microsoft portals are rendered. */
export function safePortalUrl(value: string | null | undefined): string | null {
  if (!value || !URL.canParse(value)) return null;
  const url = new URL(value);
  return url.protocol === 'https:' && url.hostname.endsWith('.microsoft.com') ? url.href : null;
}

export function toAlert(raw: RawAlert): SecurityAlert & { entraDeviceIds: string[] } {
  const devices = (raw.evidence ?? []).filter((item) => item['@odata.type']?.endsWith('.deviceEvidence'));
  const unique = (values: (string | null | undefined)[]) => [...new Set(values.filter((item): item is string => !!item))];
  return {
    id: raw.id,
    title: raw.title ?? 'Ohne Titel',
    severity: (SEVERITIES.includes(raw.severity ?? '') ? raw.severity : 'unknown') as AlertSeverity,
    status: (STATUSES.includes(raw.status ?? '') ? raw.status : 'unknown') as AlertStatus,
    product: raw.productName ?? raw.serviceSource ?? 'Unbekannt',
    created: raw.createdDateTime ?? null,
    url: safePortalUrl(raw.alertWebUrl),
    hosts: unique(devices.map((item) => item.hostName ?? item.deviceDnsName?.split('.')[0])),
    entraDeviceIds: unique(devices.map((item) => item.azureAdDeviceId?.toLowerCase())),
    deviceIds: [],
  };
}

/** Links by Entra device ID, then by host name if exactly one managed device has that name. */
export function linkAlerts(alerts: (SecurityAlert & { entraDeviceIds: string[] })[], devices: Device[]): SecurityAlert[] {
  const byEntraId = new Map<string, string>();
  const byName = new Map<string, string | null>();
  for (const device of devices) {
    if (device.entraDeviceId) byEntraId.set(device.entraDeviceId.toLowerCase(), device.id);
    const name = device.name.toLowerCase();
    byName.set(name, byName.has(name) ? null : device.id);
  }
  return alerts.map(({ entraDeviceIds, ...alert }) => {
    const direct = entraDeviceIds.map((id) => byEntraId.get(id));
    const matched = direct.some(Boolean) ? direct : alert.hosts.map((host) => byName.get(host.toLowerCase()));
    return { ...alert, deviceIds: [...new Set(matched.filter((id): id is string => !!id))] };
  });
}
