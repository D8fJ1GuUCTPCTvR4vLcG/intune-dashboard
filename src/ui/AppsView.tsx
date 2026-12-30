import { Fragment, type ComponentChildren } from 'preact';
import { useCallback, useMemo, useState } from 'preact/hooks';
import type { AppsData } from '../data/useApps';
import { appKpis, groupDeviceApps, groupTenantApps, type App, type AppKpis, type AppVersion } from '../domain/apps';
import { filterApps, newestShare, publisherOptions, sortApps } from '../domain/appsView';
import type { AppsScope } from '../domain/export';
import { parseWords } from '../domain/search';
import type { Device } from '../domain/types';
import { filtersApps, isFiltered, paginate, type AppSortKey, type FilterKey, type ViewState } from '../domain/view';
import { useI18n } from '../i18n/context';
import { Card, Empty, Highlight, ProblemMessage, Throttled, type ProblemHandlers } from './components';
import { exportAppDevices, exportApps, type ExportContext } from './download';
import { Chips, CompanyPicker, ExportMenu, MoreFilters, MultiSelect, SearchBox, ShareButton, type ExportFormat, type OptionsOf, type Update } from './FilterBar';
import { Icon } from './icons';
import { Tile } from './Kpis';
import { orNotSpecified, orUnknown } from './labels';
import { Pager, SortHeader, type SortColumn } from './table';
import { VersionDialog } from './VersionDialog';

/** Explains why an app or a version can be missing. */
export function AppsNote() {
  const { t } = useI18n();
  return (
    <p class="note">
      {t('apps.note.collection')} {t('apps.note.gaps')}
    </p>
  );
}

interface AppsFilterBarProps {
  apps: App[];
  /** Apps that match all filters. */
  items: App[];
  state: ViewState;
  update: Update;
  onExport: (format: ExportFormat) => void;
}

function AppsFilterBar({ apps, items, state, update, onExport }: AppsFilterBarProps) {
  const { t, rich, compare } = useI18n();
  const { publisher, app, several } = state;
  const optionsOf = useCallback<OptionsOf>(() => publisherOptions(apps, { publisher, app, several }, compare), [apps, publisher, app, several, compare]);
  return (
    <div class="filterbar" role="search" aria-label={t('filter.label')}>
      <SearchBox
        value={app}
        results={items.length}
        label={t('search.apps.label')}
        placeholder={t('search.apps.placeholder')}
        help={[rich('search.apps.words'), rich('search.apps.phrase')]}
        onSearch={(query) => update({ app: query })}
      />
      <MultiSelect name="publisher" optionsOf={optionsOf} state={state} update={update} />
      <label class="btn">
        <input type="checkbox" checked={several} onChange={(event) => update({ several: event.currentTarget.checked })} />
        {t('filter.several')}
      </label>
      <ShareButton />
      <ExportMenu text={t('exportMenu.appVersions', { count: items.reduce((sum, item) => sum + item.versions.length, 0) })} disabled={items.length === 0} onExport={onExport} />
      {filtersApps(state) && <Chips of="apps" state={state} update={update} />}
    </div>
  );
}

function Tiles({ kpis, preliminary, state, update }: { kpis: AppKpis; preliminary: boolean; state: ViewState; update: Update }) {
  const i18n = useI18n();
  const { t } = i18n;
  const mark = (text: string) => (preliminary ? t('bios.kpi.partial', { text }) : text);
  return (
    <div class="grid-kpi four" role="group" aria-label={t('apps.kpi.label')}>
      <Tile label={t('apps.kpi.apps')} value={i18n.number(kpis.apps)} foot={mark(t('apps.kpi.apps.foot'))} />
      <Tile label={t('apps.kpi.versions')} value={i18n.number(kpis.versions)} foot={mark(t('apps.kpi.versions.foot', { count: kpis.withoutVersion }))} />
      <Tile label={t('apps.kpi.several')} value={i18n.number(kpis.several)} foot={mark(t('apps.kpi.several.foot', { share: i18n.share(kpis.several, kpis.apps) }))} pressed={state.several} onClick={() => update({ several: !state.several })} />
      <Tile label={t('apps.kpi.publishers')} value={i18n.number(kpis.publishers)} foot={mark(t('apps.kpi.publishers.foot', { count: kpis.withoutPublisher }))} />
    </div>
  );
}

const VERSIONS_SHOWN = 20;

function Versions({ app, onOpen }: { app: App; onOpen: (version: AppVersion) => void }) {
  const i18n = useI18n();
  const { t } = i18n;
  const [all, setAll] = useState(false);
  const { versions } = app;
  const largest = Math.max(1, ...versions.map((item) => item.installations));
  return (
    <div class="versions">
      <p class="note">{t('apps.versions.hint')}</p>
      <div class="hbars" role="group" aria-label={t('apps.versions.label', { app: orNotSpecified(i18n, app.name) })}>
        {(all ? versions : versions.slice(0, VERSIONS_SHOWN)).map((item) => (
          <button key={item.version} type="button" class="hbar" onClick={() => onOpen(item)}>
            <span class="name num">{orNotSpecified(i18n, item.version)}</span>
            <span class="track lane">
              <span class="bar" style={{ width: `${(item.installations / largest) * 100}%` }} />
            </span>
            <span class="pct">
              {t('devices.count', { count: item.installations })} · {i18n.share(item.installations, app.installations)}
            </span>
          </button>
        ))}
      </div>
      {versions.length > VERSIONS_SHOWN && (
        <button type="button" class="linkbtn" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? t('action.showLess') : t('action.showAll', { number: versions.length })}
        </button>
      )}
    </div>
  );
}

const COLUMNS: SortColumn<AppSortKey>[] = [
  { key: 'app', label: 'field.app' },
  { key: 'publisher', label: 'field.publisher' },
  { key: 'versions', label: 'field.versions', descendingFirst: true },
  { key: 'newest', label: 'field.newestVersion' },
  { key: 'share', label: 'field.newestShare' },
  { key: 'installations', label: 'field.installations', descendingFirst: true },
];

interface AppTableProps {
  apps: App[];
  preliminary: boolean;
  state: ViewState;
  update: Update;
  onOpen: (app: App, version: AppVersion) => void;
}

function AppTable({ apps, preliminary, state, update, onOpen }: AppTableProps) {
  const i18n = useI18n();
  const { t, compare } = i18n;
  const { sort, descending } = state;
  const [expanded, setExpanded] = useState<string | null>(null);
  const sorted = useMemo(() => sortApps(apps, { sort, descending }, compare), [apps, sort, descending, compare]);
  const page = paginate(sorted, state.page, state.size);
  const terms = useMemo(() => parseWords(state.app), [state.app]);
  return (
    <Card title={t('apps.kpi.apps')} sub={<><span role="status">{t('apps.hits', { count: apps.length })}</span>{preliminary && <> · {t('apps.preliminary')}</>}</>} id="apps">
      {apps.length === 0 ? (
        <Empty>{t('apps.noMatch')}</Empty>
      ) : (
        <>
          <div class="table-wrap" tabIndex={0} role="region" aria-label={t('apps.table')}>
            <table class="devices apps">
              <thead>
                <tr>
                  {COLUMNS.map((column) => (
                    <SortHeader key={column.key} column={column} state={state} update={update} />
                  ))}
                </tr>
              </thead>
              <tbody>
                {page.items.map((app, index) => {
                  const open = expanded === app.key;
                  const flip = () => setExpanded(open ? null : app.key);
                  const share = newestShare(app);
                  return (
                    <Fragment key={app.key}>
                      <tr class={open ? 'open' : ''} onClick={() => !window.getSelection()?.toString() && flip()}>
                        <th scope="row">
                          <button
                            type="button"
                            class="device-name"
                            aria-expanded={open}
                            aria-controls={open ? `app-${index}` : undefined}
                            onClick={(event) => {
                              event.stopPropagation();
                              flip();
                            }}
                          >
                            <Icon name="chevron" size={14} />
                            <span>
                              <Highlight text={orNotSpecified(i18n, app.name)} terms={terms} field="name" />
                            </span>
                          </button>
                        </th>
                        <td>{app.publisher ? <Highlight text={app.publisher} terms={terms} field="name" /> : <span class="muted">{t('value.notSpecified')}</span>}</td>
                        <td>{app.versionCount > 0 ? i18n.number(app.versionCount) : <span class="muted">{t('value.notSpecified')}</span>}</td>
                        <td>{app.newest ?? (app.versionCount > 0 ? <span class="muted">{t('value.undetermined')}</span> : '–')}</td>
                        <td>
                          {share === null ? (
                            '–'
                          ) : (
                            <span class="risk">
                              <span class="meter" aria-hidden="true">
                                <span class="bar" style={{ width: `${share * 100}%` }} />
                              </span>
                              {i18n.percent(share)}
                            </span>
                          )}
                        </td>
                        <td class="num">
                          {i18n.number(app.installations)}
                          {app.devices !== null && <div class="sub">{t('devices.count', { count: app.devices })}</div>}
                        </td>
                      </tr>
                      {open && (
                        <tr class="detail" id={`app-${index}`}>
                          <td colSpan={COLUMNS.length}>
                            <Versions app={app} onOpen={(version) => onOpen(app, version)} />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pager total={apps.length} page={page.page} pages={page.pages} size={state.size} update={update} anchor="apps" />
        </>
      )}
      <p class="note">
        {t('apps.note.newest')} {t('apps.note.installations')}
      </p>
      <AppsNote />
    </Card>
  );
}

const DEVICES_SHOWN = 100;

/** Devices that are missing in the figures or add nothing to them. */
function DeviceList({ summary, devices, onSelect, children }: { summary: string; devices: Device[]; onSelect: (device: Device) => void; children?: ComponentChildren }) {
  const i18n = useI18n();
  return (
    <details class="banner">
      <summary>{summary}</summary>
      <ul class="row">
        {devices.slice(0, DEVICES_SHOWN).map((device) => (
          <li key={device.id}>
            <button type="button" class="linkbtn" onClick={() => onSelect(device)}>
              {orUnknown(i18n, device.name)}
            </button>
          </li>
        ))}
        {devices.length > DEVICES_SHOWN && <li>{i18n.t('apps.moreDevices', { count: devices.length - DEVICES_SHOWN })}</li>}
      </ul>
      {children}
    </details>
  );
}

interface ScopeProps {
  data: AppsData;
  all: Device[] | null;
  devices: Device[];
  /** Selected devices without an answer. */
  missing: number;
  moreFilters: readonly FilterKey[];
  optionsOf: OptionsOf;
  state: ViewState;
  update: Update;
}

/** States what the figures cover and lets the user change it. The device filters only choose the devices to evaluate. */
function Scope({ data, all, devices, missing, moreFilters, optionsOf, state, update }: ScopeProps) {
  const { t, rich, dateTime } = useI18n();
  const { mode, evaluating, choosing } = data;
  const onTenant = mode === 'tenant';
  const loadedAt = onTenant ? data.tenant.loadedAt : data.evaluatedAt;
  const canReload = onTenant ? data.tenant.complete && !data.loading && !data.cancelled && !data.problem : !evaluating;
  const count = devices.length;
  const canEvaluate = count > 0 && !evaluating && (onTenant || missing > 0);
  return (
    <section class="card scope" aria-label={t('apps.scope.label')}>
      <div class="row">
        <p role="status">{onTenant ? rich(choosing ? 'apps.scope.choose' : 'apps.scope.tenant') : rich('apps.scope.selection', { count })}</p>
        <span class="spacer" />
        {/* Stays in place while the devices below are loading. */}
        {onTenant && choosing && (
          <button type="button" class="btn" onClick={data.load}>
            {t('apps.loadTenant')}
          </button>
        )}
        {!onTenant && (
          <button type="button" class="btn" onClick={data.showTenant}>
            {t('apps.scope.showTenant')}
          </button>
        )}
      </div>
      {all ? (
        <div class="row">
          <CompanyPicker optionsOf={optionsOf} state={state} update={update} />
          <MoreFilters more={moreFilters} optionsOf={optionsOf} state={state} update={update} />
          <span class="small muted">{count > 0 ? t('apps.selection', { count }) : t('apps.selection.none')}</span>
          {canEvaluate && (
            <button type="button" class="btn primary" onClick={data.evaluate}>
              {t('apps.evaluate', { count: onTenant ? count : missing })}
            </button>
          )}
          {isFiltered(state) && <Chips of="devices" state={state} update={update} />}
        </div>
      ) : (
        <p class="small muted">{t('app.devicesLoading')}</p>
      )}
      {canEvaluate && <p class="note">{t('apps.evaluate.hint')}</p>}
      {onTenant && choosing && <p class="note">{t('apps.loadTenant.hint')}</p>}
      {loadedAt && (
        <div class="row">
          <span class="small muted">{t(onTenant ? 'apps.loadedAt' : 'apps.evaluatedAt', { date: dateTime(loadedAt) })}</span>
          {canReload && (
            <button type="button" class="btn" onClick={data.reload}>
              {t('apps.reload')}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

interface AppsViewProps {
  apps: AppsData;
  /** Devices that match the device filters. */
  devices: Device[];
  moreFilters: readonly FilterKey[];
  optionsOf: OptionsOf;
  /** Loaded devices, or null as long as there are none. */
  all: Device[] | null;
  state: ViewState;
  update: Update;
  handlers: ProblemHandlers;
  exportContext: ExportContext;
  /** Reports a failed export. */
  watchExport: (done: Promise<void>) => void;
  onSelect: (device: Device) => void;
}

const NO_APPS: App[] = [];

/** State of the tenant-wide list while it is not complete, or while a new one replaces it. */
function TenantProgress({ data, handlers }: { data: AppsData; handlers: ProblemHandlers }) {
  const { t, dateTime } = useI18n();
  const { tenant, received, problem } = data;
  const kept = tenant.complete && tenant.loadedAt ? t('apps.oldList', { date: dateTime(tenant.loadedAt) }) : received > 0 ? t('apps.partial') : null;
  if (data.loading) {
    return (
      <div class="banner progress">
        <div class="row">
          <span role="status">
            {received > 0 ? t('apps.loaded', { count: received }) : t('apps.loading')} {kept}
          </span>
          <span class="spacer" />
          <button type="button" class="btn" onClick={data.cancel}>
            {t('action.cancel')}
          </button>
        </div>
        {data.throttledUntil !== null && <Throttled until={data.throttledUntil} />}
      </div>
    );
  }
  if (data.cancelled) {
    return (
      <div class="banner row" role="status">
        <span>
          {t('apps.cancelled', { count: received })} {kept}
        </span>
        <button type="button" class="btn" onClick={data.load}>
          {t('apps.continue')}
        </button>
      </div>
    );
  }
  if (!problem) return null;
  return (
    <Card title={t(received > 0 ? 'apps.stopped' : 'apps.failed')}>
      <ProblemMessage problem={problem} handlers={{ ...handlers, retry: data.load }} retryLabel="apps.continue" />
      {received > 0 && (
        <p class="note">
          {t('apps.kept', { count: received })} {kept}
        </p>
      )}
    </Card>
  );
}

export function AppsView({ apps: data, all, devices, moreFilters, optionsOf, state, update, handlers, exportContext, watchExport, onSelect }: AppsViewProps) {
  const { t, rich, compare } = useI18n();
  const { tenant, mode } = data;
  const { results, problem } = data.devices;
  const onTenant = mode === 'tenant';
  const [opened, setOpened] = useState<{ app: string; version: string } | null>(null);
  const grouped = useMemo(() => tenant.entries && groupTenantApps(tenant.entries), [tenant.entries]);
  const evaluation = useMemo(() => {
    if (onTenant) return null;
    const read = devices.flatMap((device) => {
      const result = results.get(device.id);
      return result === undefined ? [] : [{ device, result }];
    });
    return {
      apps: groupDeviceApps(read.flatMap(({ device, result }) => (result === 'failed' ? [] : [[device.id, result] as const]))),
      missing: devices.length - read.length,
      failed: read.filter(({ result }) => result === 'failed').map(({ device }) => device),
      empty: read.filter(({ result }) => result.length === 0).map(({ device }) => device),
    };
  }, [onTenant, devices, results]);
  const apps = (evaluation ?? grouped)?.apps ?? NO_APPS;
  const missing = evaluation?.missing ?? 0;
  const progress = { checked: devices.length - missing, count: devices.length };
  const incomplete = onTenant && !tenant.complete;
  const preliminary = missing > 0 || incomplete;
  const loadedEntries = incomplete ? { loaded: tenant.entries?.length ?? 0 } : null;
  const appsContext = { ...exportContext, appsAt: onTenant ? tenant.loadedAt : data.evaluatedAt };
  const scope: AppsScope = !evaluation ? loadedEntries : { selected: devices.length, evaluated: progress.checked - evaluation.failed.length, failed: evaluation.failed.length, empty: evaluation.empty.length };
  const openedApp = opened && apps.find((app) => app.key === opened.app);
  const openedVersion = openedApp?.versions.find((item) => item.version === opened?.version);
  const { publisher, app: query, several } = state;
  // The tile for apps with several versions ignores its own filter, so that its figure stays visible.
  const kpis = useMemo(() => appKpis(filterApps(apps, { publisher, app: query, several: false })), [apps, publisher, query]);
  const items = useMemo(() => filterApps(apps, { publisher, app: query, several }), [apps, publisher, query, several]);
  return (
    <>
      {(evaluation ?? grouped) && <AppsFilterBar apps={apps} items={items} state={state} update={update} onExport={(format) => watchExport(exportApps(format, sortApps(items, state, compare), scope, appsContext))} />}
      <Scope data={data} all={all} devices={devices} missing={missing} moreFilters={moreFilters} optionsOf={optionsOf} state={state} update={update} />
      {onTenant && <TenantProgress data={data} handlers={handlers} />}
      {onTenant && tenant.complete && grouped && grouped.unknownPlatform > 0 && (
        <div class="banner" role="status">
          {t('apps.unknownPlatform', { count: grouped.unknownPlatform })}
        </div>
      )}
      {evaluation && (
        <>
          {data.evaluating ? (
            <div class="banner progress">
              <div class="row">
                <span>{rich('apps.progress.banner', progress)}</span>
                <span class="spacer" />
                <button type="button" class="btn" onClick={data.stop}>
                  {t('action.cancel')}
                </button>
              </div>
              {data.devices.throttledUntil !== null && <Throttled until={data.devices.throttledUntil} />}
              <progress max={progress.count} value={progress.checked} aria-label={t('apps.progress.label')} aria-valuetext={t('apps.progress.text', progress)} />
            </div>
          ) : missing > 0 ? (
            <div class="banner" role="status">
              {t('apps.missing', { count: missing })}
            </div>
          ) : (
            <p class="sr-only" role="status">
              {t('apps.progress.done')}
            </p>
          )}
          {problem && (
            <Card title={t('apps.failed')}>
              <ProblemMessage problem={problem} handlers={{ ...handlers, retry: data.devices.retry }} retryLabel="apps.continue" />
            </Card>
          )}
          {evaluation.failed.length > 0 && (
            <DeviceList summary={t('apps.someFailed', { count: evaluation.failed.length })} devices={evaluation.failed} onSelect={onSelect}>
              {!data.evaluating && !problem && (
                <button type="button" class="btn" onClick={data.devices.retry}>
                  {t('action.retry')}
                </button>
              )}
            </DeviceList>
          )}
          {evaluation.empty.length > 0 && <DeviceList summary={t('apps.someEmpty', { count: evaluation.empty.length })} devices={evaluation.empty} onSelect={onSelect} />}
        </>
      )}
      {(evaluation ? progress.checked > evaluation.failed.length : tenant.complete) && apps.length === 0 && (
        <Card title={t('apps.kpi.apps')}>
          <Empty>{t(evaluation ? 'apps.selection.noApps' : 'apps.none')}</Empty>
          <AppsNote />
        </Card>
      )}
      {apps.length > 0 && (
        <>
          <Tiles kpis={kpis} preliminary={preliminary} state={state} update={update} />
          <AppTable apps={items} preliminary={preliminary} state={state} update={update} onOpen={(app, version) => setOpened({ app: app.key, version: version.version })} />
        </>
      )}
      {openedApp && openedVersion && <VersionDialog app={openedApp} version={openedVersion} evaluated={!onTenant} readDevices={data.readDevices} all={all} handlers={handlers} onExport={(format, rows) => watchExport(exportAppDevices(format, openedApp, openedVersion, rows, scope, appsContext))} onSelect={onSelect} onClose={() => setOpened(null)} />}
    </>
  );
}
