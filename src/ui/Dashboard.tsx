import { useCallback, useEffect, useMemo, useState } from 'preact/hooks';
import { classifyAuthError, AUTH_MESSAGES } from '../auth/errors';
import type { Feature } from '../auth/scopes';
import type { Account, AuthService } from '../auth/service';
import { isOutdated } from '../data/releases';
import type { DataSource } from '../data/source';
import { useDashboard } from '../data/useDashboard';
import { applyFilters, formatHash, isFiltered, parseHash, VIEWS, type Filters } from '../domain/filters';
import type { Device } from '../domain/types';
import { Card, Empty, Loading, ProblemMessage } from './components';
import { DeviceDialog, DevicesView } from './DevicesView';
import { FilterBar } from './FilterBar';
import { formatDateTime, formatNumber, VIEW_LABELS } from './labels';
import { Footer, ThemeButton } from './Shell';
import { Alerts, Overview, Patches, Permissions, Risk, Trend, type HandlersFor } from './views';

function useRoute() {
  const [route, setRoute] = useState(() => parseHash(window.location.hash));
  useEffect(() => {
    const update = () => setRoute(parseHash(window.location.hash));
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  const setFilters = useCallback((filters: Filters) => {
    // Filters replace the history entry, so that "back" leads to the previous view.
    const { view } = parseHash(window.location.hash);
    window.history.replaceState(null, '', formatHash(view, filters));
    setRoute({ view, filters });
  }, []);
  return { ...route, setFilters };
}

function AccountMenu({ account, tenantName, onSignOut }: { account: Account; tenantName: string | null; onSignOut: () => void }) {
  return (
    <details class="account">
      <summary>{account.username}</summary>
      <div class="popover">
        <p>
          <strong>{account.name}</strong>
          <br />
          {account.username}
        </p>
        <p>
          <strong>Mandant</strong>
          <br />
          {tenantName ?? 'Name nicht verfügbar'}
          <br />
          <small>{account.tenantId}</small>
        </p>
        <button type="button" onClick={onSignOut}>
          Abmelden
        </button>
      </div>
    </details>
  );
}

export function Dashboard({ source, auth, consented }: { source: DataSource; auth: AuthService | null; consented: Feature[] }) {
  const data = useDashboard(source, consented);
  const { view, filters, setFilters } = useRoute();
  const [selected, setSelected] = useState<Device | null>(null);
  const [notice, setNotice] = useState('');
  const demo = auth === null;

  const all = data.devices.data;
  const devices = useMemo(() => applyFilters(all ?? [], filters), [all, filters]);
  const alerts = useMemo(() => {
    if (!data.alerts.data || !isFiltered(filters)) return data.alerts.data;
    const ids = new Set(devices.map((device) => device.id));
    return data.alerts.data.filter((alert) => alert.deviceIds.some((id) => ids.has(id)));
  }, [data.alerts.data, devices, filters]);

  useEffect(() => {
    document.title = `${VIEW_LABELS[view]} – Windows Dashboard (Intune)`;
  }, [view]);

  const { refresh } = data;
  const handlers = useCallback<HandlersFor>(
    (feature) => {
      const start = (action: Promise<void> | undefined) => {
        action?.catch((error: unknown) => setNotice(AUTH_MESSAGES[classifyAuthError(error)].text));
      };
      return {
        signIn: () => start(auth?.signIn()),
        access: () => start(auth?.requestAccess(feature)),
        consent: () => auth?.grantAdminConsent([feature]),
        retry: refresh,
      };
    },
    [auth, refresh],
  );

  const props = { data, devices, alerts, filters, handlers };
  const needsDevices = view !== 'alerts' && view !== 'permissions' && view !== 'trend';
  const catalog = data.catalog.data;

  return (
    <>
      <a class="skip" href="#main" onClick={(event) => { event.preventDefault(); document.getElementById('main')?.focus(); }}>
        Zum Inhalt springen
      </a>
      {demo && (
        <div class="demo" role="note">
          <strong>Demo-Modus:</strong> Alle Geräte, Benutzer und Alarme sind erfunden. <a href={import.meta.env.BASE_URL}>Demo beenden</a>
        </div>
      )}
      <header class="top">
        <h1>
          Windows Dashboard <small>(Intune)</small>
        </h1>
        <div class="row">
          <button type="button" disabled={data.devices.loading} onClick={refresh}>
            {data.devices.loading ? 'Wird geladen …' : 'Aktualisieren'}
          </button>
          <ThemeButton />
          {auth?.account && (
            <AccountMenu
              account={auth.account}
              tenantName={data.tenantName}
              onSignOut={() => void auth.signOut().catch((error: unknown) => setNotice(AUTH_MESSAGES[classifyAuthError(error)].text))}
            />
          )}
        </div>
      </header>
      <nav class="tabs" aria-label="Bereiche">
        {VIEWS.filter((item) => !demo || item !== 'permissions').map((item) => (
          <a key={item} href={formatHash(item, filters)} aria-current={item === view ? 'page' : undefined}>
            {VIEW_LABELS[item]}
          </a>
        ))}
      </nav>
      <main id="main" tabIndex={-1}>
        {notice && <div class="banner" role="alert">{notice}</div>}
        {data.waitingForConsent && <div class="banner" role="status">Die Zustimmung wurde erteilt und wird gerade wirksam. Das kann bis zu zwei Minuten dauern.</div>}
        {data.throttledSeconds !== null && data.devices.loading && (
          <div class="banner" role="status">Microsoft Graph begrenzt die Anfragen. Nächster Versuch in {data.throttledSeconds} Sekunden.</div>
        )}
        {all && view !== 'permissions' && <FilterBar devices={all} filters={filters} shown={devices.length} onChange={setFilters} />}
        {all && data.companies.problem && view !== 'permissions' && (
          <details class="banner">
            <summary>Firmenangaben eingeschränkt: {data.companies.problem.title}</summary>
            <ProblemMessage problem={data.companies.problem} handlers={handlers('company')} />
          </details>
        )}
        {data.devices.problem && view !== 'permissions' && (
          <Card title={all ? 'Aktualisierung fehlgeschlagen' : 'Geräte'}>
            <ProblemMessage problem={data.devices.problem} handlers={handlers('core')} />
          </Card>
        )}
        {needsDevices && !all && !data.devices.problem && (
          <Loading text={data.progress > 0 ? `${formatNumber(data.progress)} Geräte geladen …` : 'Geräte werden geladen …'} />
        )}
        {needsDevices && all?.length === 0 && <Empty>In diesem Mandanten sind keine Windows-Geräte in Intune registriert.</Empty>}
        {needsDevices && all && all.length > 0 && (
          <>
            {view === 'overview' && <Overview {...props} />}
            {view === 'devices' && <DevicesView devices={devices} alerts={data.alerts.data} onSelect={setSelected} />}
            {view === 'patches' && <Patches {...props} />}
            {view === 'risk' && <Risk {...props} onSelect={setSelected} />}
          </>
        )}
        {view === 'trend' && <Trend {...props} demo={demo} />}
        {view === 'alerts' && <Alerts {...props} onSelect={setSelected} />}
        {view === 'permissions' && auth && (
          <Permissions isGranted={source.isGranted} handlers={handlers} onConsentAll={() => auth.grantAdminConsent(['core', 'company', 'alerts'])} />
        )}
      </main>
      {selected && <DeviceDialog device={selected} alerts={data.alerts.data} onClose={() => setSelected(null)} />}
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
    </>
  );
}
