export type SupportEnd = string | null;

export interface Release {
  revision: number;
  kb: string | null;
  /** Release date, YYYY-MM-DD. */
  date: string;
  /** Update month as named by Microsoft, YYYY-MM. */
  month: string;
  /** B = Patch Tuesday, OOB = out-of-band, C/D = optional preview. */
  type: string | null;
  hotpatch?: boolean;
}

export interface WindowsVersion {
  product: string;
  version: string;
  build: number;
  /** Last supported day, "ended", or null where the channel does not exist. */
  support: { consumer: SupportEnd; enterprise: SupportEnd; ltsc: SupportEnd; iotLtsc: SupportEnd };
  releases: Release[];
}

export interface ReleaseCatalog {
  generatedAt: string;
  sources: string[];
  versions: WindowsVersion[];
}

export type Edition = 'consumer' | 'enterprise' | 'ltsc' | 'iotLtsc' | 'unknown';

export const PATCH_LEVELS = ['current', 'behind1', 'behind2', 'unsupported', 'unknown'] as const;
export type PatchLevel = (typeof PATCH_LEVELS)[number];

export const RISK_LEVELS = ['high', 'medium', 'low', 'none', 'unknown'] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];

export type CompanySource = 'user' | 'category' | 'none';

/** The subset of the Graph v1.0 managedDevice that the app requests. */
export interface RawDevice {
  id: string;
  deviceName?: string | null;
  userId?: string | null;
  userDisplayName?: string | null;
  userPrincipalName?: string | null;
  manufacturer?: string | null;
  model?: string | null;
  serialNumber?: string | null;
  managedDeviceOwnerType?: string | null;
  operatingSystem?: string | null;
  osVersion?: string | null;
  complianceState?: string | null;
  lastSyncDateTime?: string | null;
  deviceCategoryDisplayName?: string | null;
  partnerReportedThreatState?: string | null;
  azureADDeviceId?: string | null;
}

export interface Device {
  id: string;
  entraDeviceId: string;
  name: string;
  user: string;
  upn: string;
  company: string;
  companySource: CompanySource;
  manufacturer: string;
  model: string;
  serialNumber: string;
  /** company, personal or unknown. */
  ownership: string;
  /** For example "24H2 (Windows 11)". */
  featureVersion: string;
  /** For example "26100.4652". */
  build: string;
  edition: Edition;
  patchLevel: PatchLevel;
  /** Why the level is unknown or needs an explanation. */
  patchNote: string;
  patchMonth: string | null;
  /** Derived from build and revision, never reported by Intune. */
  kb: string | null;
  kbDate: string | null;
  compliance: string;
  risk: RiskLevel;
  threatState: string;
  lastSync: string | null;
}

export type AlertSeverity = 'high' | 'medium' | 'low' | 'informational' | 'unknown';
export type AlertStatus = 'new' | 'inProgress' | 'resolved' | 'unknown';

export interface SecurityAlert {
  id: string;
  title: string;
  severity: AlertSeverity;
  status: AlertStatus;
  product: string;
  created: string | null;
  url: string | null;
  /** Host names from the evidence, shown when no managed device matches. */
  hosts: string[];
  deviceIds: string[];
}
