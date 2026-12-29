import { LOGIN_HOST } from '../config';
import { FEATURE_SCOPES, type Feature } from './scopes';

const STATE_KEY = 'wd.consent.state';
const FEATURES_KEY = 'wd.consent.features';
const GRAPH = 'https://graph.microsoft.com/';

export type ConsentResult = 'granted' | 'declined' | 'failed';

export function adminConsentUrl(options: {
  tenantId: string | null;
  clientId: string;
  redirectUri: string;
  features: Feature[];
  state: string;
}): string {
  const url = new URL(`${LOGIN_HOST}/${encodeURIComponent(options.tenantId ?? 'organizations')}/v2.0/adminconsent`);
  url.search = new URLSearchParams({
    client_id: options.clientId,
    scope: options.features.flatMap((feature) => FEATURE_SCOPES[feature]).map((scope) => GRAPH + scope).join(' '),
    redirect_uri: options.redirectUri,
    state: options.state,
  }).toString();
  return url.href;
}

export function createConsentState(storage: Storage): string {
  const state = crypto.randomUUID();
  storage.setItem(STATE_KEY, state);
  return state;
}

export const rememberFeatures = (storage: Storage, features: Feature[]) => storage.setItem(FEATURES_KEY, features.join(' '));

/** The features of the last consent request, returned once. */
export function takeFeatures(storage: Storage): Feature[] {
  const names = (storage.getItem(FEATURES_KEY) ?? '').split(' ');
  storage.removeItem(FEATURES_KEY);
  return (Object.keys(FEATURE_SCOPES) as Feature[]).filter((feature) => names.includes(feature));
}

/**
 * Reads the answer of the admin consent page. Microsoft also sends admin_consent=True with errors.
 * The returned tenant is ignored because anyone can forge it.
 */
export function readConsentResponse(search: string, storage: Storage): ConsentResult | null {
  const params = new URLSearchParams(search);
  if (!params.has('admin_consent')) return null;
  const expected = storage.getItem(STATE_KEY);
  storage.removeItem(STATE_KEY);
  if (!expected || params.get('state') !== expected) return 'failed';
  const error = params.get('error');
  if (!error) return params.get('admin_consent')?.toLowerCase() === 'true' ? 'granted' : 'failed';
  return /access_denied|consent_required/.test(error) || params.get('error_description')?.includes('AADSTS65004')
    ? 'declined'
    : 'failed';
}
