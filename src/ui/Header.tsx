import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Account } from '../auth/service';
import type { DashboardData } from '../data/useDashboard';
import { formatHash, stateForView, VIEW_GROUPS, type View, type ViewState } from '../domain/view';
import { useI18n } from '../i18n/context';
import { usePopup } from './components';
import { Icon } from './icons';
import { LanguageMenu, Logo, ThemeButton } from './Shell';

function AccountMenu({ account, tenantName, onSignOut }: { account: Account; tenantName: string | null; onSignOut: () => void }) {
  const { t } = useI18n();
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
            <strong>{t('field.tenant')}</strong>
            <br />
            {tenantName ?? t('header.tenantUnnamed')}
            <br />
            <span class="small muted">{account.tenantId}</span>
          </p>
          <button type="button" class="btn" onClick={onSignOut}>
            {t('header.signOut')}
          </button>
        </div>
      </details>
    </div>
  );
}

function LastUpdate({ date }: { date: Date }) {
  const i18n = useI18n();
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((value) => value + 1), 30_000);
    return () => clearInterval(timer);
  }, []);
  return (
    <span class="small muted" title={i18n.dateTime(date)}>
      {i18n.t('header.updated', { time: i18n.relative(date) })}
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
  const i18n = useI18n();
  const { t } = i18n;
  const demo = account === null;
  const nav = useRef<HTMLElement>(null);
  // The navigation scrolls on small screens and must show where the user is.
  useLayoutEffect(() => {
    const link = nav.current?.querySelector('[aria-current]');
    if (!nav.current || !link) return;
    const [outer, inner] = [nav.current.getBoundingClientRect(), link.getBoundingClientRect()];
    nav.current.scrollLeft += Math.min(0, inner.left - outer.left) + Math.max(0, inner.right - outer.right);
  }, [view, i18n]);
  const busy = data.devices.loading;
  const openAlerts = data.alerts.data?.filter((alert) => alert.status !== 'resolved').length ?? 0;
  return (
    <header class="header">
      <Logo />
      <h1>
        Intune Dashboard
      </h1>
      {demo ? <span class="badge mock">{t('header.demo')}</span> : <span class="badge live">{t('header.live')}</span>}
      <nav ref={nav} class="nav" aria-label={t('header.nav')}>
        {VIEW_GROUPS.map((group) => (
          <div key={group.key} class="group" role="group" aria-labelledby={`nav-${group.key}`}>
            <span id={`nav-${group.key}`}>{t(`nav.${group.key}`)}</span>
            <div>
              {group.views
                .filter((item) => !demo || item !== 'permissions')
                .map((item) => (
                  <a key={item} href={formatHash(item, stateForView(item, view, state))} aria-current={item === view ? 'page' : undefined}>
                    {t(`view.${item}`)}
                    {item === 'alerts' && openAlerts > 0 && (
                      <span class="count-badge" title={t('header.openAlerts.hint', { count: openAlerts })}>
                        <span aria-hidden="true">{i18n.number(openAlerts)}</span>
                        <span class="sr-only">{t('header.openAlerts', { count: openAlerts })}</span>
                      </span>
                    )}
                  </a>
                ))}
            </div>
          </div>
        ))}
      </nav>
      <div class="actions">
        {data.refreshedAt && <LastUpdate date={data.refreshedAt} />}
        <button type="button" class="btn" disabled={busy} onClick={data.refresh}>
          <Icon name="refresh" /> {busy ? t('value.loading') : t('header.refresh')}
        </button>
        <button type="button" class="btn icon" aria-label={t('catalog.title')} title={t('catalog.title')} onClick={onCatalog}>
          <Icon name="book" />
        </button>
        <LanguageMenu />
        <ThemeButton />
        {account && <AccountMenu account={account} tenantName={data.tenantName} onSignOut={onSignOut} />}
      </div>
    </header>
  );
}
