import { resolveCompany } from './company';
import { resolveEdition } from './edition';
import type { PatchEvaluator } from './patch';
import { riskFromThreatState } from './risk';
import type { Device, RawDevice } from './types';

const MISSING = 'Unbekannt';
/** Intune reports year 1 for devices that never synced. */
const validDate = (value: string | null | undefined) => (value && !value.startsWith('0001') ? value : null);

export function toDevice(
  raw: RawDevice,
  evaluate: PatchEvaluator,
  companies: ReadonlyMap<string, string>,
  skus: ReadonlyMap<string, number>,
): Device {
  const edition = resolveEdition(skus.get(raw.id));
  const patch = evaluate(raw.osVersion, edition);
  return {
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
    featureVersion: patch.featureVersion,
    build: patch.build,
    edition,
    patchLevel: patch.level,
    patchNote: patch.note,
    patchMonth: patch.release?.month ?? null,
    kb: patch.release?.kb ?? null,
    kbDate: patch.release?.date ?? null,
    compliance: raw.complianceState ?? 'unknown',
    risk: riskFromThreatState(raw.partnerReportedThreatState),
    threatState: raw.partnerReportedThreatState ?? 'unknown',
    lastSync: validDate(raw.lastSyncDateTime),
  };
}
