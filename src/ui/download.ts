import type { AppleCatalog } from '../domain/appleVersions';
import type { App, AppVersion } from '../domain/apps';
import { SECURITY_PAUSE_DAYS } from '../domain/appleRating';
import { lenovoSupportUrl, type BiosCatalog, type DeviceBios } from '../domain/bios';
import { severityOf } from '../domain/biosView';
import { appDeviceExportColumns, appExportColumns, basisOf, biosExportColumns, exportColumns, exportRows, platformExportColumns, toCsv, type AppDeviceRow, type AppsScope, type Cell, type ExportLabels } from '../domain/export';
import { isApple, type Platform, type PlatformDevice } from '../domain/platforms';
import { localDay } from '../domain/snapshots';
import type { Device } from '../domain/types';
import { FILTER_KEYS, isFiltered, noAppFilters, noDeviceFilters, type ViewState } from '../domain/view';
import type { I18n } from '../i18n/i18n';
import type { PlainKey } from '../i18n/types';
import type { ExportFormat } from './FilterBar';
import { biosSeverityStatus, biosStatusOf, complianceStatus, FILTER_LABELS, filterValueLabel, managedByLabel, productNameText, orNotSpecified, orUnknown, osLabel, ownershipLabel, patchStatus, threatStatus, updateRiskStatus, versionLabelOf, versionStatusOf } from './labels';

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

export interface ExportContext {
  state: ViewState;
  tenantName: string | null;
  refreshedAt: Date | null;
  demo: boolean;
  i18n: I18n;
  /** When the app data was loaded, which is independent of the device data. */
  appsAt?: Date | null;
}

function describe({ state, tenantName, refreshedAt, demo, i18n }: ExportContext, [counted, count]: [PlainKey, number], notes: [string, string][]): [string, string][] {
  const { t } = i18n;
  const filters = FILTER_KEYS.filter((key) => state[key].length > 0).map((key): [string, string] => [
    t('about.filterOf', { field: t(FILTER_LABELS[key]) }),
    state[key].map((value) => filterValueLabel(i18n, key, value)).join(', '),
  ]);
  if (state.sync !== 'any') filters.push([t('about.filterSync'), t(state.sync === 'stale' ? 'filter.stale' : 'filter.recent')]);
  if (state.unsupported) filters.push([t('about.filterSupport'), t('about.filterSupport.value')]);
  if (state.q.trim()) filters.push([t('about.query'), state.q]);
  if (state.app.trim()) filters.push([t('filter.appQuery'), state.app]);
  if (state.several) filters.push([t('filter.several'), t('about.several')]);
  if (filters.length === 0) filters.push([t('about.filter'), t('about.filterNone')]);
  return [
    [t('about.created'), i18n.dateTime(new Date())],
    [t('about.deviceData'), i18n.dateTime(refreshedAt)],
    [t('field.tenant'), tenantName ?? t('header.tenantUnnamed')],
    [t('about.source'), t(demo ? 'about.sourceDemo' : 'about.sourceIntune')],
    [t(counted), i18n.number(count)],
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
  const about = describe(context, ['field.devices', devices.length], [
    [t('about.kb'), t('about.kb.text')],
    [t('about.risk'), t('about.risk.text')],
  ]);
  return save(format, t('export.fileDevices'), exportRows(devices, columns), columns.map((column) => column.width), about, 'export.sheetDevices', context);
}

/** The devices are expected to be filtered and sorted. */
export function exportPlatform(format: ExportFormat, platform: Platform, devices: readonly PlatformDevice[], complete: boolean, apple: AppleCatalog | null, context: ExportContext): Promise<void> {
  const { i18n } = context;
  const { t } = i18n;
  const labels = {
    known: (value: string) => orUnknown(i18n, value),
    managedBy: (device: PlatformDevice) => managedByLabel(i18n, device.managedBy),
    ownership: (device: PlatformDevice) => ownershipLabel(i18n, device.ownership),
    compliance: (device: PlatformDevice) => complianceStatus(i18n, device.compliance).label,
    productName: (device: PlatformDevice) => productNameText(i18n, device, false),
  };
  const columns = platformExportColumns(i18n, labels, isApple(platform) ? ({ status }) => versionStatusOf(i18n, status).label : null);
  const read = { checked: devices.filter(({ hardware }) => hardware !== undefined).length, count: devices.length };
  const about = describe(context, ['field.devices', devices.length], [
    [t('about.platform'), t(`view.${platform}`)],
    ...(complete ? [] : ([[t('about.incomplete'), t('apps.partial')]] as [string, string][])),
    ...(isApple(platform)
      ? ([
          [t('about.appleData'), apple ? i18n.dateTime(apple.generatedAt) : t('apple.missing')],
          [t('field.productName'), [t('hardware.progress.text', read), read.checked < read.count ? t('about.provisional') : '', t('productName.note')].filter(Boolean).join('. ')],
          [t('field.versionStatus'), `${t('apple.checkInNote')} ${t('apple.securityNote')}`],
          [t('about.estimate'), t('catalog.estimate', { days: SECURITY_PAUSE_DAYS })],
        ] as [string, string][])
      : []),
    [t('field.serialNumber'), t(`platform.serial.${platform}`)],
  ]);
  return save(format, t('export.filePlatform', { platform }), exportRows(devices, columns), columns.map((column) => column.width), about, 'export.sheetDevices', context);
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
  const about = describe(context, ['field.devices', items.length], [
    [t('about.lenovoData'), i18n.dateTime(catalog?.generatedAt ?? null)],
    ...(pending > 0 ? ([[t('about.incomplete'), t('about.incomplete.text', { count: pending })]] as [string, string][]) : []),
    [t('about.biosInstalled'), t('about.biosInstalled.text')],
  ]);
  return save(format, t('export.fileBios'), exportRows(items, columns), columns.map((column) => column.width), about, 'export.sheetDevices', context);
}

/** Facts about the data basis, and the filters that really apply to it. */
function describeApps(context: ExportContext, counted: [PlainKey, number], scope: AppsScope): [string, string][] {
  const { i18n, state } = context;
  const { t } = i18n;
  const notes: [string, string][] = [[t('export.basis'), basisOf(i18n, scope)]];
  if (context.appsAt) notes.push([t('about.appData'), i18n.dateTime(context.appsAt)]);
  const selection = scope && 'selected' in scope ? scope : null;
  if (selection) {
    notes.push([t('about.failedDevices'), i18n.number(selection.failed)], [t('about.emptyDevices'), i18n.number(selection.empty)]);
  } else if (isFiltered(state)) {
    notes.push([t('about.deviceFilters'), t('about.deviceFilters.unused')]);
  }
  notes.push([t('about.apps'), `${t('apps.note.collection')} ${t('apps.note.gaps')}`]);
  return describe(selection ? context : { ...context, state: { ...state, ...noDeviceFilters() } }, counted, notes);
}

/** One row for each version of the given apps, which are expected to be filtered and sorted. */
export function exportApps(format: ExportFormat, apps: readonly App[], scope: AppsScope, context: ExportContext): Promise<void> {
  const { i18n } = context;
  const columns = appExportColumns(i18n, (value) => orNotSpecified(i18n, value), basisOf(i18n, scope));
  const rows = apps.flatMap((app) => app.versions.map((version) => ({ app, version })));
  return save(format, i18n.t('export.fileApps'), exportRows(rows, columns), columns.map((column) => column.width), describeApps(context, ['apps.kpi.versions', rows.length], scope), 'export.sheetApps', context);
}

/** Devices with one version of an app. */
export function exportAppDevices(format: ExportFormat, app: App, version: AppVersion, rows: readonly AppDeviceRow[], scope: AppsScope, context: ExportContext): Promise<void> {
  const { i18n } = context;
  const specified = (value: string) => orNotSpecified(i18n, value);
  const names = { name: specified(app.name), publisher: specified(app.publisher), version: specified(version.version) };
  const columns = appDeviceExportColumns(i18n, labelsOf(i18n), names, basisOf(i18n, scope));
  // The filters for apps have no effect on the devices of a version.
  const about = describeApps({ ...context, state: { ...context.state, ...noAppFilters() } }, ['field.devices', rows.length], scope);
  return save(format, i18n.t('export.fileAppDevices'), exportRows(rows, columns), columns.map((column) => column.width), about, 'export.sheetDevices', context);
}

async function save(format: ExportFormat, name: string, rows: Cell[][], widths: number[], about: [string, string][], sheet: PlainKey, { demo, i18n }: ExportContext): Promise<void> {
  let blob: Blob;
  if (format === 'xlsx') {
    // Loaded on demand, because most visits do not export anything.
    const { toXlsx } = await import('../domain/xlsx');
    const content = toXlsx(rows, widths, about, { table: i18n.t(sheet), about: i18n.t('export.sheetAbout') });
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
