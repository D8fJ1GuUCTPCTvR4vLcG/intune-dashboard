import { lenovoSupportUrl, type BiosCatalog, type DeviceBios } from '../domain/bios';
import { severityOf } from '../domain/biosView';
import { biosExportColumns, exportColumns, exportRows, toCsv, type Cell, type ExportLabels } from '../domain/export';
import { localDay } from '../domain/snapshots';
import type { Device } from '../domain/types';
import { FILTER_KEYS, type ViewState } from '../domain/view';
import type { I18n } from '../i18n/i18n';
import type { ExportFormat } from './FilterBar';
import {
  BIOS_LABELS,
  BIOS_SEVERITY_LABELS,
  COMPANY_SOURCE_LABELS,
  complianceStatus,
  EDITION_LABELS,
  FILTER_LABELS,
  filterValueLabel,
  formatDateTime,
  formatNumber,
  orUnknown,
  osLabel,
  OWNERSHIP_LABELS,
  PATCH_LABELS,
  THREAT_LEVEL_LABELS,
  UPDATE_RISK_LABELS,
  versionLabelOf,
} from './labels';

const labelsOf = (context: ExportContext): ExportLabels => ({
  text: (message) => context.i18n.text(message),
  known: orUnknown,
  os: (device) => osLabel(device.osFamily),
  version: versionLabelOf,
  level: (device) => PATCH_LABELS[device.patchLevel].label,
  risk: (device) => (device.updateRisk ? UPDATE_RISK_LABELS[device.updateRisk.level].label : ''),
  compliance: (device) => complianceStatus(device.compliance).label,
  threat: (device) => THREAT_LEVEL_LABELS[device.threat].label,
  edition: (device) => EDITION_LABELS[device.edition],
  companySource: (device) => COMPANY_SOURCE_LABELS[device.companySource],
  ownership: (device) => OWNERSHIP_LABELS[device.ownership] ?? 'Unbekannt',
});

interface ExportContext {
  state: ViewState;
  tenantName: string | null;
  refreshedAt: Date | null;
  demo: boolean;
  i18n: I18n;
}

function describe({ state, tenantName, refreshedAt, demo }: ExportContext, count: number, notes: [string, string][]): [string, string][] {
  const filters = FILTER_KEYS.filter((key) => state[key].length > 0).map((key): [string, string] => [`Filter: ${FILTER_LABELS[key]}`, state[key].map((value) => filterValueLabel(key, value)).join(', ')]);
  if (state.sync !== 'any') filters.push(['Filter: Synchronisierung', state.sync === 'stale' ? 'Ohne aktuelle Synchronisierung' : 'Synchronisiert aktuell']);
  if (state.unsupported) filters.push(['Filter: Support', 'Nur nicht unterstützte Versionen']);
  if (state.q.trim()) filters.push(['Suche', state.q]);
  return [
    ['Erstellt am', formatDateTime(new Date())],
    ['Stand der Gerätedaten', formatDateTime(refreshedAt)],
    ['Mandant', tenantName ?? 'Name nicht verfügbar'],
    ['Datenquelle', demo ? 'Demo-Daten: Alle Geräte und Benutzer sind erfunden' : 'Microsoft Intune (Microsoft Graph)'],
    ['Geräte', formatNumber(count)],
    ...(filters.length > 0 ? filters : ([['Filter', 'Keine']] as [string, string][])),
    ...notes,
    ['Version des Dashboards', __APP_VERSION__],
  ];
}

/** Both lists are expected to be filtered and sorted. */
export function exportDevices(format: ExportFormat, devices: readonly Device[], context: ExportContext): Promise<void> {
  const columns = exportColumns(labelsOf(context), context.tenantName);
  const about = describe(context, devices.length, [
    ['Hinweis zur KB', 'Aus Build und Revision abgeleitet. Intune liefert kein vollständiges Inventar.'],
    ['Hinweis zum Update-Risiko', 'Vom Dashboard berechnet, keine Bewertung von Microsoft Defender.'],
  ]);
  return save(format, 'windows-geraete', exportRows(devices, columns), columns.map((column) => column.width), about, context.demo);
}

export function exportBios(format: ExportFormat, items: readonly DeviceBios[], catalog: BiosCatalog | null, context: ExportContext): Promise<void> {
  const labels = {
    text: context.i18n.text,
    known: orUnknown,
    status: ({ status, pending }: DeviceBios) => (status ? BIOS_LABELS[status].label : pending ? 'Noch nicht geprüft' : 'Lenovo-Katalog nicht verfügbar'),
    severity: (item: DeviceBios) => {
      const severity = severityOf(item);
      return severity ? BIOS_SEVERITY_LABELS[severity].label : '';
    },
    // The machine types of the demo do not exist.
    supportUrl: ({ machineType }: DeviceBios) => (machineType && !context.demo ? lenovoSupportUrl(machineType) : null),
  };
  const columns = biosExportColumns(labels, context.tenantName, localDay(new Date()));
  const pending = items.filter((item) => item.pending).length;
  const about = describe(context, items.length, [
    ['Stand der Lenovo-Daten', formatDateTime(catalog?.generatedAt ?? null)],
    ...(pending > 0 ? ([['Unvollständig', `${formatNumber(pending)} Geräte waren beim Export noch nicht geprüft`]] as [string, string][]) : []),
    ['Hinweis zum installierten BIOS', 'Intune aktualisiert Hardwaredaten laut Microsoft nur alle sieben Tage.'],
  ]);
  return save(format, 'lenovo-bios', exportRows(items, columns), columns.map((column) => column.width), about, context.demo);
}

async function save(format: ExportFormat, name: string, rows: Cell[][], widths: number[], about: [string, string][], demo: boolean): Promise<void> {
  let blob: Blob;
  if (format === 'xlsx') {
    // Loaded on demand, because most visits do not export anything.
    const { toXlsx } = await import('../domain/xlsx');
    const content = toXlsx(rows, widths, about);
    blob = new Blob([new Uint8Array(content)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  } else {
    blob = new Blob([toCsv(rows, format === 'csv-comma' ? ',' : ';')], { type: 'text/csv;charset=utf-8' });
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${name}-${demo ? 'demo-' : ''}${localDay(new Date())}.${format === 'xlsx' ? 'xlsx' : 'csv'}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
