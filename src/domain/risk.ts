import type { RiskLevel } from './types';

const LEVELS: Record<string, RiskLevel> = {
  compromised: 'high',
  highSeverity: 'high',
  mediumSeverity: 'medium',
  lowSeverity: 'low',
  secured: 'none',
};

/** Maps Intune's partnerReportedThreatState. States without a health report stay unknown. */
export const riskFromThreatState = (state: string | null | undefined): RiskLevel => LEVELS[state ?? ''] ?? 'unknown';
