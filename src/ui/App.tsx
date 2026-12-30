import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { readConsentResponse, takeFeatures, type ConsentResult } from '../auth/consent';
import { authMessage, classifyAuthError, errorReference } from '../auth/errors';
import type { Feature } from '../auth/scopes';
import { createAuthService, type AuthService } from '../auth/service';
import { CLIENT_ID } from '../config';
import { createGraphSource, type DataSource } from '../data/source';
import { useI18n } from '../i18n/context';
import type { PlainKey } from '../i18n/types';
import { Dashboard } from './Dashboard';
import { Footer, LanguageMenu, Logo, ThemeButton } from './Shell';

const DEMO_DEVICES = 600;
const DEMO_LIMIT = 10_000;

type State =
  | { step: 'loading' }
  | { step: 'configuration' }
  | { step: 'signedOut'; auth: AuthService | null; error: unknown; consent: ConsentResult | null }
  | { step: 'ready'; auth: AuthService | null; source: DataSource; consented: Feature[] };

async function start(): Promise<State> {
  const params = new URLSearchParams(window.location.search);
  if (params.has('demo')) {
    const { createDemoSource } = await import('../demo/source');
    const count = Number(params.get('devices')) || DEMO_DEVICES;
    return { step: 'ready', auth: null, source: createDemoSource(Math.min(Math.max(1, Math.floor(count)), DEMO_LIMIT)), consented: [] };
  }
  if (!CLIENT_ID) return { step: 'configuration' };
  // Read before the authentication library cleans the address bar.
  const consent = readConsentResponse(window.location.search, sessionStorage);
  const features = consent ? takeFeatures(sessionStorage) : [];
  try {
    const { service, error } = await createAuthService(CLIENT_ID);
    if (!service.account || error || (consent && consent !== 'granted' && features.includes('core'))) {
      return { step: 'signedOut', auth: service, error, consent };
    }
    if (import.meta.env.DEV && params.has('measure')) {
      const { measure } = await import('../dev/measure');
      void measure((forceRefresh) => service.getToken('core', forceRefresh), params.get('measure') === 'full');
      return { step: 'loading' };
    }
    return {
      step: 'ready',
      auth: service,
      source: createGraphSource(service, service.account.tenantId),
      consented: consent === 'granted' ? features : [],
    };
  } catch (error) {
    return { step: 'signedOut', auth: null, error, consent };
  }
}

const Page = ({ children }: { children: ComponentChildren }) => (
  <>
    <main class="card welcome">
      <div class="row">
        <Logo />
        <h1>
          Windows Dashboard <small>(Intune)</small>
        </h1>
        <span class="spacer" />
        <LanguageMenu />
        <ThemeButton />
      </div>
      {children}
    </main>
    <div class="app">
      <Footer />
    </div>
  </>
);

const DemoLink = () => (
  <p>
    <a href="?demo=1">{useI18n().t('signIn.demo')}</a>
  </p>
);

const CONSENT_MESSAGES: Record<ConsentResult, { title: PlainKey; text: PlainKey }> = {
  granted: { title: 'consent.granted.title', text: 'consent.granted.text' },
  declined: authMessage('consentDeclined'),
  failed: { title: 'consent.failed.title', text: 'consent.failed.text' },
};

function SignIn({ auth, error: initialError, consent }: { auth: AuthService | null; error: unknown; consent: ConsentResult | null }) {
  const { t } = useI18n();
  const [error, setError] = useState(initialError);
  const [busy, setBusy] = useState(false);
  const kind = error ? classifyAuthError(error) : null;
  const message = kind ? authMessage(kind) : consent ? CONSENT_MESSAGES[consent] : null;
  const reference = error ? errorReference(error) : '';
  const offerConsent = kind === 'consent' || kind === 'consentDeclined' || consent === 'declined' || consent === 'failed';
  return (
    <Page>
      <p>{t('signIn.intro')}</p>
      {message && (
        <div class="problem" role="alert">
          <strong>{t(message.title)}</strong>
          <p>{t(message.text)}</p>
          {reference && <p class="note">{t('problem.reference', { code: reference })}</p>}
        </div>
      )}
      <div class="row">
        <button
          type="button"
          class="btn primary"
          disabled={busy || !auth}
          onClick={() => {
            setBusy(true);
            auth?.signIn().catch((cause: unknown) => {
              setError(cause);
              setBusy(false);
            });
          }}
        >
          {t('signIn.button')}
        </button>
        {offerConsent && auth && (
          <button type="button" class="btn" onClick={() => auth.grantAdminConsent(['core'])}>
            {t('action.consent')}
          </button>
        )}
        {!auth && (
          <button type="button" class="btn" onClick={() => window.location.reload()}>
            {t('signIn.reload')}
          </button>
        )}
      </div>
      <DemoLink />
    </Page>
  );
}

export function App() {
  const { t, rich } = useI18n();
  const [state, setState] = useState<State>({ step: 'loading' });
  useEffect(() => {
    void start().then(setState);
    // A page restored from the back/forward cache still waits for a redirect that never comes.
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener('pageshow', restore);
    return () => window.removeEventListener('pageshow', restore);
  }, []);

  switch (state.step) {
    case 'loading':
      return (
        <p class="empty" role="status">
          {t('app.starting')}
        </p>
      );
    case 'configuration':
      return (
        <Page>
          <div class="problem" role="alert">
            <strong>{t('config.title')}</strong>
            <p>{rich('config.text')}</p>
          </div>
          <DemoLink />
        </Page>
      );
    case 'signedOut':
      return <SignIn auth={state.auth} error={state.error} consent={state.consent} />;
    case 'ready':
      return <Dashboard source={state.source} auth={state.auth} consented={state.consented} />;
  }
}
