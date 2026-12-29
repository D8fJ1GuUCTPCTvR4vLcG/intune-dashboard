import { DEMO_ALERTS } from '../demo/alerts';
import { NO_MACHINE_TYPE } from '../domain/biosView';
import type { BiosStatus } from '../domain/bios';
import { versionName } from '../domain/patch';
import type { I18n } from '../i18n/i18n';
import { UNKNOWN_MONTH, type FilterKey, type SeverityKey, type View } from '../domain/view';
import { UNKNOWN, type AlertSeverity, type AlertStatus, type CompanySource, type Device, type Edition, type OsFamily, type PatchLevel, type SecurityAlert, type SupportEnd, type ThreatLevel, type UpdateRiskLevel } from '../domain/types';

export type Tone = 'good' | 'warning' | 'serious' | 'critical' | 'neutral' | 'info';

/** Status colours always appear together with an icon and the label. */
export interface Status {
  label: string;
  tone: Tone;
}

export const PATCH_LABELS: Record<PatchLevel, Status> = {
  current: { label: 'Aktuell', tone: 'good' },
  behind1: { label: '1 Monat zurück', tone: 'warning' },
  behind2: { label: '2 Monate zurück', tone: 'serious' },
  behind3plus: { label: '3+ Monate zurück', tone: 'critical' },
  unknown: { label: 'Unbekannt', tone: 'neutral' },
};

export const UPDATE_RISK_LABELS: Record<UpdateRiskLevel, Status> = {
  low: { label: 'Niedrig', tone: 'good' },
  medium: { label: 'Mittel', tone: 'warning' },
  high: { label: 'Hoch', tone: 'serious' },
  critical: { label: 'Kritisch', tone: 'critical' },
};

export const THREAT_LEVEL_LABELS: Record<ThreatLevel, Status> = {
  high: { label: 'Hoch', tone: 'critical' },
  medium: { label: 'Mittel', tone: 'serious' },
  low: { label: 'Niedrig', tone: 'warning' },
  none: { label: 'Keine Bedrohung', tone: 'good' },
  unknown: { label: 'Nicht gemeldet', tone: 'neutral' },
};

export const SEVERITY_LABELS: Record<AlertSeverity, Status> = {
  high: { label: 'Hoch', tone: 'critical' },
  medium: { label: 'Mittel', tone: 'serious' },
  low: { label: 'Niedrig', tone: 'warning' },
  informational: { label: 'Information', tone: 'info' },
  unknown: { label: 'Unbekannt', tone: 'neutral' },
};

export const ALERT_STATUS_LABELS: Record<AlertStatus, string> = {
  new: 'Neu',
  inProgress: 'In Bearbeitung',
  resolved: 'Gelöst',
  unknown: 'Unbekannt',
};

/** Titles come from Microsoft and stay as they are. Only the demo has titles of its own. */
export function alertTitle({ t }: I18n, { title }: Pick<SecurityAlert, 'title'>): string {
  const demo = DEMO_ALERTS.find((key) => key === title);
  return demo ? t(demo) : title || t('alert.untitled');
}

export const BIOS_LABELS: Record<BiosStatus, Status> = {
  current: { label: 'Aktuell', tone: 'good' },
  outdated: { label: 'Veraltet', tone: 'critical' },
  incomparable: { label: 'Nicht vergleichbar', tone: 'warning' },
  notInCatalog: { label: 'Modell nicht im Katalog', tone: 'neutral' },
  noData: { label: 'Keine BIOS-Daten in Intune', tone: 'neutral' },
  failed: { label: 'Abruf fehlgeschlagen', tone: 'serious' },
};

/** Severity of a BIOS update as stated by Lenovo. */
export const BIOS_SEVERITY_LABELS: Record<SeverityKey, Status> = {
  critical: { label: 'Kritisch', tone: 'critical' },
  recommended: { label: 'Empfohlen', tone: 'warning' },
  optional: { label: 'Optional', tone: 'info' },
  unknown: { label: 'Nicht angegeben', tone: 'neutral' },
};

const COMPLIANCE: Record<string, Status> = {
  compliant: { label: 'Konform', tone: 'good' },
  noncompliant: { label: 'Nicht konform', tone: 'critical' },
  inGracePeriod: { label: 'Toleranzperiode', tone: 'warning' },
  conflict: { label: 'Konflikt', tone: 'serious' },
  error: { label: 'Fehler', tone: 'serious' },
  configManager: { label: 'Configuration Manager', tone: 'info' },
};
export const complianceStatus = (value: string): Status => COMPLIANCE[value] ?? PATCH_LABELS.unknown;

export const THREAT_LABELS: Record<string, string> = {
  activated: 'Aktiviert, noch kein Bericht',
  deactivated: 'Deaktiviert',
  secured: 'Geschützt',
  lowSeverity: 'Geringe Bedrohung',
  mediumSeverity: 'Mittlere Bedrohung',
  highSeverity: 'Hohe Bedrohung',
  unresponsive: 'Reagiert nicht',
  compromised: 'Kompromittiert',
  misconfigured: 'Fehlkonfiguriert',
};

export const EDITION_LABELS: Record<Edition, string> = {
  consumer: 'Home / Pro',
  enterprise: 'Enterprise / Education',
  ltsc: 'Enterprise LTSC',
  iotLtsc: 'IoT Enterprise LTSC',
  unknown: 'Unbekannt',
};

export const COMPANY_SOURCE_LABELS: Record<CompanySource, string> = {
  user: 'Hauptbenutzer (Entra ID)',
  category: 'Gerätekategorie (Intune)',
  none: 'Keine Quelle',
};

export const OWNERSHIP_LABELS: Record<string, string> = { company: 'Unternehmen', personal: 'Privat' };

export const FILTER_LABELS: Record<FilterKey, string> = {
  company: 'Firma',
  version: 'Windows-Version',
  build: 'Windows-Build',
  manufacturer: 'Hersteller',
  os: 'Betriebssystem',
  status: 'Patchstand',
  month: 'Patchmonat',
  risk: 'Update-Risiko',
  threat: 'Bedrohungsstatus',
  bios: 'BIOS-Status',
  severity: 'BIOS-Schweregrad',
  machine: 'Maschinentyp',
};

export const VIEW_LABELS: Record<View, string> = {
  overview: 'Übersicht',
  patches: 'Updates',
  bios: 'BIOS',
  alerts: 'Sicherheit',
  permissions: 'Berechtigungen',
};

/** Name or value for display. Missing ones are neutral in the data. */
export const orUnknown = (value: string): string => value || 'Unbekannt';
export const osLabel = (os: OsFamily): string => (os === 'other' ? 'Andere' : os);
/** "Windows 11 24H2", also for devices whose version is unknown. */
export const versionLabelOf = ({ featureVersion, osFamily }: Pick<Device, 'featureVersion' | 'osFamily'>): string =>
  versionName(featureVersion) ?? `${osLabel(osFamily)} (Version unbekannt)`;
export const fullBuild = (build: string): string => (build === UNKNOWN ? orUnknown(build) : `10.0.${build}`);
export const hardwareLabel = ({ manufacturer, model }: Pick<Device, 'manufacturer' | 'model'>): string => `${orUnknown(manufacturer)} ${orUnknown(model)}`;

const numberFormat = new Intl.NumberFormat('de-DE');
const percentFormat = new Intl.NumberFormat('de-DE', { style: 'percent', maximumFractionDigits: 1 });
const dateFormat = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium' });
const dateTimeFormat = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
const monthFormat = new Intl.DateTimeFormat('de-DE', { month: 'short', year: 'numeric', timeZone: 'UTC' });

export const formatNumber = (value: number): string => numberFormat.format(value);
export const formatPercent = (part: number, total: number): string => (total > 0 ? percentFormat.format(part / total) : '–');

const toDate = (value: string | Date | null): Date | null => {
  const date = typeof value === 'string' ? new Date(value) : value;
  return date && !Number.isNaN(date.getTime()) ? date : null;
};
export const formatDate = (value: string | null): string => {
  const date = toDate(value);
  return date ? dateFormat.format(date) : '–';
};
export const formatDateTime = (value: string | Date | null): string => {
  const date = toDate(value);
  return date ? dateTimeFormat.format(date) : '–';
};
export const formatMonth = (value: string | null): string => {
  const date = toDate(value && `${value}-01T00:00:00Z`);
  return date ? monthFormat.format(date) : '–';
};

export const monthLabel = (month: string): string => (month === UNKNOWN_MONTH ? 'Unbekannt' : formatMonth(month));

export const supportEndLabel = (end: SupportEnd): string => (end === 'ended' ? 'beendet' : end === null ? '–' : formatDate(end));

/** Text for a filter value in chips. */
export function filterValueLabel(key: FilterKey, value: string): string {
  switch (key) {
    case 'status':
      return PATCH_LABELS[value as PatchLevel].label;
    case 'risk':
      return UPDATE_RISK_LABELS[value as UpdateRiskLevel].label;
    case 'threat':
      return THREAT_LEVEL_LABELS[value as ThreatLevel].label;
    case 'bios':
      return BIOS_LABELS[value as BiosStatus].label;
    case 'severity':
      return BIOS_SEVERITY_LABELS[value as SeverityKey].label;
    case 'machine':
      return value === NO_MACHINE_TYPE ? 'Nicht zuordenbar' : value;
    case 'month':
      return monthLabel(value);
    case 'version':
      return versionKeyLabel(value);
    case 'os':
      return osLabel(value as OsFamily);
    default:
      return orUnknown(value);
  }
}

/** "vor 3 Tagen" or "heute". */
export const formatAge = (days: number | null): string => (days === null ? '–' : relativeFormat.format(-days, 'day'));

/** "24H2 (Windows 11)" becomes "Windows 11 24H2". */
export const versionKeyLabel = (key: string): string => versionName(key) ?? orUnknown(key);

const relativeFormat = new Intl.RelativeTimeFormat('de-DE', { numeric: 'auto' });

export function relativeTime(value: string | Date | null, now = Date.now()): string {
  const date = toDate(value);
  if (!date) return 'nie';
  const minutes = Math.max(0, Math.round((now - date.getTime()) / 60_000));
  if (minutes < 1) return 'gerade eben';
  if (minutes < 60) return relativeFormat.format(-minutes, 'minute');
  if (minutes < 36 * 60) return relativeFormat.format(-Math.round(minutes / 60), 'hour');
  return relativeFormat.format(-Math.floor(minutes / 1440), 'day');
}
