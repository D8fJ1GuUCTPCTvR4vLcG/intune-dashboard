import { Fragment } from 'preact';
import { useCallback, useMemo, useState } from 'preact/hooks';
import type { AppsData } from '../data/useApps';
import { appKpis, groupTenantApps, type App, type AppKpis, type AppVersion } from '../domain/apps';
import { filterApps, newestShare, publisherOptions, sortApps } from '../domain/appsView';
import { parseWords } from '../domain/search';
import type { Device } from '../domain/types';
import { filtersApps, paginate, type AppSortKey, type ViewState } from '../domain/view';
import { useI18n } from '../i18n/context';
import { Card, Empty, Highlight, ProblemMessage, type ProblemHandlers } from './components';
import { Chips, MultiSelect, SearchBox, ShareButton, type OptionsOf, type Update } from './FilterBar';
import { Icon } from './icons';
import { Tile } from './Kpis';
import { orNotSpecified } from './labels';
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
  results: number;
  state: ViewState;
  update: Update;
}

function AppsFilterBar({ apps, results, state, update }: AppsFilterBarProps) {
  const { t, rich, compare } = useI18n();
  const { publisher, app, several } = state;
  const optionsOf = useCallback<OptionsOf>(() => publisherOptions(apps, { publisher, app, several }, compare), [apps, publisher, app, several, compare]);
  return (
    <div class="filterbar" role="search" aria-label={t('filter.label')}>
      <SearchBox
        value={app}
        results={results}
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
      {filtersApps(state) && <Chips of="apps" state={state} update={update} />}
    </div>
  );
}

function Tiles({ kpis, state, update }: { kpis: AppKpis; state: ViewState; update: Update }) {
  const i18n = useI18n();
  const { t } = i18n;
  return (
    <div class="grid-kpi four" role="group" aria-label={t('apps.kpi.label')}>
      <Tile label={t('apps.kpi.apps')} value={i18n.number(kpis.apps)} foot={t('apps.kpi.apps.foot')} />
      <Tile label={t('apps.kpi.versions')} value={i18n.number(kpis.versions)} foot={t('apps.kpi.versions.foot', { count: kpis.withoutVersion })} />
      <Tile label={t('apps.kpi.several')} value={i18n.number(kpis.several)} foot={t('apps.kpi.several.foot', { share: i18n.share(kpis.several, kpis.apps) })} pressed={state.several} onClick={() => update({ several: !state.several })} />
      <Tile label={t('apps.kpi.publishers')} value={i18n.number(kpis.publishers)} foot={t('apps.kpi.publishers.foot', { count: kpis.withoutPublisher })} />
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
  state: ViewState;
  update: Update;
  onOpen: (app: App, version: AppVersion) => void;
}

function AppTable({ apps, state, update, onOpen }: AppTableProps) {
  const i18n = useI18n();
  const { t, compare } = i18n;
  const { sort, descending } = state;
  const [expanded, setExpanded] = useState<string | null>(null);
  const sorted = useMemo(() => sortApps(apps, { sort, descending }, compare), [apps, sort, descending, compare]);
  const page = paginate(sorted, state.page, state.size);
  const terms = useMemo(() => parseWords(state.app), [state.app]);
  return (
    <Card title={t('apps.kpi.apps')} sub={<span role="status">{t('apps.hits', { count: apps.length })}</span>} id="apps">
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
                        <td class="num">{i18n.number(app.installations)}</td>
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

interface AppsViewProps {
  apps: AppsData;
  /** Loaded devices, or null as long as there are none. */
  all: Device[] | null;
  state: ViewState;
  update: Update;
  handlers: ProblemHandlers;
  onSelect: (device: Device) => void;
}

const NO_APPS: App[] = [];

export function AppsView({ apps: data, all, state, update, handlers, onSelect }: AppsViewProps) {
  const { t, rich } = useI18n();
  const { tenant } = data;
  const [opened, setOpened] = useState<{ app: App; version: AppVersion } | null>(null);
  const grouped = useMemo(() => tenant.data && groupTenantApps(tenant.data), [tenant.data]);
  const apps = grouped?.apps ?? NO_APPS;
  const { publisher, app: query, several } = state;
  // The tile for apps with several versions ignores its own filter, so that its figure stays visible.
  const kpis = useMemo(() => appKpis(filterApps(apps, { publisher, app: query, several: false })), [apps, publisher, query]);
  const items = useMemo(() => filterApps(apps, { publisher, app: query, several }), [apps, publisher, query, several]);
  return (
    <>
      {grouped && <AppsFilterBar apps={apps} results={items.length} state={state} update={update} />}
      <p class="banner scope">{rich('apps.scope.tenant')}</p>
      {data.throttledSeconds !== null && (
        <div class="banner" role="status">
          {t('app.throttled', { count: data.throttledSeconds })}
        </div>
      )}
      {tenant.loading && !data.cancelled && (
        <div class="banner row" role="status">
          <span>{data.received > 0 ? t('apps.loaded', { count: data.received }) : t('apps.loading')}</span>
          <button type="button" class="btn" onClick={data.cancel}>
            {t('action.cancel')}
          </button>
        </div>
      )}
      {!grouped && data.cancelled && (
        <div class="banner row" role="status">
          <span>{t('apps.cancelled')}</span>
          <button type="button" class="btn" onClick={data.load}>
            {t('apps.load')}
          </button>
        </div>
      )}
      {tenant.problem && (
        <Card title={t('apps.failed')}>
          <ProblemMessage problem={tenant.problem} handlers={{ ...handlers, retry: data.load }} />
        </Card>
      )}
      {grouped && grouped.unknownPlatform > 0 && (
        <div class="banner" role="status">
          {t('apps.unknownPlatform', { count: grouped.unknownPlatform })}
        </div>
      )}
      {grouped && apps.length === 0 && (
        <Card title={t('apps.kpi.apps')}>
          <Empty>{t('apps.none')}</Empty>
          <AppsNote />
        </Card>
      )}
      {apps.length > 0 && (
        <>
          <Tiles kpis={kpis} state={state} update={update} />
          <AppTable apps={items} state={state} update={update} onOpen={(app, version) => setOpened({ app, version })} />
        </>
      )}
      {opened && <VersionDialog {...opened} readDevices={data.readDevices} all={all} handlers={handlers} onSelect={onSelect} onClose={() => setOpened(null)} />}
    </>
  );
}
