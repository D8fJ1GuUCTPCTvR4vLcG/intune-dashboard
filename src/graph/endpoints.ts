import type { RawAlert } from '../domain/alerts';
import type { RawApp } from '../domain/apps';
import type { RawDevice } from '../domain/types';
import { GraphError, graphGet, graphList, type GraphOptions, type Page } from './client';
import { createPagedLoad, type PagedLoad } from './paged';

const DEVICE_FIELDS = [
  'id',
  'deviceName',
  'userId',
  'userDisplayName',
  'userPrincipalName',
  'manufacturer',
  'model',
  'serialNumber',
  'managedDeviceOwnerType',
  'operatingSystem',
  'osVersion',
  'complianceState',
  'lastSyncDateTime',
  'deviceCategoryDisplayName',
  'partnerReportedThreatState',
  'azureADDeviceId',
];

/** The threat state is only shown for Windows devices. */
const OTHER_DEVICE_FIELDS = [...DEVICE_FIELDS.filter((field) => field !== 'partnerReportedThreatState'), 'managementAgent'];

const query = (path: string, params: Record<string, string>) =>
  `${path}?${Object.entries(params)
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join('&')}`;

/** Requires DeviceManagementManagedDevices.Read.All. */
export async function fetchDevices(options: GraphOptions, onProgress: (count: number) => void): Promise<RawDevice[]> {
  const load = (filter: Record<string, string>) =>
    graphList<RawDevice>(query('/v1.0/deviceManagement/managedDevices', { $select: DEVICE_FIELDS.join(','), ...filter }), options, {
      onPage: (_, total) => {
        onProgress(total);
        return undefined;
      },
    });
  let result;
  try {
    result = await load({ $filter: "operatingSystem eq 'Windows'" });
  } catch (error) {
    // The v1.0 reference does not guarantee this filter, so fall back to filtering here.
    if (!(error instanceof GraphError) || error.kind !== 'badRequest') throw error;
    result = await load({});
  }
  return result.items.filter((device) => device.operatingSystem?.toLowerCase() === 'windows');
}

/**
 * Devices of all platforms except Windows in one list. Requires DeviceManagementManagedDevices.Read.All.
 * The reference names neither this filter nor all operating systems, so the caller has to check the platform of every
 * device. A list of known names would lose the devices with any other name.
 */
export function listOtherDevices(): PagedLoad<RawDevice> {
  const $select = OTHER_DEVICE_FIELDS.join(',');
  const path = '/v1.0/deviceManagement/managedDevices';
  return createPagedLoad(query(path, { $select, $filter: "operatingSystem ne 'Windows'" }), query(path, { $select }));
}

/**
 * "Discovered apps" of the whole tenant, one entry per version. Requires DeviceManagementManagedDevices.Read.All.
 * The reference names no query parameters for this list, so it is read as it is.
 */
export const listDetectedApps = (): PagedLoad<RawApp> => createPagedLoad('/v1.0/deviceManagement/detectedApps');

/** Devices on which Intune detected one entry of "Discovered apps". */
export function listAppDevices(entryId: string): PagedLoad<Pick<RawDevice, 'id' | 'deviceName'>> {
  const path = `/v1.0/deviceManagement/detectedApps/${encodeURIComponent(entryId)}/managedDevices`;
  // The reference does not guarantee $select here. Without it the answer is only larger.
  return createPagedLoad(query(path, { $select: 'id,deviceName' }), path);
}

const USERS_PER_FILTER = 15;
const FILTER_LIMIT = 300;

/** Requires User.Read.All. Returns the company per user ID for the given users. */
export async function fetchCompanies(userIds: Iterable<string>, options: GraphOptions): Promise<Map<string, string>> {
  type User = { id: string; companyName?: string | null };
  const pending = new Set([...userIds].filter((id) => /^[0-9a-f-]{36}$/i.test(id)));
  const companies = new Map<string, string>();
  const collect = (users: User[]) => {
    for (const user of users) {
      if (pending.delete(user.id) && user.companyName) companies.set(user.id, user.companyName);
    }
  };

  if (pending.size > FILTER_LIMIT) {
    // Reading the directory in pages of 999 needs far fewer requests than one filter per 15 users.
    await graphList<User>(query('/v1.0/users', { $select: 'id,companyName', $top: '999' }), options, {
      onPage: (users) => {
        collect(users);
        return pending.size > 0;
      },
    });
    return companies;
  }
  const ids = [...pending];
  const chunks = Array.from({ length: Math.ceil(ids.length / USERS_PER_FILTER) }, (_, index) =>
    ids.slice(index * USERS_PER_FILTER, (index + 1) * USERS_PER_FILTER),
  );
  const worker = async () => {
    for (let chunk = chunks.shift(); chunk; chunk = chunks.shift()) {
      const filter = `id in (${chunk.map((id) => `'${id}'`).join(',')})`;
      collect((await graphGet<Page<User>>(query('/v1.0/users', { $select: 'id,companyName', $filter: filter }), options)).value);
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return companies;
}

export const ALERT_DAYS = 180;
export const ALERT_LIMIT = 5000;

/** Requires SecurityAlert.Read.All and, for example, the Security Reader role. */
export function fetchAlerts(options: GraphOptions, now = new Date()): Promise<{ items: RawAlert[]; truncated: boolean }> {
  const since = new Date(now.getTime() - ALERT_DAYS * 86_400_000).toISOString();
  return graphList<RawAlert>(query('/v1.0/security/alerts_v2', { $filter: `createdDateTime ge ${since}` }), options, {
    maxItems: ALERT_LIMIT,
  });
}

/** Requires User.Read. */
export async function fetchTenantName(options: GraphOptions): Promise<string | null> {
  const page = await graphGet<Page<{ displayName?: string | null }>>(query('/v1.0/organization', { $select: 'id,displayName' }), options);
  return page.value[0]?.displayName ?? null;
}
