import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { authMessage, classifyAuthError } from '../auth/errors';
import type { Feature } from '../auth/scopes';
import type { AuthService } from '../auth/service';
import { isOutdated } from '../data/releases';
import type { DataSource } from '../data/source';
import { useBios } from '../data/useBios';
import { useDashboard } from '../data/useDashboard';
import { assessBios, isLenovo } from '../domain/bios';
import { biosMatches, biosOptions, filterBios, sortBios } from '../domain/biosView';
import type { Device } from '../domain/types';
import { filterDevices, filterKey, filterOptions, formatHash, parseHash, sortDevices, type FilterKey, type SnapshotKey } from '../domain/view';
import { useI18n } from '../i18n/context';
import type { PlainKey } from '../i18n/types';
import { BiosView } from './BiosView';
import { CatalogDialog } from './CatalogDialog';
import { Card, Empty, ProblemMessage, Skeletons, type HandlersFor } from './components';
import { DeviceDrawer } from './DeviceDrawer';
import { exportBios, exportDevices } from './download';
import { FilterBar, type ExportFormat, type OptionsOf, type Update } from './FilterBar';
import { Header } from './Header';
import { formatDateTime, formatNumber, VIEW_LABELS } from './labels';
import { Overview } from './Overview';
import { PermissionsView } from './PermissionsView';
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
const MORE_BIOS_FILTERS: FilterKey[] = ['machine', 'bios', 'severity', 'version', 'build'];

export function Dashboard({ source, auth, consented }: { source: DataSource; auth: AuthService | null; consented: Feature[] }) {
  const data = useDashboard(source, consented);
  const { view, section, state, update } = useRoute();
  const [selected, setSelected] = useState<Device | null>(null);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [notice, setNotice] = useState<PlainKey | null>(null);
  const i18n = useI18n();
  const { t } = i18n;
  const demo = auth === null;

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
  const biosCatalog = bios.catalog.data;
  const biosAll = useMemo(() => (onBios ? lenovo.map((device) => assessBios(device, readings.get(device.id), biosCatalog)) : []), [onBios, lenovo, readings, biosCatalog]);
  const biosItems = useMemo(() => filterBios(biosAll, filters), [biosAll, filters]);
  const optionsOf = useCallback<OptionsOf>(
    (name) =>
      name === 'machine' || name === 'bios' || name === 'severity'
        ? biosOptions(biosAll, filters, name)
        : filterOptions(onBios ? biosMatches(biosAll, filters) : (all ?? []), filters, name as SnapshotKey),
    [all, onBios, biosAll, filters],
  );

  useEffect(() => {
    document.title = `${VIEW_LABELS[view]} – Windows Dashboard (Intune)`;
  }, [view]);

  const shownView = useRef(view);
  useEffect(() => {
    if (section && loaded) document.getElementById(section)?.scrollIntoView();
    else if (shownView.current !== view) window.scrollTo(0, 0);
    shownView.current = view;
  }, [section, loaded, view]);

  const { refresh: refreshDevices } = data;
  const { reset: resetBios } = bios;
  const refresh = useCallback(() => {
    resetBios();
    refreshDevices();
  }, [resetBios, refreshDevices]);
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

  const onExport = (format: ExportFormat) => {
    const context = { state, tenantName: data.tenantName, refreshedAt: data.refreshedAt, demo, i18n };
    const done = onBios ? exportBios(format, sortBios(biosItems, state), biosCatalog, context) : exportDevices(format, sortDevices(devices, state), context);
    done.catch(() =>
      setNotice('exportMenu.failed'),
    );
  };

  const catalog = data.catalog.data;
  const onDashboard = view !== 'permissions';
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
        Zum Inhalt springen
      </a>
      {demo && (
        <div class="demo" role="note">
          <strong>Demo-Modus:</strong> Alle Geräte, Benutzer und Alarme sind erfunden. <a href={import.meta.env.BASE_URL}>Demo beenden</a>
        </div>
      )}
      <div class="app">
        <Header data={{ ...data, refresh }} account={auth?.account ?? null} view={view} state={state} onCatalog={() => setCatalogOpen(true)} onSignOut={() => void auth?.signOut().catch(report)} />
        {all && onDashboard && <FilterBar more={onBios ? MORE_BIOS_FILTERS : MORE_FILTERS} optionsOf={optionsOf} state={state} update={update} results={onBios ? biosItems.length : devices.length} onExport={onExport} />}
        <main id="main" tabIndex={-1}>
          {notice && (
            <div class="banner" role="alert">
              {t(notice)}
            </div>
          )}
          {data.waitingForConsent && (
            <div class="banner" role="status">
              Die Zustimmung wurde erteilt und wird gerade wirksam. Das kann bis zu zwei Minuten dauern.
            </div>
          )}
          {data.throttledSeconds !== null && data.devices.loading && (
            <div class="banner" role="status">
              Microsoft Graph begrenzt die Anfragen. Nächster Versuch in {data.throttledSeconds} Sekunden.
            </div>
          )}
          {all && data.companies.problem && onDashboard && (
            <details class="banner">
              <summary>Firmenangaben eingeschränkt: {t(data.companies.problem.title)}</summary>
              <ProblemMessage problem={data.companies.problem} handlers={handlers('company')} />
            </details>
          )}
          {data.devices.problem && onDashboard && (
            <Card title={all ? 'Aktualisierung fehlgeschlagen' : 'Geräte'}>
              <ProblemMessage problem={data.devices.problem} handlers={handlers('core')} />
            </Card>
          )}
          {needsDevices && !all && !data.devices.problem && (
            <Skeletons text={data.progress > 0 ? `${formatNumber(data.progress)} Geräte geladen …` : 'Geräte werden geladen …'} />
          )}
          {needsDevices && all?.length === 0 && (
            <Card title="Geräte">
              <Empty>In diesem Mandanten sind keine Windows-Geräte in Intune registriert.</Empty>
            </Card>
          )}
          {all && all.length > 0 && view === 'overview' && <Overview data={data} all={all} devices={devices} filters={filters} state={state} update={update} demo={demo} onSelect={setSelected} />}
          {all && all.length > 0 && view === 'patches' && (
            <UpdatesView catalog={data.catalog} devices={devices} buildDevices={filterDevices(all, { ...state, build: [] })} state={state} update={update} />
          )}
          {all && all.length > 0 && onBios && (
            <BiosView bios={bios} all={biosAll} items={biosItems} filters={filters} state={state} update={update} handlers={{ ...handlers('core'), retry: bios.retry }} onSelect={setSelected} />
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
              ? `Windows-Releasedaten: Stand ${formatDateTime(catalog.generatedAt)}${isOutdated(catalog, new Date()) ? ' (veraltet)' : ''}`
              : data.catalog.loading
                ? 'Windows-Releasedaten werden geladen'
                : 'Windows-Releasedaten nicht verfügbar'}
          </span>
          {onBios && biosCatalog && <span>{`Lenovo-BIOS-Daten: Stand ${formatDateTime(biosCatalog.generatedAt)}${isOutdated(biosCatalog, new Date()) ? ' (veraltet)' : ''}`}</span>}
          {data.skus.problem && <span>Edition nicht verfügbar</span>}
          {data.refreshedAt && <span>Gerätedaten: {formatDateTime(data.refreshedAt)}</span>}
        </Footer>
      </div>
      {selected && <DeviceDrawer device={selected} biosItem={isLenovo(selected) ? assessBios(selected, readings.get(selected.id), biosCatalog) : null} bios={bios} alerts={data.alerts.data} tenantName={data.tenantName} demo={demo} onClose={() => setSelected(null)} />}
      {catalogOpen && <CatalogDialog catalog={data.catalog} onClose={() => setCatalogOpen(false)} />}
    </>
  );
}
