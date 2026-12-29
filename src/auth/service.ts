import type { AccountInfo, AuthenticationResult } from '@azure/msal-browser';
import { appUrl, LOGIN_HOST } from '../config';
import { adminConsentUrl, createConsentState, rememberFeatures } from './consent';
import { classifyAuthError } from './errors';
import { FEATURE_SCOPES, hasScopes, type Feature } from './scopes';

const RETURN_KEY = 'wd.return';
const INTERACTION_KEY = 'msal.interaction.status';
const GRANTED_KEY = 'wd.granted';

export interface Account {
  name: string;
  username: string;
  tenantId: string;
}

export interface AuthService {
  account: Account | null;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  /** Starts an interactive request for one feature. */
  requestAccess: (feature: Feature) => Promise<void>;
  grantAdminConsent: (features: Feature[]) => void;
  getToken: (feature: Feature, forceRefresh?: boolean) => Promise<string>;
  /** Whether the current token already contains the scopes, checked without an extra request. */
  isGranted: (feature: Feature) => boolean;
}

/**
 * Creates the MSAL client and completes a pending redirect. Redirects only ever start from a click,
 * so a failing sign-in cannot loop.
 */
export async function createAuthService(clientId: string): Promise<{ service: AuthService; error: unknown }> {
  const { PublicClientApplication: Client, CacheLookupPolicy } = await import('@azure/msal-browser');
  const client = new Client({
    auth: { clientId, authority: `${LOGIN_HOST}/organizations`, redirectUri: appUrl(), postLogoutRedirectUri: appUrl() },
    cache: { cacheLocation: 'sessionStorage' },
    system: { allowPlatformBroker: false, loggerOptions: { piiLoggingEnabled: false, loggerCallback: () => undefined } },
  });
  await client.initialize();

  let active: AccountInfo | null = null;
  let error: unknown = null;
  // Entra usually returns every consented scope. The union covers responses that only name the requested ones.
  const granted = new Set((sessionStorage.getItem(GRANTED_KEY) ?? '').split(' ').filter(Boolean));
  const store = () => sessionStorage.setItem(GRANTED_KEY, [...granted].join(' '));
  const remember = (result: AuthenticationResult) => {
    for (const scope of result.scopes) granted.add(scope);
    store();
    return result;
  };
  const forget = (scopes: Iterable<string>) => {
    for (const scope of scopes) granted.delete(scope);
    store();
  };

  try {
    const result = await client.handleRedirectPromise({ navigateToLoginRequestUrl: false });
    if (result) active = remember(result).account;
  } catch (cause) {
    error = cause;
  }
  active ??= client.getActiveAccount() ?? client.getAllAccounts()[0] ?? null;
  if (active) client.setActiveAccount(active);
  restoreLocation();

  const leave = async (start: () => Promise<void>) => {
    // A redirect that was interrupted, for example with the back button, leaves this marker behind.
    sessionStorage.removeItem(INTERACTION_KEY);
    sessionStorage.setItem(RETURN_KEY, window.location.hash);
    await start();
  };

  const service: AuthService = {
    account: active && { name: active.name ?? active.username, username: active.username, tenantId: active.tenantId },
    signIn: () => {
      forget([...granted]);
      return leave(() => client.loginRedirect({ scopes: FEATURE_SCOPES.core, prompt: 'select_account' }));
    },
    signOut: () => {
      forget([...granted]);
      return client.logoutRedirect({ account: active });
    },
    requestAccess: (feature) =>
      leave(() => client.acquireTokenRedirect({ scopes: FEATURE_SCOPES[feature], ...(active ? { account: active } : {}) })),
    grantAdminConsent: (features) => {
      sessionStorage.setItem(RETURN_KEY, window.location.hash);
      rememberFeatures(sessionStorage, features);
      const state = createConsentState(sessionStorage);
      window.location.assign(
        adminConsentUrl({ tenantId: active?.tenantId ?? null, clientId, redirectUri: appUrl(), features, state }),
      );
    },
    getToken: async (feature, forceRefresh = false) => {
      try {
        const result = await client.acquireTokenSilent({
          scopes: FEATURE_SCOPES[feature],
          forceRefresh,
          // The hidden iframe fallback fails where third-party cookies are blocked.
          cacheLookupPolicy: forceRefresh ? CacheLookupPolicy.RefreshToken : CacheLookupPolicy.AccessTokenAndRefreshToken,
          ...(active ? { account: active } : {}),
        });
        return remember(result).accessToken;
      } catch (cause) {
        if (classifyAuthError(cause) === 'consent') forget(FEATURE_SCOPES[feature]);
        throw cause;
      }
    },
    isGranted: (feature) => hasScopes(granted, feature),
  };
  return { service, error };
}

/** Removes the authentication response from the address bar and restores view and filters. */
export function restoreLocation(): void {
  const saved = sessionStorage.getItem(RETURN_KEY);
  const isResponse = /[?&#](code|error|state|admin_consent)=/.test(window.location.search + window.location.hash);
  if (saved === null && !isResponse) return;
  sessionStorage.removeItem(RETURN_KEY);
  window.history.replaceState(null, '', appUrl() + (saved ?? ''));
}
