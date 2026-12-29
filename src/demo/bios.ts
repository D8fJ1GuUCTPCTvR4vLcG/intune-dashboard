// Synthetic BIOS data for the demo mode. Machine types, models and versions are invented.
import type { BiosCatalog, BiosRelease, BiosSeverity } from '../domain/bios';
import { localDay } from '../domain/snapshots';
import { GraphError, sleep } from '../graph/client';

const DAY = 86_400_000;
/** Two of five demo devices are Lenovo devices. */
export const isDemoLenovo = (index: number): boolean => index % 5 < 2;

interface DemoModel {
  machineType: string;
  name: string;
  family: string;
  code: number;
  /** ThinkPads report a number as well, desktops only the ID. */
  number: boolean;
  releasedDaysAgo: number;
  severity: BiosSeverity | null;
}

const MODELS: DemoModel[] = [
  { machineType: '21ZA', name: 'ThinkPad Demo 14', family: 'N9AE', code: 58, number: true, releasedDaysAgo: 5, severity: 1 },
  { machineType: '21ZB', name: 'ThinkPad Demo 16', family: 'N9BE', code: 42, number: true, releasedDaysAgo: 24, severity: 2 },
  { machineType: '20ZC', name: 'ThinkPad Demo X', family: 'R9CE', code: 77, number: true, releasedDaysAgo: 160, severity: 1 },
  { machineType: '11ZD', name: 'ThinkCentre Demo Tiny', family: 'M9DK', code: 38, number: false, releasedDaysAgo: 61, severity: 2 },
  { machineType: '11ZE', name: 'ThinkCentre Demo Tower', family: 'M9EK', code: 45, number: false, releasedDaysAgo: 410, severity: 3 },
  { machineType: '30ZF', name: 'ThinkStation Demo', family: 'S9FK', code: 29, number: false, releasedDaysAgo: 12, severity: null },
];

const biosId = ({ family }: DemoModel, code: number) => `${family}T${String(code).padStart(2, '0')}`;
const modelOf = (index: number) => MODELS[Math.floor(index / 5) % MODELS.length] as DemoModel;
/** Repeats every 25 Lenovo devices and covers every status. */
const caseOf = (index: number) => (Math.floor(index / 5) * 2 + (index % 5)) % 25;

export function demoLenovo(index: number): { manufacturer: string; model: string } {
  // One machine type is not part of the demo catalog, and one model names no machine type.
  const machineType = caseOf(index) === 7 ? '20ZX' : modelOf(index).machineType;
  return { manufacturer: 'LENOVO', model: caseOf(index) === 16 ? 'Demo-Modell ohne Maschinentyp' : `${machineType}000DEM` };
}

export function demoBiosCatalog(now: number): BiosCatalog {
  const releases = MODELS.map(
    (model): BiosRelease => ({
      id: biosId(model, model.code) + (model.number ? '' : 'A'),
      family: model.family,
      code: String(model.code),
      number: model.number ? `1.${model.code}` : null,
      date: localDay(new Date(now - model.releasedDaysAgo * DAY)),
      severity: model.severity,
    }),
  );
  return {
    generatedAt: new Date(now).toISOString(),
    sources: [],
    releases,
    types: Object.fromEntries(MODELS.map(({ machineType, name }, index) => [machineType, { model: name, bios: [index] }])),
  };
}

const RESPONSE_MS = 30;

export function createDemoBiosReader() {
  const calls = new Map<string, number>();
  return async (deviceId: string, signal: AbortSignal): Promise<string | null> => {
    await sleep(RESPONSE_MS, signal);
    const index = Number(deviceId.replace(/\D/g, ''));
    const kind = caseOf(index);
    const model = modelOf(index);
    if (kind === 11) {
      // Every second attempt succeeds, so that a retry can be tried out.
      const call = (calls.get(deviceId) ?? 0) + 1;
      calls.set(deviceId, call);
      if (call % 2 === 1) throw new GraphError('server', 503, 'demo');
    }
    if (kind === 3 || kind === 20) return null;
    if (kind === 14) return 'Demo-BIOS';
    const older = [1, 5, 9, 12, 18, 22, 24].includes(kind) ? 1 + (index % 9) : 0;
    const code = model.code - older + (kind === 23 ? 1 : 0);
    return model.number ? `${biosId(model, code)}W (1.${code} )` : `${biosId(model, code)}A`;
  };
}
