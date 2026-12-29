// CSV and Excel export of the current view. Both formats share one column definition.
import { csvCell } from './csv';
import { versionName } from './patch';
import type { Device } from './types';

export type Cell = string | number | null;

export interface ExportLabels {
  level: (device: Device) => string;
  risk: (device: Device) => string;
  compliance: (device: Device) => string;
  threat: (device: Device) => string;
  edition: (device: Device) => string;
  companySource: (device: Device) => string;
  ownership: (device: Device) => string;
}

interface Column {
  header: string;
  /** Width in Excel, in characters. */
  width: number;
  value: (device: Device) => Cell;
}

/** Support article of an update. */
export const kbUrl = (kb: string): string => `https://support.microsoft.com/help/${kb.replace(/\D/g, '')}`;

export const exportColumns = (labels: ExportLabels, tenant: string | null): Column[] => [
  { header: 'Gerät', width: 22, value: (d) => d.name },
  { header: 'Firma', width: 22, value: (d) => d.company },
  { header: 'Quelle der Firma', width: 24, value: labels.companySource },
  { header: 'Mandant', width: 20, value: () => tenant },
  { header: 'Benutzer (UPN)', width: 30, value: (d) => d.upn },
  { header: 'Benutzername', width: 20, value: (d) => d.user },
  { header: 'Betriebssystem', width: 14, value: (d) => d.osFamily },
  { header: 'Windows-Version', width: 20, value: versionName },
  { header: 'Edition', width: 20, value: labels.edition },
  { header: 'Build', width: 14, value: (d) => d.build },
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
  { header: 'Gründe', width: 60, value: (d) => d.updateRisk?.reasons.map((reason) => reason.text).join('; ') ?? null },
  { header: 'Bedrohungsstatus (Intune)', width: 24, value: labels.threat },
  { header: 'Seriennummer', width: 18, value: (d) => d.serialNumber },
  { header: 'Hersteller', width: 16, value: (d) => d.manufacturer },
  { header: 'Modell', width: 22, value: (d) => d.model },
  { header: 'Besitz', width: 13, value: labels.ownership },
  { header: 'Intune-Geräte-ID', width: 38, value: (d) => d.id },
];

export const exportRows = (devices: readonly Device[], columns: Column[]): Cell[][] => [
  columns.map((column) => column.header),
  ...devices.map((device) => columns.map((column) => column.value(device))),
];

/** The byte order mark makes Excel read the file as UTF-8. */
export const toCsv = (rows: readonly Cell[][], separator: ',' | ';'): string =>
  `\uFEFF${rows.map((row) => row.map((cell) => csvCell(cell, separator)).join(separator)).join('\r\n')}\r\n`;
