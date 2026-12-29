export type Feature = 'core' | 'company' | 'alerts';

export const FEATURE_SCOPES: Record<Feature, string[]> = {
  core: ['User.Read', 'DeviceManagementManagedDevices.Read.All'],
  company: ['User.Read.All'],
  alerts: ['SecurityAlert.Read.All'],
};

/** Microsoft Entra omits the resource prefix for Graph scopes in some responses. */
export function hasScopes(granted: Iterable<string>, feature: Feature): boolean {
  const names = new Set([...granted].map((scope) => scope.replace(/^https:\/\/graph\.microsoft\.com\//i, '').toLowerCase()));
  return FEATURE_SCOPES[feature].every((scope) => names.has(scope.toLowerCase()));
}
