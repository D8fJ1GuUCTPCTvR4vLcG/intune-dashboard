import type { BiosCatalog, BiosRelease } from '../../src/domain/bios';

export interface MainBios {
  version: string;
  family: string;
  date: string | null;
}
export interface MainModel {
  name: string;
  types: string[];
  bios: MainBios[];
}
export function parseMainCatalog(xml: string): MainModel[];
export function parseOldCatalog(xml: string): [string, string][];
export function parseModelList(json: string): [string, string][];
export function parseModelCatalog(xml: string): { url: string; checksum: string }[];
export function parsePackage(xml: string): BiosRelease[];
export function parseMainVersion(bios: MainBios, packages: BiosRelease[]): BiosRelease[];
export function newestReleases(main: BiosRelease[], packages: BiosRelease[]): BiosRelease[];
export function buildCatalog(input: {
  models: MainModel[];
  further: [string, string][];
  packagesOf: (type: string) => BiosRelease[];
  generatedAt: string;
  sources: string[];
}): BiosCatalog;
export function validateCatalog(catalog: BiosCatalog, previous: BiosCatalog | null, minimum?: { types: number; releases: number; severity: number }): void;
export function severityShare(catalog: BiosCatalog): number;
