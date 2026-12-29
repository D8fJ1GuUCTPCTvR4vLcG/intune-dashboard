import { resolveCompany } from './company';
import { resolveEdition } from './edition';
import type { PatchEvaluator } from './patch';
import { computeUpdateRisk, STALE_DAYS } from './risk';
import { threatLevel } from './threat';
import type { Device, RawDevice } from './types';

const MISSING = 'Unbekannt';
/** Intune reports year 1 for devices that never synced. */
const validDate = (value: string | null | undefined) => (value && !value.startsWith('0001') ? value : null);

const DAY = 86_400_000;

export interface DeviceContext {
  evaluate: PatchEvaluator;
  releasesKnown: boolean;
  companies: ReadonlyMap<string, string>;
  skus: ReadonlyMap<string, number>;
  /** Current time in milliseconds. */
  now: number;
}

function daysSince(value: string | null, now: number): number | null {
  const time = value === null ? NaN : Date.parse(value);
  return Number.isNaN(time) ? null : Math.max(0, Math.floor((now - time) / DAY));
}

export function toDevice(raw: RawDevice, { evaluate, releasesKnown, companies, skus, now }: DeviceContext): Device {
  const edition = resolveEdition(skus.get(raw.id));
  const patch = evaluate(raw.osVersion, edition);
  const lastSync = validDate(raw.lastSyncDateTime);
  const daysSinceSync = daysSince(lastSync, now);
  const device = {
    id: raw.id,
    entraDeviceId: raw.azureADDeviceId ?? '',
    name: raw.deviceName?.trim() || MISSING,
    user: raw.userDisplayName?.trim() || raw.userPrincipalName?.trim() || 'Kein Benutzer',
    upn: raw.userPrincipalName?.trim() ?? '',
    ...resolveCompany(raw.userId ? companies.get(raw.userId) : null, raw.deviceCategoryDisplayName),
    manufacturer: raw.manufacturer?.trim() || MISSING,
    model: raw.model?.trim() || MISSING,
    serialNumber: raw.serialNumber?.trim() ?? '',
    ownership: raw.managedDeviceOwnerType ?? 'unknown',
    osFamily: patch.osFamily,
    featureVersion: patch.featureVersion,
    build: patch.build,
    edition,
    patchLevel: patch.level,
    monthsBehind: patch.monthsBehind,
    supported: patch.supported,
    supportEnd: patch.supportEnd,
    patchNote: patch.note,
    patchMonth: patch.release?.month ?? null,
    kb: patch.release?.kb ?? null,
    kbDate: patch.release?.date ?? null,
    latestBuild: patch.latestBuild,
    latestKb: patch.latestKb,
    compliance: raw.complianceState ?? 'unknown',
    threat: threatLevel(raw.partnerReportedThreatState),
    threatState: raw.partnerReportedThreatState ?? 'unknown',
    lastSync,
    daysSinceSync,
    stale: daysSinceSync === null || daysSinceSync > STALE_DAYS,
  };
  return { ...device, updateRisk: releasesKnown ? computeUpdateRisk(device) : null };
}
