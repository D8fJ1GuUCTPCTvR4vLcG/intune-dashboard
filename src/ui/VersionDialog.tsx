import { useEffect, useMemo, useState } from 'preact/hooks';
import { toProblem } from '../data/problems';
import type { AppsData, VersionDevice } from '../data/useApps';
import type { Loadable } from '../data/useDashboard';
import type { App, AppVersion } from '../domain/apps';
import type { AppDeviceRow } from '../domain/export';
import type { Device } from '../domain/types';
import { paginate, sortItems, type SortKey, type ViewState } from '../domain/view';
import { useI18n } from '../i18n/context';
import { Dialog, Empty, ProblemMessage, Throttled, type ProblemHandlers } from './components';
import { ExportMenu, type ExportFormat } from './FilterBar';
import { fullBuild, orNotSpecified, orUnknown, versionLabelOf } from './labels';
import { Pager, SortHeader, type SortColumn } from './table';

type DeviceColumn = Extract<SortKey, 'name' | 'company' | 'user' | 'build' | 'sync'>;

const COLUMNS: SortColumn<DeviceColumn>[] = [
  { key: 'name', label: 'field.device' },
  { key: 'company', label: 'field.company' },
  { key: 'user', label: 'field.user' },
  { key: 'build', label: 'field.windowsVersion', descendingFirst: true },
  { key: 'sync', label: 'field.lastSync', descendingFirst: true },
];

const SORT_VALUE: Record<DeviceColumn, (row: AppDeviceRow) => string | number | null> = {
  name: (row) => row.name || null,
  company: ({ device }) => device?.company || null,
  user: ({ device }) => device?.user || device?.upn || null,
  build: ({ device }) => device?.build || null,
  sync: ({ device }) => (device?.lastSync ? Date.parse(device.lastSync) : null),
};

function DeviceRows({ rows, onExport, onSelect }: { rows: AppDeviceRow[]; onExport: (format: ExportFormat, rows: AppDeviceRow[]) => void; onSelect: (device: Device) => void }) {
  const i18n = useI18n();
  const { t, compare } = i18n;
  const [view, setView] = useState<Pick<ViewState, 'sort' | 'descending' | 'page' | 'size'>>({ sort: 'name', descending: false, page: 1, size: 50 });
  const { sort, descending } = view;
  const update = (patch: Partial<ViewState>) => setView({ ...view, page: 1, ...patch });
  const sorted = useMemo(() => sortItems(rows, SORT_VALUE[sort as DeviceColumn], descending, (row) => row.name, compare), [rows, sort, descending, compare]);
  const page = paginate(sorted, view.page, view.size);
  return (
    <>
      <ExportMenu text={t('exportMenu.selection', { count: rows.length })} disabled={false} onExport={(format) => onExport(format, sorted)} />
      <div class="table-wrap" tabIndex={0} role="region" aria-label={t('apps.devices.table')} id="app-devices">
        <table class="devices">
          <thead>
            <tr>
              {COLUMNS.map((column) => (
                <SortHeader key={column.key} column={column} state={view} update={update} />
              ))}
            </tr>
          </thead>
          <tbody>
            {page.items.map(({ id, name, device }) =>
              device ? (
                <tr key={id} onClick={() => !window.getSelection()?.toString() && onSelect(device)}>
                  <th scope="row">
                    <button
                      type="button"
                      class="device-name"
                      onClick={(event) => {
                        event.stopPropagation();
                        onSelect(device);
                      }}
                    >
                      {orUnknown(i18n, name)}
                    </button>
                  </th>
                  <td>{orUnknown(i18n, device.company)}</td>
                  <td>{device.user || device.upn || <span class="muted">{t('value.noPrimaryUser')}</span>}</td>
                  <td>
                    {versionLabelOf(i18n, device)}
                    <div class="sub">{fullBuild(i18n, device.build)}</div>
                  </td>
                  <td>
                    <span class={device.stale ? 'alarm' : ''}>{i18n.relative(device.lastSync)}</span>
                    <div class="sub">{i18n.dateTime(device.lastSync)}</div>
                  </td>
                </tr>
              ) : (
                <tr key={id} class="static">
                  <th scope="row">{orUnknown(i18n, name)}</th>
                  <td colSpan={COLUMNS.length - 1} class="muted">
                    {t('apps.devices.notListed')}
                  </td>
                </tr>
              ),
            )}
          </tbody>
        </table>
      </div>
      <Pager total={rows.length} page={page.page} pages={page.pages} size={view.size} update={update} anchor="app-devices" />
    </>
  );
}

interface VersionDialogProps {
  app: App;
  version: AppVersion;
  /** Whether the version comes from the evaluated devices. They are known without a request. */
  evaluated: boolean;
  readDevices: AppsData['readDevices'];
  /** Loaded devices, or null as long as there are none. */
  all: Device[] | null;
  handlers: ProblemHandlers;
  onExport: (format: ExportFormat, rows: AppDeviceRow[]) => void;
  onSelect: (device: Device) => void;
  onClose: () => void;
}

/** Devices with one version of an app. */
export function VersionDialog({ app, version, evaluated, readDevices, all, handlers, onExport, onSelect, onClose }: VersionDialogProps) {
  const i18n = useI18n();
  const { t } = i18n;
  const [devices, setDevices] = useState<Loadable<VersionDevice[]>>({ loading: true, data: null, problem: null });
  const [throttledUntil, setThrottled] = useState<number | null>(null);
  const [attempt, setAttempt] = useState(0);
  const { deviceIds } = version;
  // The apps are grouped again while the list is loading, but the entries mostly stay the same.
  const key = version.entryIds.join('\n');
  const entryIds = useMemo(() => key.split('\n'), [key]);
  useEffect(() => {
    if (evaluated) return undefined;
    const controller = new AbortController();
    const { signal } = controller;
    setDevices({ loading: true, data: null, problem: null });
    readDevices(entryIds, { signal, onThrottle: (seconds) => !signal.aborted && setThrottled(Date.now() + seconds * 1000) })
      .then(
        (data) => !signal.aborted && setDevices({ loading: false, data, problem: null }),
        (error: unknown) => !signal.aborted && setDevices({ loading: false, data: null, problem: toProblem(error, 'core') }),
      )
      .finally(() => !signal.aborted && setThrottled(null));
    return () => controller.abort();
  }, [evaluated, readDevices, entryIds, attempt]);

  const rows = useMemo(() => {
    const known = new Map(all?.map((device) => [device.id, device]));
    const found = evaluated ? deviceIds.map((id): VersionDevice => ({ id })) : devices.data;
    return found?.map(({ id, deviceName }): AppDeviceRow => {
      const device = known.get(id) ?? null;
      return { id, name: device?.name ?? deviceName ?? '', device };
    });
  }, [evaluated, deviceIds, devices.data, all]);
  const listed = rows?.filter((row) => row.device).length ?? 0;
  return (
    <Dialog kind="modal" title={t('apps.versionTitle', { app: orNotSpecified(i18n, app.name), version: orNotSpecified(i18n, version.version) })} onClose={onClose}>
      <p class="note">{t(evaluated ? 'apps.devices.selection' : 'apps.devices.tenant')}</p>
      {!rows && devices.loading && (
        <p class="empty" role="status">
          {t('app.devicesLoading')}
        </p>
      )}
      {!rows && devices.loading && throttledUntil !== null && <Throttled until={throttledUntil} />}
      {devices.problem && <ProblemMessage problem={devices.problem} handlers={{ ...handlers, retry: () => setAttempt(attempt + 1) }} />}
      {rows && (
        <>
          {!evaluated && <dl class="counts">
            <div>
              <dt>{t('apps.devices.reported')}</dt>
              <dd class="num">{i18n.number(version.installations)}</dd>
            </div>
            <div>
              <dt>{t('apps.devices.received')}</dt>
              <dd class="num">{i18n.number(rows.length)}</dd>
            </div>
            <div>
              <dt>{t('apps.devices.listed')}</dt>
              <dd class="num">{i18n.number(listed)}</dd>
            </div>
          </dl>}
          {!evaluated && (rows.length !== version.installations || listed !== rows.length) && <p class="note">{t('apps.devices.differ')}</p>}
          {rows.length === 0 ? <Empty>{t('apps.devices.none')}</Empty> : <DeviceRows rows={rows} onExport={onExport} onSelect={onSelect} />}
        </>
      )}
    </Dialog>
  );
}
