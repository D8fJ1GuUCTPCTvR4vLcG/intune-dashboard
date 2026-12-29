export type AuthErrorKind =
  | 'cancelled'
  | 'consent'
  | 'consentDeclined'
  | 'conditionalAccess'
  | 'notAssigned'
  | 'configuration'
  | 'interrupted'
  | 'expired'
  | 'network'
  | 'unknown';

const CODES: [AuthErrorKind, RegExp][] = [
  ['consentDeclined', /AADSTS65004/],
  ['consent', /AADSTS(65001|90094|90008|650051|650052)\b|consent_required/],
  ['conditionalAccess', /AADSTS(5300[0-4]|530032|530034|50158|50097|50131)\b/],
  ['notAssigned', /AADSTS(50105|50020|90072|51004)\b/],
  ['configuration', /AADSTS(700016|50011|9002326|7000218|50194|700054)\b/],
  ['expired', /AADSTS(50173|50078|70008|700082|700084|50076|50079|50132|50133|160021)\b|interaction_required|login_required|no_tokens_found|refresh_token_expired|no_account_error/],
  ['cancelled', /access_denied|user_cancell?ed/],
  ['interrupted', /state_not_found|state_mismatch|no_cached_authority_error|no_token_request_cache_error|interaction_in_progress|hash_empty_error|unable_to_parse/],
  ['network', /network_error|no_network_connectivity|post_request_failed|get_request_failed|endpoints_resolution_error|failed_to_fetch|Failed to fetch/i],
];

/** Classifies MSAL and Entra errors by their documented codes. */
export function classifyAuthError(error: unknown): AuthErrorKind {
  const { errorCode = '', subError = '', message = '' } = (error ?? {}) as Record<string, string | undefined>;
  const text = `${errorCode} ${subError} ${message}`;
  return CODES.find(([, pattern]) => pattern.test(text))?.[0] ?? 'unknown';
}

/** The AADSTS code helps support and contains no personal data. */
export const errorReference = (error: unknown): string =>
  /AADSTS\d+/.exec((error as Error | undefined)?.message ?? '')?.[0] ??
  (error as { errorCode?: string } | undefined)?.errorCode ??
  '';

/** Keys of the texts that explain an error. */
export const authMessage = <K extends AuthErrorKind>(kind: K) => ({ title: `auth.${kind}.title`, text: `auth.${kind}.text` }) as const;
