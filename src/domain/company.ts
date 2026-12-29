import { UNKNOWN, type CompanySource } from './types';

/** Order: companyName of the primary user, Intune device category, unknown. */
export function resolveCompany(
  userCompany: string | null | undefined,
  deviceCategory: string | null | undefined,
): { company: string; companySource: CompanySource } {
  const fromUser = userCompany?.trim();
  if (fromUser) return { company: fromUser, companySource: 'user' };
  const category = deviceCategory?.trim();
  // Intune returns "Unknown" for devices without an assigned category.
  if (category && category.toLowerCase() !== 'unknown') return { company: category, companySource: 'category' };
  return { company: UNKNOWN, companySource: 'none' };
}
