// Names and status colours of values with a fixed meaning.
import { DEMO_ALERTS } from '../demo/alerts';
import type { BehindKey, MatchKey, VersionStatus } from '../domain/appleRating';
import type { BiosStatus } from '../domain/bios';
import { NO_MACHINE_TYPE } from '../domain/biosView';
import { versionName } from '../domain/patch';
import { MANAGED_BY, productNameOf, type PlatformDevice } from '../domain/platforms';
import { UNKNOWN, type AlertSeverity, type Device, type OsFamily, type PatchLevel, type SecurityAlert, type SupportEnd, type ThreatLevel, type UpdateRiskLevel } from '../domain/types';
import { UNKNOWN_MONTH, type FilterKey, type SeverityKey } from '../domain/view';
import type { I18n } from '../i18n/i18n';
import type { PlainKey } from '../i18n/types';

export type Tone = 'good' | 'warning' | 'serious' | 'critical' | 'neutral' | 'info';

/** Status colours always appear together with an icon and the label. */
export interface Status {
  label: string;
  tone: Tone;
}

export const PATCH_TONES: Record<PatchLevel, Tone> = { current: 'good', behind1: 'warning', behind2: 'serious', behind3plus: 'critical', unknown: 'neutral' };
export const patchStatus = ({ t }: I18n, level: PatchLevel): Status => ({ label: t(`patch.${level}`), tone: PATCH_TONES[level] });

export const UPDATE_RISK_TONES: Record<UpdateRiskLevel, Tone> = { low: 'good', medium: 'warning', high: 'serious', critical: 'critical' };
export const updateRiskStatus = ({ t }: I18n, level: UpdateRiskLevel): Status => ({ label: t(`updateRisk.${level}`), tone: UPDATE_RISK_TONES[level] });

const THREAT_TONES: Record<ThreatLevel, Tone> = { high: 'critical', medium: 'serious', low: 'warning', none: 'good', unknown: 'neutral' };
export const threatStatus = ({ t }: I18n, level: ThreatLevel): Status => ({ label: t(`threat.${level}`), tone: THREAT_TONES[level] });

const ALERT_TONES: Record<AlertSeverity, Tone> = { high: 'critical', medium: 'serious', low: 'warning', informational: 'info', unknown: 'neutral' };
export const alertSeverityStatus = ({ t }: I18n, severity: AlertSeverity): Status => ({ label: t(`alertSeverity.${severity}`), tone: ALERT_TONES[severity] });

const BIOS_TONES: Record<BiosStatus, Tone> = { current: 'good', outdated: 'critical', incomparable: 'warning', notInCatalog: 'neutral', noData: 'neutral', failed: 'serious' };
export const biosStatusOf = ({ t }: I18n, status: BiosStatus): Status => ({ label: t(`biosStatus.${status}`), tone: BIOS_TONES[status] });

const VERSION_TONES: Record<VersionStatus, Tone> = { current: 'good', latestOfMajor: 'warning', outdated: 'serious', unsupported: 'critical', notAssessable: 'neutral' };
/** Rating of a macOS, iOS or iPadOS version. */
export const versionStatusOf = ({ t }: I18n, status: VersionStatus): Status => ({ label: t(`versionStatus.${status}`), tone: VERSION_TONES[status] });

const BIOS_SEVERITY_TONES: Record<SeverityKey, Tone> = { critical: 'critical', recommended: 'warning', optional: 'info', unknown: 'neutral' };
/** Severity of a BIOS update as stated by Lenovo. */
export const biosSeverityStatus = ({ t }: I18n, severity: SeverityKey): Status => ({ label: t(`biosSeverity.${severity}`), tone: BIOS_SEVERITY_TONES[severity] });

const COMPLIANCE_TONES = {
  compliant: 'good',
  noncompliant: 'critical',
  inGracePeriod: 'warning',
  conflict: 'serious',
  error: 'serious',
  configManager: 'info',
  unknown: 'neutral',
} as const satisfies Record<string, Tone>;
/** The API can return values that did not exist when this was written. */
export function complianceStatus({ t }: I18n, value: string): Status {
  const key = Object.hasOwn(COMPLIANCE_TONES, value) ? (value as keyof typeof COMPLIANCE_TONES) : 'unknown';
  return { label: t(`compliance.${key}`), tone: COMPLIANCE_TONES[key] };
}

const THREAT_STATES = ['activated', 'deactivated', 'secured', 'lowSeverity', 'mediumSeverity', 'highSeverity', 'unresponsive', 'compromised', 'misconfigured'] as const;
export function threatStateLabel({ t }: I18n, value: string): string {
  const state = THREAT_STATES.find((item) => item === value);
  return state ? t(`threatState.${state}`) : '';
}

export const ownershipLabel = ({ t }: I18n, value: string): string => t(value === 'company' || value === 'personal' ? `ownership.${value}` : 'ownership.unknown');

/** Name in the Intune admin center, or the value of Graph if there is none. */
export function managedByLabel(i18n: I18n, value: string): string {
  const key = MANAGED_BY.find((item) => item === value);
  return key ? i18n.t(`managedBy.${key}`) : orUnknown(i18n, value);
}

/** Product name of an Apple device, or why there is none. */
export function productNameText({ t }: I18n, device: Pick<PlatformDevice, 'hardware'>, loading: boolean): string {
  const { hardware } = device;
  if (hardware === undefined) return t(loading ? 'value.loading' : 'productName.pending');
  return hardware === 'failed' ? t('productName.failed') : productNameOf(device) || t('productName.missing');
}

/** Titles come from Microsoft and stay as they are. Only the demo has titles of its own. */
export function alertTitle({ t }: I18n, { title }: Pick<SecurityAlert, 'title'>): string {
  const demo = DEMO_ALERTS.find((key) => key === title);
  return demo ? t(demo) : title || t('alert.untitled');
}

export const FILTER_LABELS: Record<FilterKey, PlainKey> = {
  company: 'field.company',
  version: 'field.windowsVersion',
  build: 'field.windowsBuild',
  manufacturer: 'field.manufacturer',
  os: 'field.os',
  status: 'field.patchLevel',
  month: 'field.patchMonth',
  risk: 'field.updateRisk',
  threat: 'field.threat',
  bios: 'field.biosStatus',
  severity: 'field.biosSeverity',
  machine: 'field.machineType',
  publisher: 'field.publisher',
  managed: 'field.managedBy',
  ownership: 'field.ownership',
  compliance: 'field.compliance',
  osVersion: 'field.osVersion',
  model: 'field.model',
  versionStatus: 'field.versionStatus',
  behind: 'field.behind',
  productName: 'field.productName',
  match: 'field.match',
};

/** Version or publisher of an app. Intune often states none. */
export const orNotSpecified = ({ t }: I18n, value: string): string => value || t('value.notSpecified');

/** Name or value for display. Missing ones are neutral in the data. */
export const orUnknown = ({ t }: I18n, value: string): string => value || t('value.unknown');
export const osLabel = ({ t }: I18n, os: OsFamily): string => (os === 'other' ? t('value.otherOs') : os);
/** "Windows 11 24H2", also for devices whose version is unknown. */
export const versionLabelOf = (i18n: I18n, { featureVersion, osFamily }: Pick<Device, 'featureVersion' | 'osFamily'>): string =>
  versionName(featureVersion) ?? i18n.t('value.unknownVersion', { os: osLabel(i18n, osFamily) });
/** "24H2 (Windows 11)" becomes "Windows 11 24H2". */
export const versionKeyLabel = (i18n: I18n, key: string): string => versionName(key) ?? orUnknown(i18n, key);
export const fullBuild = (i18n: I18n, build: string): string => (build === UNKNOWN ? orUnknown(i18n, build) : `10.0.${build}`);
export const hardwareLabel = (i18n: I18n, { manufacturer, model }: Pick<Device, 'manufacturer' | 'model'>): string => `${orUnknown(i18n, manufacturer)} ${orUnknown(i18n, model)}`;
export const monthLabel = ({ t, month }: I18n, value: string): string => (value === UNKNOWN_MONTH ? t('value.unknown') : month(value));
export const supportEndLabel = ({ t, date }: I18n, end: SupportEnd): string => (end === 'ended' ? t('value.ended') : date(end));

/** Text for a filter value in lists and chips. */
export function filterValueLabel(i18n: I18n, key: FilterKey, value: string): string {
  switch (key) {
    case 'status':
      return patchStatus(i18n, value as PatchLevel).label;
    case 'risk':
      return updateRiskStatus(i18n, value as UpdateRiskLevel).label;
    case 'threat':
      return threatStatus(i18n, value as ThreatLevel).label;
    case 'bios':
      return biosStatusOf(i18n, value as BiosStatus).label;
    case 'severity':
      return biosSeverityStatus(i18n, value as SeverityKey).label;
    case 'machine':
      return value === NO_MACHINE_TYPE ? i18n.t('filter.noMachineType') : value;
    case 'managed':
      return managedByLabel(i18n, value);
    case 'ownership':
      return ownershipLabel(i18n, value);
    case 'compliance':
      return complianceStatus(i18n, value).label;
    case 'versionStatus':
      return versionStatusOf(i18n, value as VersionStatus).label;
    case 'behind':
      return i18n.t(`behind.${value as BehindKey}`);
    case 'match':
      return i18n.t(`match.${value as MatchKey}`);
    case 'productName':
      return value || i18n.t('value.notAvailable');
    case 'publisher':
      return orNotSpecified(i18n, value);
    case 'month':
      return monthLabel(i18n, value);
    case 'version':
      return versionKeyLabel(i18n, value);
    case 'os':
      return osLabel(i18n, value as OsFamily);
    default:
      return orUnknown(i18n, value);
  }
}
