// CSV and Excel export of the current view. Both formats share one column definition.
import { ageInDays, biosName, type DeviceBios } from './bios';
import type { MessageRef } from '../i18n/types';
import { csvCell } from './csv';
import type { Device } from './types';

export type Cell = string | number | null;

export interface ExportLabels {
  text: (message: MessageRef) => string;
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

export const exportColumns = (labels: ExportLabels, tenant: string | null): Column<Device>[] => [
  { header: 'Gerät', width: 22, value: (d) => labels.known(d.name) },
  { header: 'Firma', width: 22, value: (d) => labels.known(d.company) },
  { header: 'Quelle der Firma', width: 24, value: labels.companySource },
  { header: 'Mandant', width: 20, value: () => tenant },
  { header: 'Benutzer (UPN)', width: 30, value: (d) => d.upn },
  { header: 'Benutzername', width: 20, value: (d) => d.user },
  { header: 'Betriebssystem', width: 14, value: labels.os },
  { header: 'Windows-Version', width: 20, value: labels.version },
  { header: 'Edition', width: 20, value: labels.edition },
  { header: 'Build', width: 14, value: (d) => labels.known(d.build) },
  { header: 'Patchmonat', width: 11, value: (d) => d.patchMonth },
  { header: 'Monate zurück', width: 10, value: (d) => d.monthsBehind },
  { header: 'Patchstand', width: 17, value: labels.level },
  { header: 'Installierte KB (abgeleitet)', width: 16, value: (d) => d.kb },
  { header: 'Neuester Build', width: 14, value: (d) => d.latestBuild },
  { header: 'Neueste KB', width: 12, value: (d) => d.latestKb },
  { header: 'Link zur neuesten KB', width: 44, value: (d) => d.latestKb && kbUrl(d.latestKb) },
  { header: 'Version unterstützt', width: 12, value: (d) => (d.supported === null ? 'unbekannt' : d.supported ? 'ja' : 'nein') },
  { header: 'Supportende', width: 12, value: (d) => (d.supportEnd === 'ended' ? 'beendet' : d.supportEnd) },
  { header: 'Letzte Synchronisierung', width: 22, value: (d) => d.lastSync },
  { header: 'Tage seit Synchronisierung', width: 12, value: (d) => d.daysSinceSync },
  { header: 'Konformität', width: 16, value: labels.compliance },
  { header: 'Update-Risiko (berechnet)', width: 12, value: (d) => d.updateRisk?.score ?? null },
  { header: 'Update-Risikostufe (berechnet)', width: 14, value: labels.risk },
  { header: 'Gründe', width: 60, value: (d) => d.updateRisk?.reasons.map((reason) => labels.text(reason.text)).join('; ') ?? null },
  { header: 'Bedrohungsstatus (Intune)', width: 24, value: labels.threat },
  { header: 'Seriennummer', width: 18, value: (d) => d.serialNumber },
  { header: 'Hersteller', width: 16, value: (d) => labels.known(d.manufacturer) },
  { header: 'Modell', width: 22, value: (d) => labels.known(d.model) },
  { header: 'Besitz', width: 13, value: labels.ownership },
  { header: 'Intune-Geräte-ID', width: 38, value: (d) => d.id },
];

export interface BiosExportLabels {
  text: (message: MessageRef) => string;
  known: (value: string) => string;
  status: (item: DeviceBios) => string;
  severity: (item: DeviceBios) => string;
  supportUrl: (item: DeviceBios) => string | null;
}

export const biosExportColumns = (labels: BiosExportLabels, tenant: string | null, today: string): Column<DeviceBios>[] => [
  { header: 'Gerät', width: 22, value: ({ device }) => labels.known(device.name) },
  { header: 'Firma', width: 22, value: ({ device }) => labels.known(device.company) },
  { header: 'Mandant', width: 20, value: () => tenant },
  { header: 'Benutzer (UPN)', width: 30, value: ({ device }) => device.upn },
  { header: 'Benutzername', width: 20, value: ({ device }) => device.user },
  { header: 'Modell (Intune)', width: 18, value: ({ device }) => labels.known(device.model) },
  { header: 'Modellname (Lenovo)', width: 30, value: (item) => item.modelName },
  { header: 'Maschinentyp', width: 13, value: (item) => item.machineType },
  { header: 'Seriennummer', width: 18, value: ({ device }) => device.serialNumber },
  { header: 'Installiertes BIOS', width: 22, value: (item) => item.installed },
  { header: 'Neuestes BIOS', width: 20, value: (item) => item.latest && biosName(item.latest) },
  { header: 'Veröffentlicht', width: 13, value: (item) => item.latest?.date ?? null },
  { header: 'Tage seit Veröffentlichung', width: 13, value: (item) => ageInDays(item.latest?.date ?? null, today) },
  { header: 'Schweregrad (Lenovo)', width: 16, value: labels.severity },
  { header: 'BIOS-Status', width: 26, value: labels.status },
  { header: 'Hinweis', width: 60, value: (item) => item.note && labels.text(item.note) },
  { header: 'Letzte Synchronisierung', width: 22, value: ({ device }) => device.lastSync },
  { header: 'Lenovo-Support', width: 60, value: labels.supportUrl },
  { header: 'Intune-Geräte-ID', width: 38, value: ({ device }) => device.id },
];

export const exportRows = <T>(items: readonly T[], columns: Column<T>[]): Cell[][] => [
  columns.map((column) => column.header),
  ...items.map((item) => columns.map((column) => column.value(item))),
];

/** The byte order mark makes Excel read the file as UTF-8. */
export const toCsv = (rows: readonly Cell[][], separator: ',' | ';'): string =>
  `\uFEFF${rows.map((row) => row.map((cell) => csvCell(cell, separator)).join(separator)).join('\r\n')}\r\n`;
