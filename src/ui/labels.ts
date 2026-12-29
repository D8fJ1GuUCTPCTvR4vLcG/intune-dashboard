import type { FilterKey, View } from '../domain/filters';
import type { AlertSeverity, AlertStatus, CompanySource, Edition, PatchLevel, ThreatLevel } from '../domain/types';

/** Status colours always appear together with the icon and the label. */
export interface Status {
  label: string;
  tone: 'good' | 'warning' | 'serious' | 'critical' | 'neutral';
  icon: string;
}

export const PATCH_LABELS: Record<PatchLevel, Status> = {
  current: { label: 'Aktuell', tone: 'good', icon: '✓' },
  behind1: { label: '1 Monat zurück', tone: 'warning', icon: '!' },
  behind2: { label: '2 Monate zurück', tone: 'serious', icon: '‼' },
  behind3plus: { label: '3+ Monate zurück', tone: 'critical', icon: '✕' },
  unknown: { label: 'Unbekannt', tone: 'neutral', icon: '?' },
};

export const THREAT_LEVEL_LABELS: Record<ThreatLevel, Status> = {
  high: { label: 'Hoch', tone: 'critical', icon: '✕' },
  medium: { label: 'Mittel', tone: 'serious', icon: '‼' },
  low: { label: 'Niedrig', tone: 'warning', icon: '!' },
  none: { label: 'Kein Risiko', tone: 'good', icon: '✓' },
  unknown: { label: 'Nicht gemeldet', tone: 'neutral', icon: '?' },
};

export const SEVERITY_LABELS: Record<AlertSeverity, Status> = {
  high: { label: 'Hoch', tone: 'critical', icon: '✕' },
  medium: { label: 'Mittel', tone: 'serious', icon: '‼' },
  low: { label: 'Niedrig', tone: 'warning', icon: '!' },
  informational: { label: 'Information', tone: 'neutral', icon: 'i' },
  unknown: { label: 'Unbekannt', tone: 'neutral', icon: '?' },
};

export const ALERT_STATUS_LABELS: Record<AlertStatus, string> = {
  new: 'Neu',
  inProgress: 'In Bearbeitung',
  resolved: 'Gelöst',
  unknown: 'Unbekannt',
};

const COMPLIANCE: Record<string, Status> = {
  compliant: { label: 'Konform', tone: 'good', icon: '✓' },
  noncompliant: { label: 'Nicht konform', tone: 'critical', icon: '✕' },
  inGracePeriod: { label: 'Toleranzperiode', tone: 'warning', icon: '!' },
  conflict: { label: 'Konflikt', tone: 'serious', icon: '‼' },
  error: { label: 'Fehler', tone: 'serious', icon: '‼' },
  configManager: { label: 'Configuration Manager', tone: 'neutral', icon: 'i' },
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
};

export const VIEW_LABELS: Record<View, string> = {
  overview: 'Übersicht',
  devices: 'Geräte',
  patches: 'Patches',
  trend: 'Verlauf',
  risk: 'Risiko',
  alerts: 'Alarme',
  permissions: 'Berechtigungen',
};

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
