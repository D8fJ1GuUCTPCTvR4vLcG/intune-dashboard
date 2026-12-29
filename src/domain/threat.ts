import type { ThreatLevel } from './types';

const LEVELS: Record<string, ThreatLevel> = {
  compromised: 'high',
  highSeverity: 'high',
  mediumSeverity: 'medium',
  lowSeverity: 'low',
  secured: 'none',
};

/** Maps Intune's partnerReportedThreatState. States without a health report stay unknown. */
export const threatLevel = (state: string | null | undefined): ThreatLevel => LEVELS[state ?? ''] ?? 'unknown';
