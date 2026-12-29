export interface BiosId {
  id: string;
  family: string;
  code: string;
}
export interface BiosOrder {
  code: string | null;
  number: string | null;
}
export function parseBiosId(text: string): BiosId | null;
export function parseBiosLevel(text: string): BiosId | null;
export function compareNumbers(a: string, b: string): number | null;
export function compareBios(a: BiosOrder, b: BiosOrder): number | null;
