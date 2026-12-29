import type { CompanySource } from './types';

export const UNKNOWN_COMPANY = 'Unbekannt';

/** Order: companyName of the primary user, Intune device category, "Unbekannt". */
export function resolveCompany(
  userCompany: string | null | undefined,
  deviceCategory: string | null | undefined,
): { company: string; companySource: CompanySource } {
  const fromUser = userCompany?.trim();
  if (fromUser) return { company: fromUser, companySource: 'user' };
  const category = deviceCategory?.trim();
  // Intune returns "Unknown" for devices without an assigned category.
  if (category && category.toLowerCase() !== 'unknown') return { company: category, companySource: 'category' };
  return { company: UNKNOWN_COMPANY, companySource: 'none' };
}
