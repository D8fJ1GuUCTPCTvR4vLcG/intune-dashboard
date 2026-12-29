// Update risk, 0 to 100. Calculated by this app from Intune data. It is not a Microsoft Defender score.
//
//   Patch lag       1 month 15, 2 months 35, 3 or more months 55, unknown 30
//   Support ended   25
//   Not synced      more than 7 days 5, more than 14 days 10, more than 30 days 20
//   Compliance      noncompliant, error or conflict 10, unknown or grace period 5
import { versionName } from './patch';
import type { Device, UpdateRiskLevel } from './types';

export const STALE_DAYS = 14;

export interface RiskReason {
  text: string;
  points: number;
}

export interface UpdateRisk {
  score: number;
  level: UpdateRiskLevel;
  reasons: RiskReason[];
}

export type RiskInput = Pick<Device, 'patchLevel' | 'monthsBehind' | 'supported' | 'osFamily' | 'featureVersion' | 'daysSinceSync' | 'compliance'>;

const COMPLIANCE: Record<string, RiskReason> = {
  noncompliant: { text: 'Konformität: nicht konform', points: 10 },
  error: { text: 'Konformität: Fehler', points: 10 },
  conflict: { text: 'Konformität: Konflikt', points: 10 },
  unknown: { text: 'Konformität: unbekannt', points: 5 },
  ingraceperiod: { text: 'Konformität: Toleranzperiode', points: 5 },
};

export function riskLevel(score: number): UpdateRiskLevel {
  if (score >= 75) return 'critical';
  if (score >= 50) return 'high';
  return score >= 25 ? 'medium' : 'low';
}

export function computeUpdateRisk(device: RiskInput): UpdateRisk {
  const reasons: RiskReason[] = [];
  const add = (points: number, text: string) => reasons.push({ points, text });

  switch (device.patchLevel) {
    case 'behind1':
      add(15, 'Das neueste monatliche Sicherheitsupdate fehlt');
      break;
    case 'behind2':
      add(35, 'Sicherheitsupdates von 2 Monaten fehlen');
      break;
    case 'behind3plus':
      add(55, `Sicherheitsupdates von ${device.monthsBehind ?? 'mindestens 3'} Monaten fehlen`);
      break;
    case 'unknown':
      add(30, 'Patchstand unbekannt');
      break;
    case 'current':
      break;
  }

  if (device.supported === false) {
    add(25, device.osFamily === 'Windows 10' ? 'Support für Windows 10 beendet (ESU erforderlich)' : `Support für ${versionName(device.featureVersion) ?? device.osFamily} beendet`);
  }

  const days = device.daysSinceSync;
  if (days === null) add(0, 'Noch nie mit Intune synchronisiert');
  else if (days > 30) add(20, `Seit ${days} Tagen nicht mit Intune synchronisiert`);
  else if (days > STALE_DAYS) add(10, `Seit ${days} Tagen nicht mit Intune synchronisiert`);
  else if (days > 7) add(5, `Letzte Synchronisierung vor ${days} Tagen`);

  const compliance = COMPLIANCE[device.compliance.toLowerCase()];
  if (compliance) reasons.push(compliance);

  const score = Math.min(100, reasons.reduce((sum, { points }) => sum + points, 0));
  return { score, level: riskLevel(score), reasons };
}
