// Rule-based update alerts. Calculated by this app and unrelated to Microsoft security alerts.
import { STALE_DAYS } from './risk';
import type { Device } from './types';
import type { ViewState } from './view';

export interface UpdateAlert {
  id: string;
  severity: 'warning' | 'serious' | 'critical';
  title: string;
  detail: string;
  count: number;
  /** Filter that selects exactly the affected devices. */
  filter: Partial<ViewState>;
}

interface Rule extends Omit<UpdateAlert, 'title' | 'count'> {
  title: (count: string, one: boolean) => string;
  applies: (device: Device) => boolean;
}

const RULES: Rule[] = [
  {
    id: 'stuck',
    severity: 'critical',
    title: (count, one) => `${count} ${one ? 'aktives Gerät liegt' : 'aktive Geräte liegen'} 3 oder mehr Monate zurück`,
    detail: 'Diese Geräte synchronisieren mit Intune, installieren aber keine monatlichen Sicherheitsupdates. Prüfen Sie Updateringe, Pausen, Speicherplatz und Windows-Update-Fehler.',
    applies: (device) => device.patchLevel === 'behind3plus' && !device.stale,
    filter: { status: ['behind3plus'], sync: 'active' },
  },
  {
    id: 'unsupported-windows-11',
    severity: 'serious',
    title: (count, one) => `${count} Windows-11-${one ? 'Gerät hat' : 'Geräte haben'} eine nicht mehr unterstützte Version`,
    detail: 'Bringen Sie diese Geräte mit einer Richtlinie für Featureupdates auf eine unterstützte Version.',
    applies: (device) => device.supported === false && device.osFamily === 'Windows 11',
    filter: { os: ['Windows 11'], unsupported: true },
  },
  {
    id: 'unsupported-windows-10',
    severity: 'serious',
    title: (count, one) => `${count} Windows-10-${one ? 'Gerät' : 'Geräte'} ohne regulären Support`,
    detail: 'Der reguläre Support für Windows 10 22H2 endete am 14.10.2025. Stellen Sie sicher, dass diese Geräte Extended Security Updates (ESU) erhalten, oder wechseln Sie zu Windows 11.',
    applies: (device) => device.supported === false && device.osFamily === 'Windows 10',
    filter: { os: ['Windows 10'], unsupported: true },
  },
  {
    id: 'stale',
    severity: 'warning',
    title: (count, one) => `${count} ${one ? 'Gerät hat' : 'Geräte haben'} seit mehr als ${STALE_DAYS} Tagen nicht synchronisiert`,
    detail: 'Ihr angezeigter Patchstand kann veraltet sein. Entfernen Sie nicht mehr vorhandene Geräte und prüfen Sie die übrigen.',
    applies: (device) => device.stale,
    filter: { sync: 'stale' },
  },
  {
    id: 'unknown-build',
    severity: 'warning',
    title: (count, one) => `Bei ${count} ${one ? 'Gerät' : 'Geräten'} ist der Patchstand unbekannt`,
    detail: 'Der Build oder die Revision fehlt in den Releasedaten, zum Beispiel bei Insider-Versionen oder wenn die Releasedaten veraltet sind.',
    applies: (device) => device.patchLevel === 'unknown',
    filter: { status: ['unknown'] },
  },
];

const format = new Intl.NumberFormat('de-DE');

export function computeUpdateAlerts(devices: readonly Device[]): UpdateAlert[] {
  return RULES.flatMap(({ applies, title, ...rule }) => {
    const count = devices.filter(applies).length;
    return count > 0 ? [{ ...rule, count, title: title(format.format(count), count === 1) }] : [];
  });
}
