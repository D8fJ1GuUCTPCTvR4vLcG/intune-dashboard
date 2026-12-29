import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { classifyAuthError, AUTH_MESSAGES } from '../auth/errors';
import type { Feature } from '../auth/scopes';
import type { AuthService } from '../auth/service';
import { isOutdated } from '../data/releases';
import type { DataSource } from '../data/source';
import { useDashboard } from '../data/useDashboard';
import type { Device } from '../domain/types';
import { filterDevices, filterKey, formatHash, parseHash, sortDevices } from '../domain/view';
import { CatalogDialog } from './CatalogDialog';
import { Card, Empty, ProblemMessage, Skeletons, type HandlersFor } from './components';
import { DeviceDrawer } from './DeviceDrawer';
import { exportDevices } from './download';
import { FilterBar, type ExportFormat, type Update } from './FilterBar';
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

export function Dashboard({ source, auth, consented }: { source: DataSource; auth: AuthService | null; consented: Feature[] }) {
  const data = useDashboard(source, consented);
  const { view, section, state, update } = useRoute();
  const [selected, setSelected] = useState<Device | null>(null);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const demo = auth === null;

  const all = data.devices.data;
  const key = filterKey(state);
  const filters = useMemo(() => parseHash(key).state, [key]);
  const devices = useMemo(() => filterDevices(all ?? [], filters), [all, filters]);
  const loaded = all !== null;

  useEffect(() => {
    document.title = `${VIEW_LABELS[view]} – Windows Dashboard (Intune)`;
  }, [view]);

  const shownView = useRef(view);
  useEffect(() => {
    if (section && loaded) document.getElementById(section)?.scrollIntoView();
    else if (shownView.current !== view) window.scrollTo(0, 0);
    shownView.current = view;
  }, [section, loaded, view]);

  const { refresh } = data;
  const report = useCallback((error: unknown) => setNotice(AUTH_MESSAGES[classifyAuthError(error)].text), []);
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
    exportDevices(format, { devices: sortDevices(devices, state), state, tenantName: data.tenantName, refreshedAt: data.refreshedAt, demo }).catch(() =>
      setNotice('Der Export ist fehlgeschlagen. Bitte laden Sie die Seite neu und versuchen Sie es erneut.'),
    );
  };

  const catalog = data.catalog.data;
  const onDashboard = view !== 'permissions';
  const needsDevices = view === 'overview' || view === 'patches';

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
        <Header data={data} account={auth?.account ?? null} view={view} state={state} onCatalog={() => setCatalogOpen(true)} onSignOut={() => void auth?.signOut().catch(report)} />
        {all && onDashboard && <FilterBar devices={all} state={state} update={update} results={devices.length} onExport={onExport} />}
        <main id="main" tabIndex={-1}>
          {notice && (
            <div class="banner" role="alert">
              {notice}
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
              <summary>Firmenangaben eingeschränkt: {data.companies.problem.title}</summary>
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
          {data.skus.problem && <span>Edition nicht verfügbar</span>}
          {data.refreshedAt && <span>Gerätedaten: {formatDateTime(data.refreshedAt)}</span>}
        </Footer>
      </div>
      {selected && <DeviceDrawer device={selected} alerts={data.alerts.data} tenantName={data.tenantName} demo={demo} onClose={() => setSelected(null)} />}
      {catalogOpen && <CatalogDialog catalog={data.catalog} onClose={() => setCatalogOpen(false)} />}
    </>
  );
}
