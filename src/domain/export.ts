// CSV and Excel export of the current view. Both formats share one column definition.
import type { I18n } from '../i18n/i18n';
import { latestFor, mismatchOf, type AppleRating } from './appleRating';
import type { App, AppVersion } from './apps';
import { ageInDays, biosName, type DeviceBios } from './bios';
import { csvCell } from './csv';
import { productNameOf, type PlatformDevice } from './platforms';
import type { Device } from './types';

export type Cell = string | number | null;

type Texts = Pick<I18n, 't' | 'text'>;

/** Names of values that the user interface shows as well. */
export interface ExportLabels {
  /** Name or value, or the text for a missing one. */
  known: (value: string) => string;
  os: (device: Device) => string;
  version: (device: Device) => string;
  level: (device: Device) => string;
  risk: (device: Device) => string;
  compliance: (device: Device) => string;
  threat: (device: Device) => string;
  edition: (device: Device) => string;
  companySource: (device: Device) => string;
  ownership: (device: Device) => string;
}

export interface Column<T> {
  header: string;
  /** Width in Excel, in characters. */
  width: number;
  value: (item: T) => Cell;
}

/** Support article of an update. */
export const kbUrl = (kb: string): string => `https://support.microsoft.com/help/${kb.replace(/\D/g, '')}`;

export const exportColumns = ({ t, text }: Texts, labels: ExportLabels, tenant: string | null): Column<Device>[] => [
  { header: t('field.device'), width: 22, value: (d) => labels.known(d.name) },
  { header: t('field.company'), width: 22, value: (d) => labels.known(d.company) },
  { header: t('export.companySource'), width: 24, value: labels.companySource },
  { header: t('field.tenant'), width: 20, value: () => tenant },
  { header: t('export.upn'), width: 30, value: (d) => d.upn },
  { header: t('export.userName'), width: 20, value: (d) => d.user },
  { header: t('field.os'), width: 14, value: labels.os },
  { header: t('field.windowsVersion'), width: 20, value: labels.version },
  { header: t('field.edition'), width: 20, value: labels.edition },
  { header: t('field.build'), width: 14, value: (d) => labels.known(d.build) },
  { header: t('field.patchMonth'), width: 11, value: (d) => d.patchMonth },
  { header: t('field.monthsBehind'), width: 10, value: (d) => d.monthsBehind },
  { header: t('field.patchLevel'), width: 17, value: labels.level },
  { header: t('export.installedKb'), width: 16, value: (d) => d.kb },
  { header: t('export.latestBuild'), width: 14, value: (d) => d.latestBuild },
  { header: t('export.latestKb'), width: 12, value: (d) => d.latestKb },
  { header: t('export.latestKbLink'), width: 44, value: (d) => d.latestKb && kbUrl(d.latestKb) },
  { header: t('export.supported'), width: 12, value: (d) => t(`export.supported.${d.supported === null ? 'unknown' : d.supported ? 'yes' : 'no'}`) },
  { header: t('field.supportEnd'), width: 12, value: (d) => (d.supportEnd === 'ended' ? t('value.ended') : d.supportEnd) },
  { header: t('field.lastSync'), width: 22, value: (d) => d.lastSync },
  { header: t('export.daysSinceSync'), width: 12, value: (d) => d.daysSinceSync },
  { header: t('field.compliance'), width: 16, value: labels.compliance },
  { header: t('field.updateRiskCalculated'), width: 12, value: (d) => d.updateRisk?.score ?? null },
  { header: t('export.riskLevel'), width: 14, value: labels.risk },
  { header: t('export.reasons'), width: 60, value: (d) => d.updateRisk?.reasons.map((reason) => text(reason.text)).join('; ') ?? null },
  { header: t('field.threatIntune'), width: 24, value: labels.threat },
  { header: t('field.serialNumber'), width: 18, value: (d) => d.serialNumber },
  { header: t('field.manufacturer'), width: 16, value: (d) => labels.known(d.manufacturer) },
  { header: t('field.model'), width: 22, value: (d) => labels.known(d.model) },
  { header: t('field.ownership'), width: 13, value: labels.ownership },
  { header: t('field.intuneDeviceId'), width: 38, value: (d) => d.id },
];

export interface PlatformExportLabels {
  known: (value: string) => string;
  managedBy: (device: PlatformDevice) => string;
  ownership: (device: PlatformDevice) => string;
  compliance: (device: PlatformDevice) => string;
  /** Product name, or why there is none. */
  productName: (device: PlatformDevice) => string;
}

/** What the version status is based on. Says for each device whether its product name was loaded, because a CSV file has no second sheet. */
function matchText({ t }: Pick<Texts, 't'>, device: PlatformDevice): string {
  const by = device.rating?.match.by;
  const mismatch = mismatchOf(device);
  const reasons = [mismatch && t(`mismatch.${mismatch}`, { name: productNameOf(device) }), device.rating?.match.contradiction && t('match.contradiction')].filter(Boolean).join(' ');
  return [by && t(`match.${by}`), reasons].filter(Boolean).join(': ');
}

/** Columns of the version status. The names of estimated values say so. */
function versionColumns({ t, text }: Texts, statusOf: (rating: AppleRating) => string): Record<'table' | 'details', Column<PlatformDevice>[]> {
  const rated = (value: (rating: AppleRating) => Cell) => ({ rating }: PlatformDevice) => (rating ? value(rating) : null);
  return {
    table: [
      { header: t('field.versionStatus'), width: 34, value: ({ rating }) => (rating ? statusOf(rating) : t('apple.noData')) },
      { header: t('field.latestVersion'), width: 14, value: rated((rating) => latestFor(rating)?.version ?? null) },
      { header: t('export.daysBehind'), width: 14, value: rated((rating) => (rating.behind === 'none' ? 0 : rating.behindDays)) },
    ],
    details: [
      { header: t('export.behindSince'), width: 14, value: rated((rating) => rating.behindSince) },
      { header: t('export.installedReleased'), width: 14, value: rated((rating) => rating.installed?.date ?? null) },
      { header: t('export.installedAge'), width: 14, value: rated((rating) => rating.installedDays) },
      { header: t('apple.latestOfMajor'), width: 14, value: rated((rating) => rating.latestOfMajor?.version ?? null) },
      { header: t('apple.latestForModel'), width: 14, value: rated((rating) => rating.latestForModel?.version ?? (rating.status === 'notAssessable' ? null : t('versionStatus.unknownModel'))) },
      { header: t('apple.latestOverall'), width: 14, value: rated((rating) => rating.latestOverall?.version ?? null) },
      { header: t('apple.lastSecurity'), width: 14, value: rated((rating) => rating.lastSecurity) },
      { header: t('field.match'), width: 60, value: (device) => matchText({ t }, device) },
      { header: t('export.versionReason'), width: 70, value: rated(({ reason, notes }) => [reason, ...notes].map(text).join(' ')) },
    ],
  };
}

/** The columns of the table in the same order, followed by the details. Only Apple devices have a version status. */
export function platformExportColumns(texts: Texts, labels: PlatformExportLabels, statusOf: ((rating: AppleRating) => string) | null = null): Column<PlatformDevice>[] {
  const { t } = texts;
  const version = statusOf ? versionColumns(texts, statusOf) : { table: [], details: [] };
  const model: Column<PlatformDevice>[] = statusOf
    ? [
        { header: t('field.productName'), width: 20, value: labels.productName },
        { header: t('field.marketingName'), width: 38, value: ({ rating }) => rating?.match.marketingName ?? null },
      ]
    : [];
  return [
    { header: t('field.device'), width: 22, value: (d) => labels.known(d.name) },
    { header: t('field.managedBy'), width: 18, value: labels.managedBy },
    { header: t('field.ownership'), width: 13, value: labels.ownership },
    { header: t('field.compliance'), width: 16, value: labels.compliance },
    { header: t('field.osVersion'), width: 22, value: (d) => labels.known(d.osVersion) },
    { header: t('field.lastSync'), width: 22, value: (d) => d.lastSync ?? t('value.never') },
    { header: t('field.model'), width: 22, value: (d) => labels.known(d.model) },
    ...model,
    { header: t('field.serialNumber'), width: 18, value: (d) => d.serialNumber || t('value.notAvailable') },
    ...version.table,
    { header: t('field.primaryUser'), width: 30, value: (d) => d.upn || d.user },
    { header: t('field.company'), width: 22, value: (d) => labels.known(d.company) },
    { header: t('field.manufacturer'), width: 16, value: (d) => labels.known(d.manufacturer) },
    ...version.details,
    { header: t('field.intuneDeviceId'), width: 38, value: (d) => d.id },
  ];
}

export interface BiosExportLabels {
  known: (value: string) => string;
  status: (item: DeviceBios) => string;
  severity: (item: DeviceBios) => string;
  supportUrl: (item: DeviceBios) => string | null;
}

export const biosExportColumns = ({ t, text }: Texts, labels: BiosExportLabels, tenant: string | null, today: string): Column<DeviceBios>[] => [
  { header: t('field.device'), width: 22, value: ({ device }) => labels.known(device.name) },
  { header: t('field.company'), width: 22, value: ({ device }) => labels.known(device.company) },
  { header: t('field.tenant'), width: 20, value: () => tenant },
  { header: t('export.upn'), width: 30, value: ({ device }) => device.upn },
  { header: t('export.userName'), width: 20, value: ({ device }) => device.user },
  { header: t('export.modelIntune'), width: 18, value: ({ device }) => labels.known(device.model) },
  { header: t('export.modelLenovo'), width: 30, value: (item) => item.modelName },
  { header: t('field.machineType'), width: 13, value: (item) => item.machineType },
  { header: t('field.serialNumber'), width: 18, value: ({ device }) => device.serialNumber },
  { header: t('field.installedBios'), width: 22, value: (item) => item.installed },
  { header: t('field.latestBios'), width: 20, value: (item) => item.latest && biosName(item.latest) },
  { header: t('field.released'), width: 13, value: (item) => item.latest?.date ?? null },
  { header: t('export.daysSinceRelease'), width: 13, value: (item) => ageInDays(item.latest?.date ?? null, today) },
  { header: t('field.severityLenovo'), width: 16, value: labels.severity },
  { header: t('field.biosStatus'), width: 26, value: labels.status },
  { header: t('export.note'), width: 60, value: (item) => item.note && text(item.note) },
  { header: t('field.lastSync'), width: 22, value: ({ device }) => device.lastSync },
  { header: t('export.lenovoSupport'), width: 60, value: labels.supportUrl },
  { header: t('field.intuneDeviceId'), width: 38, value: ({ device }) => device.id },
];

/** Entries of the whole tenant that were loaded before the list was complete. */
export interface PartialTenant {
  loaded: number;
}

export interface EvaluatedSelection {
  selected: number;
  /** Devices whose apps are known. */
  evaluated: number;
  failed: number;
  empty: number;
}

/** What the figures of the apps view cover. Null stands for the whole tenant. */
export type AppsScope = EvaluatedSelection | PartialTenant | null;

/** The basis is part of every row, because a CSV file has no second sheet. */
export function basisOf({ t }: Pick<I18n, 't'>, scope: AppsScope): string {
  if (!scope) return t('export.basis.tenant');
  if ('loaded' in scope) return t('export.basis.tenantPreliminary', { number: scope.loaded });
  const { selected, evaluated, failed } = scope;
  return t(evaluated + failed < selected ? 'export.basis.preliminary' : 'export.basis.selection', { checked: evaluated, number: selected });
}

export interface AppVersionRow {
  app: App;
  version: AppVersion;
}

export const appExportColumns = ({ t }: Texts, specified: (value: string) => string, basis: string): Column<AppVersionRow>[] => [
  { header: t('field.app'), width: 40, value: ({ app }) => specified(app.name) },
  { header: t('field.publisher'), width: 30, value: ({ app }) => specified(app.publisher) },
  { header: t('field.version'), width: 20, value: ({ version }) => specified(version.version) },
  { header: t('export.deviceCount'), width: 14, value: ({ version }) => version.installations },
  { header: t('export.basis'), width: 50, value: () => basis },
];

/** Device with an app version. The device is null if the device list does not contain it. */
export interface AppDeviceRow {
  id: string;
  name: string;
  device: Device | null;
}

export const appDeviceExportColumns = ({ t }: Texts, labels: Pick<ExportLabels, 'known' | 'version'>, app: { name: string; publisher: string; version: string }, basis: string): Column<AppDeviceRow>[] => [
  { header: t('field.device'), width: 22, value: ({ name }) => labels.known(name) },
  { header: t('field.company'), width: 22, value: ({ device }) => device && labels.known(device.company) },
  { header: t('export.upn'), width: 30, value: ({ device }) => device && device.upn },
  { header: t('export.userName'), width: 20, value: ({ device }) => device && device.user },
  { header: t('field.windowsVersion'), width: 20, value: ({ device }) => device && labels.version(device) },
  { header: t('field.build'), width: 14, value: ({ device }) => device && labels.known(device.build) },
  { header: t('field.lastSync'), width: 22, value: ({ device }) => device && device.lastSync },
  { header: t('field.app'), width: 40, value: () => app.name },
  { header: t('field.publisher'), width: 30, value: () => app.publisher },
  { header: t('field.version'), width: 20, value: () => app.version },
  { header: t('export.basis'), width: 50, value: () => basis },
  { header: t('export.note'), width: 26, value: ({ device }) => (device ? null : t('apps.devices.notListed')) },
  { header: t('field.intuneDeviceId'), width: 38, value: ({ id }) => id },
];

export const exportRows = <T>(items: readonly T[], columns: Column<T>[]): Cell[][] => [
  columns.map((column) => column.header),
  ...items.map((item) => columns.map((column) => column.value(item))),
];

/** The byte order mark makes Excel read the file as UTF-8. */
export const toCsv = (rows: readonly Cell[][], separator: ',' | ';'): string =>
  `\uFEFF${rows.map((row) => row.map((cell) => csvCell(cell, separator)).join(separator)).join('\r\n')}\r\n`;
