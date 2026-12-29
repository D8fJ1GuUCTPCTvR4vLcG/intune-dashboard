// Rule-based update alerts. Calculated by this app and unrelated to Microsoft security alerts.
import type { Device } from './types';
import type { ViewState } from './view';

export interface UpdateAlert {
  /** Also names the texts of the alert. */
  id: 'stuck' | 'unsupported-windows-11' | 'unsupported-windows-10' | 'stale' | 'unknown-build';
  severity: 'warning' | 'serious' | 'critical';
  count: number;
  /** Filter that selects exactly the affected devices. */
  filter: Partial<ViewState>;
}

interface Rule extends Omit<UpdateAlert, 'count'> {
  applies: (device: Device) => boolean;
}

const RULES: Rule[] = [
  {
    id: 'stuck',
    severity: 'critical',
    applies: (device) => device.patchLevel === 'behind3plus' && !device.stale,
    filter: { status: ['behind3plus'], sync: 'active' },
  },
  {
    id: 'unsupported-windows-11',
    severity: 'serious',
    applies: (device) => device.supported === false && device.osFamily === 'Windows 11',
    filter: { os: ['Windows 11'], unsupported: true },
  },
  {
    id: 'unsupported-windows-10',
    severity: 'serious',
    applies: (device) => device.supported === false && device.osFamily === 'Windows 10',
    filter: { os: ['Windows 10'], unsupported: true },
  },
  { id: 'stale', severity: 'warning', applies: (device) => device.stale, filter: { sync: 'stale' } },
  { id: 'unknown-build', severity: 'warning', applies: (device) => device.patchLevel === 'unknown', filter: { status: ['unknown'] } },
];

export function computeUpdateAlerts(devices: readonly Device[]): UpdateAlert[] {
  return RULES.flatMap(({ applies, ...rule }) => {
    const count = devices.filter(applies).length;
    return count > 0 ? [{ ...rule, count }] : [];
  });
}
