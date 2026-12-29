import { UNKNOWN_MONTH } from './view';
import { UNKNOWN_VERSION, versionName } from './patch';
import type { Device, PatchLevel, UpdateRiskLevel } from './types';

export interface VersionCount {
  /** Filter value. */
  key: string;
  name: string;
  count: number;
}

export interface CompanyFigures {
  company: string;
  total: number;
  current: number;
  behind3plus: number;
  /** Null without release data. */
  averageRisk: number | null;
}

export interface Kpis {
  total: number;
  level: Record<PatchLevel, number>;
  risk: Record<UpdateRiskLevel, number>;
  averageRisk: number | null;
  stale: number;
  windows10: number;
  windows11: number;
  unsupported: number;
  /** Newest version first, unknown versions last. */
  versions: VersionCount[];
  /** Oldest month first, unknown months last. */
  months: { month: string; count: number }[];
  /** Lowest share of up-to-date devices first. */
  companies: CompanyFigures[];
}

/** "24H2" becomes 2402, so that it sorts after "1809" and "22H2". */
function versionRank(key: string): number {
  if (key === UNKNOWN_VERSION) return -1;
  const half = /^(\d{2})H(\d)/.exec(key);
  const family = key.includes('Windows 11') ? 10_000 : 0;
  return family + (half ? Number(half[1]) * 100 + Number(half[2]) : Number.parseInt(key, 10));
}

const average = (sum: number, count: number, known: boolean) => (known && count > 0 ? Math.round(sum / count) : null);

export function computeKpis(devices: readonly Device[]): Kpis {
  const level: Kpis['level'] = { current: 0, behind1: 0, behind2: 0, behind3plus: 0, unknown: 0 };
  const risk: Kpis['risk'] = { low: 0, medium: 0, high: 0, critical: 0 };
  const versions = new Map<string, VersionCount>();
  const months = new Map<string, number>();
  const companies = new Map<string, { total: number; current: number; behind3plus: number; risk: number }>();
  let stale = 0;
  let windows10 = 0;
  let windows11 = 0;
  let unsupported = 0;
  let riskSum = 0;
  let riskKnown = true;

  for (const device of devices) {
    level[device.patchLevel] += 1;
    if (device.updateRisk) {
      risk[device.updateRisk.level] += 1;
      riskSum += device.updateRisk.score;
    } else riskKnown = false;
    if (device.stale) stale += 1;
    if (device.osFamily === 'Windows 10') windows10 += 1;
    if (device.osFamily === 'Windows 11') windows11 += 1;
    if (device.supported === false) unsupported += 1;

    const key = device.featureVersion;
    const version = versions.get(key);
    if (version) version.count += 1;
    else versions.set(key, { key, name: key === UNKNOWN_VERSION ? 'Unbekannt' : versionName(device), count: 1 });

    const month = device.patchMonth ?? UNKNOWN_MONTH;
    months.set(month, (months.get(month) ?? 0) + 1);

    let company = companies.get(device.company);
    if (!company) companies.set(device.company, (company = { total: 0, current: 0, behind3plus: 0, risk: 0 }));
    company.total += 1;
    if (device.patchLevel === 'current') company.current += 1;
    if (device.patchLevel === 'behind3plus') company.behind3plus += 1;
    company.risk += device.updateRisk?.score ?? 0;
  }

  return {
    total: devices.length,
    level,
    risk,
    averageRisk: average(riskSum, devices.length, riskKnown),
    stale,
    windows10,
    windows11,
    unsupported,
    versions: [...versions.values()].sort((a, b) => versionRank(b.key) - versionRank(a.key)),
    // "unknown" sorts after every number.
    months: [...months].map(([month, count]) => ({ month, count })).sort((a, b) => a.month.localeCompare(b.month)),
    companies: [...companies]
      .map(([company, { risk: sum, ...figures }]) => ({ company, ...figures, averageRisk: average(sum, figures.total, riskKnown) }))
      .sort((a, b) => a.current / a.total - b.current / b.total || b.total - a.total),
  };
}
