import { lenovoSupportUrl, type BiosCatalog, type DeviceBios } from '../domain/bios';
import { severityOf } from '../domain/biosView';
import { biosExportColumns, exportColumns, exportRows, toCsv, type Cell, type ExportLabels } from '../domain/export';
import { localDay } from '../domain/snapshots';
import type { Device } from '../domain/types';
import { FILTER_KEYS, type ViewState } from '../domain/view';
import type { I18n } from '../i18n/i18n';
import type { ExportFormat } from './FilterBar';
import { biosSeverityStatus, biosStatusOf, complianceStatus, FILTER_LABELS, filterValueLabel, orUnknown, osLabel, ownershipLabel, patchStatus, threatStatus, updateRiskStatus, versionLabelOf } from './labels';

const labelsOf = (i18n: I18n): ExportLabels => ({
  known: (value) => orUnknown(i18n, value),
  os: (device) => osLabel(i18n, device.osFamily),
  version: (device) => versionLabelOf(i18n, device),
  level: (device) => patchStatus(i18n, device.patchLevel).label,
  risk: (device) => (device.updateRisk ? updateRiskStatus(i18n, device.updateRisk.level).label : ''),
  compliance: (device) => complianceStatus(i18n, device.compliance).label,
  threat: (device) => threatStatus(i18n, device.threat).label,
  edition: (device) => i18n.t(`edition.${device.edition}`),
  companySource: (device) => i18n.t(`companySource.${device.companySource}`),
  ownership: (device) => ownershipLabel(i18n, device.ownership),
});

interface ExportContext {
  state: ViewState;
  tenantName: string | null;
  refreshedAt: Date | null;
  demo: boolean;
  i18n: I18n;
}

function describe({ state, tenantName, refreshedAt, demo, i18n }: ExportContext, count: number, notes: [string, string][]): [string, string][] {
  const { t } = i18n;
  const filters = FILTER_KEYS.filter((key) => state[key].length > 0).map((key): [string, string] => [
    t('about.filterOf', { field: t(FILTER_LABELS[key]) }),
    state[key].map((value) => filterValueLabel(i18n, key, value)).join(', '),
  ]);
  if (state.sync !== 'any') filters.push([t('about.filterSync'), t(state.sync === 'stale' ? 'filter.stale' : 'filter.recent')]);
  if (state.unsupported) filters.push([t('about.filterSupport'), t('about.filterSupport.value')]);
  if (state.q.trim()) filters.push([t('about.query'), state.q]);
  if (filters.length === 0) filters.push([t('about.filter'), t('about.filterNone')]);
  return [
    [t('about.created'), i18n.dateTime(new Date())],
    [t('about.deviceData'), i18n.dateTime(refreshedAt)],
    [t('field.tenant'), tenantName ?? t('header.tenantUnnamed')],
    [t('about.source'), t(demo ? 'about.sourceDemo' : 'about.sourceIntune')],
    [t('field.devices'), i18n.number(count)],
    ...filters,
    ...notes,
    [t('about.version'), __APP_VERSION__],
  ];
}

/** Both lists are expected to be filtered and sorted. */
export function exportDevices(format: ExportFormat, devices: readonly Device[], context: ExportContext): Promise<void> {
  const { i18n } = context;
  const { t } = i18n;
  const columns = exportColumns(i18n, labelsOf(i18n), context.tenantName);
  const about = describe(context, devices.length, [
    [t('about.kb'), t('about.kb.text')],
    [t('about.risk'), t('about.risk.text')],
  ]);
  return save(format, t('export.fileDevices'), exportRows(devices, columns), columns.map((column) => column.width), about, context);
}

export function exportBios(format: ExportFormat, items: readonly DeviceBios[], catalog: BiosCatalog | null, context: ExportContext): Promise<void> {
  const { i18n } = context;
  const { t } = i18n;
  const labels = {
    known: (value: string) => orUnknown(i18n, value),
    status: ({ status, pending }: DeviceBios) => (status ? biosStatusOf(i18n, status).label : t(pending ? 'export.biosPending' : 'export.biosNoCatalog')),
    severity: (item: DeviceBios) => {
      const severity = severityOf(item);
      return severity ? biosSeverityStatus(i18n, severity).label : '';
    },
    // The machine types of the demo do not exist.
    supportUrl: ({ machineType }: DeviceBios) => (machineType && !context.demo ? lenovoSupportUrl(machineType) : null),
  };
  const columns = biosExportColumns(i18n, labels, context.tenantName, localDay(new Date()));
  const pending = items.filter((item) => item.pending).length;
  const about = describe(context, items.length, [
    [t('about.lenovoData'), i18n.dateTime(catalog?.generatedAt ?? null)],
    ...(pending > 0 ? ([[t('about.incomplete'), t('about.incomplete.text', { count: pending })]] as [string, string][]) : []),
    [t('about.biosInstalled'), t('about.biosInstalled.text')],
  ]);
  return save(format, t('export.fileBios'), exportRows(items, columns), columns.map((column) => column.width), about, context);
}

async function save(format: ExportFormat, name: string, rows: Cell[][], widths: number[], about: [string, string][], { demo, i18n }: ExportContext): Promise<void> {
  let blob: Blob;
  if (format === 'xlsx') {
    // Loaded on demand, because most visits do not export anything.
    const { toXlsx } = await import('../domain/xlsx');
    const content = toXlsx(rows, widths, about, { table: i18n.t('export.sheetDevices'), about: i18n.t('export.sheetAbout') });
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
