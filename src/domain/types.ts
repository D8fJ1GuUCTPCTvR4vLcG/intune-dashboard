import type { MessageRef } from '../i18n/types';
import type { UpdateRisk } from './risk';

/**
 * Stands for a missing company, manufacturer, model, name, version or build. It is the same in every
 * language and never equals a reported value, because those are trimmed and not empty. The user
 * interface and the exports translate it.
 */
export const UNKNOWN = '';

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

/** Months behind the newest security update. Whether the version is still supported is a separate property. */
export const PATCH_LEVELS = ['current', 'behind1', 'behind2', 'behind3plus', 'unknown'] as const;
export type PatchLevel = (typeof PATCH_LEVELS)[number];

export type OsFamily = 'Windows 11' | 'Windows 10' | 'other';

/** Threat state that a Mobile Threat Defense partner reports to Intune. */
export const THREAT_LEVELS = ['high', 'medium', 'low', 'none', 'unknown'] as const;
export type ThreatLevel = (typeof THREAT_LEVELS)[number];

/** Update risk calculated by this app. */
export const UPDATE_RISK_LEVELS = ['low', 'medium', 'high', 'critical'] as const;
export type UpdateRiskLevel = (typeof UPDATE_RISK_LEVELS)[number];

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
  /** Only requested for platforms other than Windows. */
  managementAgent?: string | null;
}

/** Values that devices of all platforms have. */
export interface BaseDevice {
  id: string;
  entraDeviceId: string;
  /** Like company, manufacturer, model, featureVersion and build, UNKNOWN if it is missing. */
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
  compliance: string;
  lastSync: string | null;
  daysSinceSync: number | null;
  /** No sync for more than STALE_DAYS days, or never. */
  stale: boolean;
}

/** Windows device. */
export interface Device extends BaseDevice {
  osFamily: OsFamily;
  /** For example "24H2 (Windows 11)". */
  featureVersion: string;
  /** For example "26100.4652". */
  build: string;
  edition: Edition;
  patchLevel: PatchLevel;
  monthsBehind: number | null;
  /** Null when the version is unknown or its support depends on an unknown edition. */
  supported: boolean | null;
  supportEnd: SupportEnd;
  /** Why the level is unknown or needs an explanation. */
  patchNote: MessageRef | null;
  patchMonth: string | null;
  /** Derived from build and revision, never reported by Intune. */
  kb: string | null;
  kbDate: string | null;
  /** Newest required update of the device's version. */
  latestBuild: string | null;
  latestKb: string | null;
  threat: ThreatLevel;
  threatState: string;
  /** Null without release data, because the patch level is then unknown for every device. */
  updateRisk: UpdateRisk | null;
}

export type AlertSeverity = 'high' | 'medium' | 'low' | 'informational' | 'unknown';
export type AlertStatus = 'new' | 'inProgress' | 'resolved' | 'unknown';

export interface SecurityAlert {
  id: string;
  /** As sent by Microsoft, or empty. */
  title: string;
  severity: AlertSeverity;
  status: AlertStatus;
  /** As sent by Microsoft, or empty. */
  product: string;
  created: string | null;
  url: string | null;
  /** Host names from the evidence, shown when no managed device matches. */
  hosts: string[];
  deviceIds: string[];
}
