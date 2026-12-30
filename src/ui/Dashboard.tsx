import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { authMessage, classifyAuthError } from '../auth/errors';
import type { Feature } from '../auth/scopes';
import type { AuthService } from '../auth/service';
import { useAppleCatalog } from '../data/appleCatalog';
import { useAppleHardware } from '../data/useAppleHardware';
import { isOutdated } from '../data/releases';
import type { DataSource } from '../data/source';
import { useApps } from '../data/useApps';
import { useBios } from '../data/useBios';
import { useDashboard } from '../data/useDashboard';
import { usePlatforms } from '../data/usePlatforms';
import { assessBios, isLenovo } from '../domain/bios';
import { biosMatches, biosOptions, filterBios, sortBios } from '../domain/biosView';
import { filterPlatform, platformOptions, sortPlatform } from '../domain/platformView';
import { isApple, type PlatformDevice } from '../domain/platforms';
import type { Device } from '../domain/types';
import { filterDevices, filterKey, filterOptions, formatHash, isFiltered, APPLE_KEYS, parseHash, platformOfView, PLATFORM_KEYS, sortDevices, type AppleKey, type FilterKey, type PlatformKey, type SnapshotKey, type View } from '../domain/view';
import { useI18n } from '../i18n/context';
import type { PlainKey } from '../i18n/types';
import { AppsView } from './AppsView';
import { BiosView } from './BiosView';
import { CatalogDialog } from './CatalogDialog';
import { Card, Empty, ProblemMessage, Skeletons, Throttled, type HandlersFor } from './components';
import { DeviceDrawer } from './DeviceDrawer';
import { exportBios, exportDevices, exportPlatform } from './download';
import { FilterBar, type ExportFormat, type OptionsOf, type Update } from './FilterBar';
import { Header } from './Header';
import { Overview } from './Overview';
import { PermissionsView } from './PermissionsView';
import { PlatformDrawer, PlatformView } from './PlatformView';
import { SecurityView } from './SecurityView';
import { Footer } from './Shell';
import { UpdatesView } from './UpdatesView';

function useRoute() {
  const [route, setRoute] = useState(() => parseHash(window.location.hash));
  useEffect(() => {
    const read = () => setRoute(parseHash(window.location.hash));
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);
  const update = useCallback<Update>((patch) => {
    const { view, state } = parseHash(window.location.hash);
    // Every change except paging itself starts again on the first page.
    const next = { ...state, page: 1, ...patch };
    // Filters replace the history entry, so that "back" leads to the previous view.
    window.history.replaceState(null, '', formatHash(view, next));
    setRoute({ view, section: null, state: next });
  }, []);
  return { ...route, update };
}

const MORE_FILTERS: FilterKey[] = ['version', 'build', 'manufacturer'];
const APPLE_FILTERS: FilterKey[] = [...APPLE_KEYS, ...PLATFORM_KEYS];
/** Without release data, there is nothing to rate and to match. */
const UNRATED_FILTERS: FilterKey[] = ['productName', ...PLATFORM_KEYS];
const NO_PLATFORM_DEVICES: PlatformDevice[] = [];

const MORE_BIOS_FILTERS: FilterKey[] = ['machine', 'bios', 'severity', 'version', 'build'];

/** Says which devices the view covers. */
function Scope({ view }: { view: View }) {
  const { t } = useI18n();
  const platform = platformOfView(view);
  if (view === 'permissions') return null;
  return <p class="note">{platform ? t('scope.platform', { platform: t(`view.${platform}`) }) : t(view === 'alerts' ? 'scope.alerts' : 'scope.windows')}</p>;
}

export function Dashboard({ source, auth, consented }: { source: DataSource; auth: AuthService | null; consented: Feature[] }) {
  const data = useDashboard(source, consented);
  const { view, section, state, update } = useRoute();
  const [selected, setSelected] = useState<Device | null>(null);
  const [appsOpen, setAppsOpen] = useState(false);
  const closeDevice = useCallback(() => {
    setSelected(null);
    setAppsOpen(false);
  }, []);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [notice, setNotice] = useState<PlainKey | null>(null);
  const i18n = useI18n();
  const { t, compare } = i18n;
  const demo = auth === null;
  const platform = platformOfView(view);

  const all = data.devices.data;
  const key = filterKey(view, state);
  const filters = useMemo(() => parseHash(key).state, [key]);
  const devices = useMemo(() => filterDevices(all ?? [], filters), [all, filters]);
  const loaded = all !== null;

  const onBios = view === 'bios';
  const lenovo = useMemo(() => (all ?? []).filter(isLenovo), [all]);
  const lenovoIds = useMemo(() => lenovo.map((device) => device.id), [lenovo]);
  const bios = useBios(source, lenovoIds, onBios && !data.devices.loading, selected && isLenovo(selected) ? selected.id : null);
  const { readings } = bios;
  const onApps = view === 'apps';
  const selection = useMemo(() => devices.map((device) => device.id), [devices]);
  const apps = useApps(source, onApps && !data.waitingForConsent, selection, isFiltered(state), selected && appsOpen ? selected.id : null);
  const platforms = usePlatforms(source, platform !== null && !data.waitingForConsent, data.companies);
  const onApple = isApple(platform);
  const [selectedPlatformId, setSelectedPlatformId] = useState<string | null>(null);
  const apple = useAppleCatalog(source, onApple || catalogOpen);
  const appleCatalog = apple.data;
  const hardware = useAppleHardware(source, platforms.devices, appleCatalog, onApple ? platform : null, !platforms.list.loading && !apple.loading, selectedPlatformId);
  const { devices: rated } = hardware;
  const platformAll = useMemo(() => (platform && rated?.filter((device) => device.platform === platform)) ?? NO_PLATFORM_DEVICES, [platform, rated]);
  const platformItems = useMemo(() => filterPlatform(platformAll, filters), [platformAll, filters]);
  // Looked up again, because the rating can arrive while the details are open.
  const selectedPlatform = useMemo(() => (selectedPlatformId === null ? null : (rated?.find(({ id }) => id === selectedPlatformId) ?? null)), [rated, selectedPlatformId]);
  const biosCatalog = bios.catalog.data;
  const biosAll = useMemo(() => (onBios ? lenovo.map((device) => assessBios(device, readings.get(device.id), biosCatalog)) : []), [onBios, lenovo, readings, biosCatalog]);
  const biosItems = useMemo(() => filterBios(biosAll, filters), [biosAll, filters]);
  const optionsOf = useCallback<OptionsOf>(
    (name) =>
      name === 'machine' || name === 'bios' || name === 'severity'
        ? biosOptions(biosAll, filters, name, compare)
        : filterOptions(onBios ? biosMatches(biosAll, filters) : (all ?? []), filters, name as SnapshotKey, compare),
    [all, onBios, biosAll, filters, compare],
  );
  const platformOptionsOf = useCallback<OptionsOf>((name) => platformOptions(platformAll, filters, name as PlatformKey | AppleKey | 'company', compare), [platformAll, filters, compare]);

  useLayoutEffect(() => {
    document.title = t('app.pageTitle', { view: t(`view.${view}`) });
  }, [t, view]);

  const shownView = useRef(view);
  useEffect(() => {
    if (section && loaded) document.getElementById(section)?.scrollIntoView();
    else if (shownView.current !== view) window.scrollTo(0, 0);
    shownView.current = view;
  }, [section, loaded, view]);

  const { refresh: refreshDevices } = data;
  const { reset: resetBios } = bios;
  const { reload: reloadPlatforms } = platforms;
  const { reload: reloadApple } = apple;
  const { reset: resetHardware } = hardware;
  // App data stays, because Intune updates it once a day at most. The apps view has its own action.
  const refresh = useCallback(() => {
    resetBios();
    reloadPlatforms();
    reloadApple();
    resetHardware();
    refreshDevices();
  }, [resetBios, reloadPlatforms, reloadApple, resetHardware, refreshDevices]);
  const report = useCallback((error: unknown) => setNotice(authMessage(classifyAuthError(error)).text), []);
  const handlers = useCallback<HandlersFor>(
    (feature) => ({
      signIn: () => void auth?.signIn().catch(report),
      access: () => void auth?.requestAccess(feature).catch(report),
      consent: () => auth?.grantAdminConsent([feature]),
      retry: refresh,
    }),
    [auth, refresh, report],
  );

  // The devices of the other platforms are loaded on their own.
  const refreshedAt = platform ? platforms.list.shown.loadedAt : data.refreshedAt;
  const exportContext = { state, tenantName: data.tenantName, refreshedAt, demo, i18n };
  const watchExport = (done: Promise<void>) => void done.catch(() => setNotice('exportMenu.failed'));
  const onExport = (format: ExportFormat) =>
    watchExport(onBios ? exportBios(format, sortBios(biosItems, state, compare), biosCatalog, exportContext) : exportDevices(format, sortDevices(devices, state, compare), exportContext));

  const catalog = data.catalog.data;
  const onWindows = view !== 'permissions' && !platform;
  const needsDevices = view === 'overview' || view === 'patches' || onBios;

  return (
    <>
      <a
        class="skip"
        href="#main"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById('main')?.focus();
        }}
      >
        {t('app.skip')}
      </a>
      {demo && (
        <div class="demo" role="note">
          {i18n.rich('app.demo')} <a href={import.meta.env.BASE_URL}>{t('app.demo.leave')}</a>
        </div>
      )}
      <div class="app">
        <Header data={{ ...data, refreshedAt, refresh }} account={auth?.account ?? null} view={view} state={state} onCatalog={() => setCatalogOpen(true)} onSignOut={() => void auth?.signOut().catch(report)} />
        {all && onWindows && !onApps && <FilterBar more={onBios ? MORE_BIOS_FILTERS : MORE_FILTERS} optionsOf={optionsOf} state={state} update={update} results={onBios ? biosItems.length : devices.length} onExport={onExport} />}
        {platform && platformAll.length > 0 && (
          <FilterBar platform apple={onApple} more={!onApple ? PLATFORM_KEYS : appleCatalog ? APPLE_FILTERS : UNRATED_FILTERS} optionsOf={platformOptionsOf} state={state} update={update} results={platformItems.length} onExport={(format) => watchExport(exportPlatform(format, platform, sortPlatform(platformItems, state, compare), platforms.list.shown.complete, appleCatalog, exportContext))} />
        )}
        <main id="main" tabIndex={-1}>
          <Scope view={view} />
          {notice && (
            <div class="banner" role="alert">
              {t(notice)}
            </div>
          )}
          {data.waitingForConsent && (
            <div class="banner" role="status">
              {t('app.waitingForConsent')}
            </div>
          )}
          {data.throttledUntil !== null && data.devices.loading && !platform && (
            <div class="banner">
              <Throttled until={data.throttledUntil} />
            </div>
          )}
          {all && data.companies.problem && onWindows && (
            <details class="banner">
              <summary>{t('app.companiesLimited', { reason: t(data.companies.problem.title) })}</summary>
              <ProblemMessage problem={data.companies.problem} handlers={handlers('company')} />
            </details>
          )}
          {data.devices.problem && onWindows && (
            <Card title={all ? t('app.refreshFailed') : t('field.devices')}>
              <ProblemMessage problem={data.devices.problem} handlers={handlers('core')} />
            </Card>
          )}
          {needsDevices && !all && !data.devices.problem && (
            <Skeletons text={data.progress > 0 ? t('app.devicesLoaded', { count: data.progress }) : t('app.devicesLoading')} />
          )}
          {needsDevices && all?.length === 0 && (
            <Card title={t('field.devices')}>
              <Empty>{t('app.noDevices')}</Empty>
            </Card>
          )}
          {all && all.length > 0 && view === 'overview' && <Overview data={data} all={all} devices={devices} filters={filters} state={state} update={update} demo={demo} onSelect={setSelected} />}
          {all && all.length > 0 && view === 'patches' && (
            <UpdatesView catalog={data.catalog} devices={devices} buildDevices={filterDevices(all, { ...state, build: [] })} state={state} update={update} />
          )}
          {all && all.length > 0 && onBios && (
            <BiosView bios={bios} all={biosAll} items={biosItems} filters={filters} state={state} update={update} handlers={{ ...handlers('core'), retry: bios.retry }} onSelect={setSelected} />
          )}
          {onApps && <AppsView apps={apps} all={all} devices={devices} moreFilters={MORE_FILTERS} optionsOf={optionsOf} state={state} update={update} handlers={handlers('core')} exportContext={exportContext} watchExport={watchExport} onSelect={setSelected} />}
          {platform && (
            <PlatformView key={platform} platform={platform} data={platforms} apple={apple} hardware={hardware} all={platformAll} devices={platformItems} filters={filters} state={state} update={update} handlers={handlers} onSelect={({ id }) => setSelectedPlatformId(id)} />
          )}
          {view === 'alerts' && (
            <SecurityView data={data} devices={devices} threatDevices={filterDevices(all ?? [], { ...state, threat: [] })} state={state} update={update} handlers={handlers} onSelect={setSelected} />
          )}
          {view === 'permissions' && auth && (
            <PermissionsView isGranted={source.isGranted} handlers={handlers} onConsentAll={() => auth.grantAdminConsent(['core', 'company', 'alerts'])} />
          )}
        </main>
        <Footer>
          <span>
            {catalog
              ? t(isOutdated(catalog, new Date()) ? 'release.dateOutdated' : 'release.date', { date: i18n.dateTime(catalog.generatedAt) })
              : data.catalog.loading
                ? t('release.loadingFooter')
                : t('release.missingFooter')}
          </span>
          {onBios && biosCatalog && <span>{t(isOutdated(biosCatalog, new Date()) ? 'bios.catalogDateOutdated' : 'bios.catalogDate', { date: i18n.dateTime(biosCatalog.generatedAt) })}</span>}
          {onApple && appleCatalog && <span>{t(isOutdated(appleCatalog, new Date()) ? 'apple.dateOutdated' : 'apple.date', { date: i18n.dateTime(appleCatalog.generatedAt) })}</span>}
          {data.skus.problem && <span>{t('app.editionUnavailable')}</span>}
          {refreshedAt && <span>{t('app.deviceData', { date: i18n.dateTime(refreshedAt) })}</span>}
        </Footer>
      </div>
      {selected && <DeviceDrawer device={selected} biosItem={isLenovo(selected) ? assessBios(selected, readings.get(selected.id), biosCatalog) : null} bios={bios} apps={apps.devices} appsOpen={appsOpen} onAppsToggle={setAppsOpen} alerts={data.alerts.data} tenantName={data.tenantName} demo={demo} onClose={closeDevice} />}
      {selectedPlatform?.platform && <PlatformDrawer platform={selectedPlatform.platform} device={selectedPlatform} apple={apple} hardware={hardware} tenantName={data.tenantName} demo={demo} onClose={() => setSelectedPlatformId(null)} />}
      {catalogOpen && <CatalogDialog catalog={data.catalog} apple={apple} appleFirst={onApple} onClose={() => setCatalogOpen(false)} />}
    </>
  );
}
