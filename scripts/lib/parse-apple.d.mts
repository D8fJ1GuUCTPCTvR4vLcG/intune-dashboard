import type { AppleCatalog, AppleClass } from '../../src/domain/appleVersions';
import type { Minimum } from './update-apple.mjs';
export interface SecurityRelease {
  name: string;
  availableFor: string;
  date: string;
  /** Whether Apple published CVE entries. */
  cve: boolean;
}
export interface OfferedVersion {
  item: AppleClass;
  version: string;
  date: string;
  devices: Set<string>;
}
export function parseSecurityPage(html: string, minimum?: number): SecurityRelease[];
export function parseVersionService(json: unknown): OfferedVersion[];
export function parseMacModels(html: string, named: Record<string, number>): { name: string; identifiers: string[]; max: number }[];
export function devicesOf(availableFor: string, models: AppleCatalog['models']): { devices: string[]; unknown: string[] };
export function versionsOf(release: Pick<SecurityRelease, 'name' | 'availableFor'>): { item: AppleClass; version: string }[];
export function majorOf(version: string): number;
export function compareVersions(a: string, b: string): number;
export function validateCatalog(catalog: AppleCatalog, previous: AppleCatalog | null, service?: OfferedVersion[] | null, minimum?: Pick<Minimum, 'models' | 'releases'>): void;
