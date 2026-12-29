import type { Edition } from './types';

// Product types of the Windows API GetProductInfo, which Intune reports as skuNumber.
const SKUS: [Edition, number[]][] = [
  ['consumer', [48, 49, 98, 99, 100, 101, 161, 162, 164, 165]],
  ['enterprise', [4, 27, 70, 72, 84, 121, 122, 175, 188]],
  ['ltsc', [125, 126, 129, 130]],
  ['iotLtsc', [191]],
];

export function resolveEdition(skuNumber: number | null | undefined): Edition {
  if (!skuNumber) return 'unknown';
  return SKUS.find(([, numbers]) => numbers.includes(skuNumber))?.[0] ?? 'unknown';
}
