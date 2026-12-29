import { useEffect, useState } from 'preact/hooks';
import type { Account } from '../auth/service';
import type { DashboardData } from '../data/useDashboard';
import { formatHash, VIEWS, type View, type ViewState } from '../domain/view';
import { usePopup } from './components';
import { Icon } from './icons';
import { formatDateTime, formatNumber, relativeTime, VIEW_LABELS } from './labels';
import { Logo, ThemeButton } from './Shell';

function AccountMenu({ account, tenantName, onSignOut }: { account: Account; tenantName: string | null; onSignOut: () => void }) {
  const { open, setOpen, root } = usePopup();
  return (
    <div ref={root}>
      <details class="account select" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
        <summary class="btn" title={account.username}>
          <span>{account.username}</span>
          <Icon name="chevron" size={14} />
        </summary>
        <div class="popover end">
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
            <span class="small muted">{account.tenantId}</span>
          </p>
          <button type="button" class="btn" onClick={onSignOut}>
            Abmelden
          </button>
        </div>
      </details>
    </div>
  );
}

function LastUpdate({ date }: { date: Date }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((value) => value + 1), 30_000);
    return () => clearInterval(timer);
  }, []);
  return (
    <span class="small muted" title={formatDateTime(date)}>
      Aktualisiert {relativeTime(date)}
    </span>
  );
}

interface HeaderProps {
  data: DashboardData;
  account: Account | null;
  view: View;
  state: ViewState;
  onCatalog: () => void;
  onSignOut: () => void;
}

export function Header({ data, account, view, state, onCatalog, onSignOut }: HeaderProps) {
  const demo = account === null;
  const busy = data.devices.loading;
  const openAlerts = data.alerts.data?.filter((alert) => alert.status !== 'resolved').length ?? 0;
  return (
    <header class="header">
      <Logo />
      <h1>
        Windows Dashboard <small>(Intune)</small>
      </h1>
      {demo ? <span class="badge mock">Demo-Daten</span> : <span class="badge live">Live · Graph</span>}
      <nav class="nav" aria-label="Bereiche">
        {VIEWS.filter((item) => !demo || item !== 'permissions').map((item) => (
          <a key={item} href={formatHash(item, (item === 'bios') === (view === 'bios') ? state : { ...state, page: 1 })} aria-current={item === view ? 'page' : undefined}>
            {VIEW_LABELS[item]}
            {item === 'alerts' && openAlerts > 0 && (
              <span class="count-badge" title={`${formatNumber(openAlerts)} offene Microsoft-Sicherheitsalarme`}>
                {formatNumber(openAlerts)}
                <span class="sr-only"> offene Sicherheitsalarme</span>
              </span>
            )}
          </a>
        ))}
      </nav>
      <div class="actions">
        {data.refreshedAt && <LastUpdate date={data.refreshedAt} />}
        <button type="button" class="btn" disabled={busy} onClick={data.refresh}>
          <Icon name="refresh" /> {busy ? 'Wird geladen …' : 'Aktualisieren'}
        </button>
        <button type="button" class="btn icon" aria-label="Windows-Build-Katalog" title="Windows-Build-Katalog" onClick={onCatalog}>
          <Icon name="book" />
        </button>
        <ThemeButton />
        {account && <AccountMenu account={account} tenantName={data.tenantName} onSignOut={onSignOut} />}
      </div>
    </header>
  );
}
