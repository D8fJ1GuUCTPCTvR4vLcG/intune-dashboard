import { exportColumns, exportRows, toCsv, type ExportLabels } from '../domain/export';
import { localDay } from '../domain/snapshots';
import type { Device } from '../domain/types';
import { LIST_KEYS, type ViewState } from '../domain/view';
import type { ExportFormat } from './FilterBar';
import {
  COMPANY_SOURCE_LABELS,
  complianceStatus,
  EDITION_LABELS,
  FILTER_LABELS,
  filterValueLabel,
  formatDateTime,
  formatNumber,
  OWNERSHIP_LABELS,
  PATCH_LABELS,
  THREAT_LEVEL_LABELS,
  UPDATE_RISK_LABELS,
} from './labels';

const LABELS: ExportLabels = {
  level: (device) => PATCH_LABELS[device.patchLevel].label,
  risk: (device) => (device.updateRisk ? UPDATE_RISK_LABELS[device.updateRisk.level].label : ''),
  compliance: (device) => complianceStatus(device.compliance).label,
  threat: (device) => THREAT_LEVEL_LABELS[device.threat].label,
  edition: (device) => EDITION_LABELS[device.edition],
  companySource: (device) => COMPANY_SOURCE_LABELS[device.companySource],
  ownership: (device) => OWNERSHIP_LABELS[device.ownership] ?? 'Unbekannt',
};

interface ExportContext {
  /** Filtered and sorted. */
  devices: Device[];
  state: ViewState;
  tenantName: string | null;
  refreshedAt: Date | null;
  demo: boolean;
}

function describe({ devices, state, tenantName, refreshedAt, demo }: ExportContext): [string, string][] {
  const filters = LIST_KEYS.filter((key) => state[key].length > 0).map((key): [string, string] => [`Filter: ${FILTER_LABELS[key]}`, state[key].map((value) => filterValueLabel(key, value)).join(', ')]);
  if (state.sync !== 'any') filters.push(['Filter: Synchronisierung', state.sync === 'stale' ? 'Ohne aktuelle Synchronisierung' : 'Synchronisiert aktuell']);
  if (state.unsupported) filters.push(['Filter: Support', 'Nur nicht unterstützte Versionen']);
  if (state.q.trim()) filters.push(['Suche', state.q]);
  return [
    ['Erstellt am', formatDateTime(new Date())],
    ['Stand der Gerätedaten', formatDateTime(refreshedAt)],
    ['Mandant', tenantName ?? 'Name nicht verfügbar'],
    ['Datenquelle', demo ? 'Demo-Daten: Alle Geräte und Benutzer sind erfunden' : 'Microsoft Intune (Microsoft Graph)'],
    ['Geräte', formatNumber(devices.length)],
    ...(filters.length > 0 ? filters : ([['Filter', 'Keine']] as [string, string][])),
    ['Hinweis zur KB', 'Aus Build und Revision abgeleitet. Intune liefert kein vollständiges Inventar.'],
    ['Hinweis zum Update-Risiko', 'Vom Dashboard berechnet, keine Bewertung von Microsoft Defender.'],
    ['Version des Dashboards', __APP_VERSION__],
  ];
}

export async function exportDevices(format: ExportFormat, context: ExportContext): Promise<void> {
  const columns = exportColumns(LABELS, context.tenantName);
  const rows = exportRows(context.devices, columns);
  let blob: Blob;
  if (format === 'xlsx') {
    // Loaded on demand, because most visits do not export anything.
    const { toXlsx } = await import('../domain/xlsx');
    const content = toXlsx(rows, columns.map((column) => column.width), describe(context));
    blob = new Blob([new Uint8Array(content)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  } else {
    blob = new Blob([toCsv(rows, format === 'csv-comma' ? ',' : ';')], { type: 'text/csv;charset=utf-8' });
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `windows-geraete-${context.demo ? 'demo-' : ''}${localDay(new Date())}.${format === 'xlsx' ? 'xlsx' : 'csv'}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
