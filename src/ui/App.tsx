import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { readConsentResponse, takeFeatures, type ConsentResult } from '../auth/consent';
import { AUTH_MESSAGES, classifyAuthError, errorReference } from '../auth/errors';
import type { Feature } from '../auth/scopes';
import { createAuthService, type AuthService } from '../auth/service';
import { CLIENT_ID } from '../config';
import { createGraphSource, type DataSource } from '../data/source';
import { Dashboard } from './Dashboard';
import { Footer, Logo, ThemeButton } from './Shell';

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
    <a href="?demo=1">Demo mit synthetischen Daten öffnen</a>
  </p>
);

const CONSENT_MESSAGES: Record<ConsentResult, { title: string; text: string }> = {
  granted: { title: 'Zustimmung erteilt', text: 'Bitte melden Sie sich jetzt an. Es kann einige Minuten dauern, bis die Zustimmung wirksam ist.' },
  declined: AUTH_MESSAGES.consentDeclined,
  failed: { title: 'Zustimmung nicht abgeschlossen', text: 'Die Antwort der Zustimmungsseite war ungültig oder fehlerhaft. Bitte versuchen Sie es erneut.' },
};

function SignIn({ auth, error: initialError, consent }: { auth: AuthService | null; error: unknown; consent: ConsentResult | null }) {
  const [error, setError] = useState(initialError);
  const [busy, setBusy] = useState(false);
  const kind = error ? classifyAuthError(error) : null;
  const message = kind ? AUTH_MESSAGES[kind] : consent ? CONSENT_MESSAGES[consent] : null;
  const reference = error ? errorReference(error) : '';
  const offerConsent = kind === 'consent' || kind === 'consentDeclined' || consent === 'declined' || consent === 'failed';
  return (
    <Page>
      <p>Windows-Geräte Ihres Mandanten auf einen Blick: Patchstand, Risiko und Sicherheitsalarme. Die Anwendung liest nur und speichert keine Daten auf einem Server.</p>
      {message && (
        <div class="problem" role="alert">
          <strong>{message.title}</strong>
          <p>{message.text}</p>
          {reference && <p class="note">Fehlercode: {reference}</p>}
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
          Mit Microsoft anmelden
        </button>
        {offerConsent && auth && (
          <button type="button" class="btn" onClick={() => auth.grantAdminConsent(['core'])}>
            Administratorzustimmung erteilen
          </button>
        )}
        {!auth && (
          <button type="button" class="btn" onClick={() => window.location.reload()}>
            Seite neu laden
          </button>
        )}
      </div>
      <DemoLink />
    </Page>
  );
}

export function App() {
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
          Anwendung wird gestartet …
        </p>
      );
    case 'configuration':
      return (
        <Page>
          <div class="problem" role="alert">
            <strong>Konfigurationsfehler</strong>
            <p>
              Es ist keine gültige Client-ID hinterlegt. Setzen Sie die GitHub-Actions-Variable <code>ENTRA_CLIENT_ID</code> und starten Sie die
              Bereitstellung neu. Lokal gehört der Wert in <code>.env.local</code>.
            </p>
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
