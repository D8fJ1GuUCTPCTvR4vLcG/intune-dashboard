import { beforeEach, describe, expect, it } from 'vitest';
import { adminConsentUrl, createConsentState, readConsentResponse } from '../../src/auth/consent';
import { classifyAuthError, errorReference } from '../../src/auth/errors';
import { hasScopes } from '../../src/auth/scopes';

class MemoryStorage implements Storage {
  private data = new Map<string, string>();
  get length() { return this.data.size; }
  clear = () => this.data.clear();
  key = (index: number) => [...this.data.keys()][index] ?? null;
  getItem = (key: string) => this.data.get(key) ?? null;
  setItem = (key: string, value: string) => void this.data.set(key, value);
  removeItem = (key: string) => void this.data.delete(key);
}

describe('error classification', () => {
  it.each([
    ['access_denied', 'AADSTS65004: declined', 'consentDeclined'],
    ['invalid_grant', 'AADSTS65001: no consent', 'consent'],
    ['access_denied', 'AADSTS90094: admin consent', 'consent'],
    ['access_denied', 'AADSTS53003: blocked', 'conditionalAccess'],
    ['access_denied', 'AADSTS50105: not assigned', 'notAssigned'],
    ['unauthorized_client', 'AADSTS700016: app missing', 'configuration'],
    ['invalid_grant', 'AADSTS700082: expired', 'expired'],
    ['access_denied', 'The user cancelled', 'cancelled'],
    ['no_token_request_cache_error', '', 'interrupted'],
    ['post_request_failed', '', 'network'],
    ['something', 'else', 'unknown'],
  ])('%s / %s is %s', (errorCode, message, kind) => expect(classifyAuthError({ errorCode, message })).toBe(kind));

  it('exposes only the error code', () => {
    expect(errorReference(new Error('AADSTS65001: user someone@example.test'))).toBe('AADSTS65001');
    expect(errorReference({ errorCode: 'x' })).toBe('x');
    expect(errorReference(undefined)).toBe('');
  });
});

describe('scopes', () => {
  it('accepts prefixed scopes and ignores case', () => {
    expect(hasScopes(['https://graph.microsoft.com/user.read.all'], 'company')).toBe(true);
    expect(hasScopes(['User.Read'], 'core')).toBe(false);
  });
});

describe('admin consent', () => {
  let storage: Storage;
  beforeEach(() => (storage = new MemoryStorage()));

  it('targets the signed-in tenant and requests read scopes only', () => {
    const options = { clientId: 'client', redirectUri: 'https://x.test/windows-dashboard/', state: 's' };
    const url = new URL(adminConsentUrl({ ...options, tenantId: 'tenant', features: ['core', 'alerts'] }));
    expect(url.pathname).toBe('/tenant/v2.0/adminconsent');
    expect(url.searchParams.get('scope')).toBe(
      'https://graph.microsoft.com/User.Read https://graph.microsoft.com/DeviceManagementManagedDevices.Read.All https://graph.microsoft.com/SecurityAlert.Read.All',
    );
    expect(adminConsentUrl({ ...options, tenantId: null, features: ['core'] })).toContain('/organizations/v2.0/');
  });

  it('distinguishes success, decline and forged answers', () => {
    const answer = (query: string, state = createConsentState(storage)) =>
      readConsentResponse(`?admin_consent=True&state=${state}${query}`, storage);
    expect(answer('')).toBe('granted');
    expect(answer('&error=consent_required&error_description=AADSTS65004')).toBe('declined');
    expect(answer('&error=server_error')).toBe('failed');
    expect(answer('', 'forged')).toBe('failed');
    expect(readConsentResponse('?other=1', storage)).toBeNull();
  });
});
