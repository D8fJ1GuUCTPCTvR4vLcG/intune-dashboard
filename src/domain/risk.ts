// Update risk, 0 to 100. Calculated by this app from Intune data. It is not a Microsoft Defender score.
//
//   Patch lag       1 month 15, 2 months 35, 3 or more months 55, unknown 30
//   Support ended   25
//   Not synced      more than 7 days 5, more than 14 days 10, more than 30 days 20
//   Compliance      noncompliant, error or conflict 10, unknown or grace period 5
import type { MessageRef } from '../i18n/types';
import { versionName } from './patch';
import type { Device, UpdateRiskLevel } from './types';

export const STALE_DAYS = 14;
/** Points from which the risk is critical. */
export const CRITICAL_FROM = 75;

export interface RiskReason {
  text: MessageRef;
  points: number;
}

export interface UpdateRisk {
  score: number;
  level: UpdateRiskLevel;
  reasons: RiskReason[];
}

export type RiskInput = Pick<Device, 'patchLevel' | 'monthsBehind' | 'supported' | 'osFamily' | 'featureVersion' | 'daysSinceSync' | 'compliance'>;

const COMPLIANCE: Record<string, RiskReason> = {
  noncompliant: { text: ['risk.noncompliant'], points: 10 },
  error: { text: ['risk.complianceError'], points: 10 },
  conflict: { text: ['risk.complianceConflict'], points: 10 },
  unknown: { text: ['risk.complianceUnknown'], points: 5 },
  ingraceperiod: { text: ['risk.gracePeriod'], points: 5 },
};

export function riskLevel(score: number): UpdateRiskLevel {
  if (score >= CRITICAL_FROM) return 'critical';
  if (score >= 50) return 'high';
  return score >= 25 ? 'medium' : 'low';
}

export function computeUpdateRisk(device: RiskInput): UpdateRisk {
  const reasons: RiskReason[] = [];
  const add = (points: number, ...text: MessageRef) => reasons.push({ points, text });

  switch (device.patchLevel) {
    case 'behind1':
      add(15, 'risk.behind1');
      break;
    case 'behind2':
      add(35, 'risk.behind2');
      break;
    case 'behind3plus':
      if (device.monthsBehind === null) add(55, 'risk.behind3plus');
      else add(55, 'risk.behindMonths', { count: device.monthsBehind });
      break;
    case 'unknown':
      add(30, 'risk.patchUnknown');
      break;
    case 'current':
      break;
  }

  if (device.supported === false) {
    if (device.osFamily === 'Windows 10') add(25, 'risk.windows10Ended');
    else add(25, 'risk.versionEnded', { version: versionName(device.featureVersion) ?? device.osFamily });
  }

  const days = device.daysSinceSync;
  if (days === null) add(0, 'risk.neverSynced');
  else if (days > 30) add(20, 'risk.notSynced', { count: days });
  else if (days > STALE_DAYS) add(10, 'risk.notSynced', { count: days });
  else if (days > 7) add(5, 'risk.lastSync', { count: days });

  const compliance = COMPLIANCE[device.compliance.toLowerCase()];
  if (compliance) reasons.push(compliance);

  const score = Math.min(100, reasons.reduce((sum, { points }) => sum + points, 0));
  return { score, level: riskLevel(score), reasons };
}
