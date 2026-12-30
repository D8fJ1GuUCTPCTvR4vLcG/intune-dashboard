// Devices with macOS, iOS/iPadOS and Android. Versions are rated for Apple devices only, see appleRating.ts. The app knows no
// release data for Android, so it never rates its versions.
import type { AppleRating } from './appleRating';
import { compareVersions } from './apps';
import { toBaseDevice, type DeviceContext } from './devices';
import { UNKNOWN, type BaseDevice, type RawDevice } from './types';

export const PLATFORMS = ['macos', 'ios', 'android'] as const;
export type Platform = (typeof PLATFORMS)[number];
export type ApplePlatform = Exclude<Platform, 'android'>;
export const isApple = (platform: Platform | null): platform is ApplePlatform => platform === 'macos' || platform === 'ios';

/**
 * Beginning of the operating system names of each platform. Microsoft documents no complete list, so further names
 * such as "AndroidEnterprise" count as well.
 */
const PREFIXES: [string, Platform][] = [
  ['mac', 'macos'],
  ['ios', 'ios'],
  ['ipados', 'ios'],
  ['iphone', 'ios'],
  ['ipad', 'ios'],
  ['android', 'android'],
];

/** Platform of an operating system. Null if none of the views shows it, for example Linux. */
export function platformOf(operatingSystem: string | null | undefined): Platform | 'windows' | null {
  const name = operatingSystem?.trim().toLowerCase() ?? '';
  // The Windows views only contain this exact name.
  if (name === 'windows') return 'windows';
  return PREFIXES.find(([prefix]) => name.startsWith(prefix))?.[1] ?? null;
}

/** Names that the Intune admin center uses. Every other value stays as Graph sends it. */
export const MANAGED_BY = ['intune', 'comanaged', 'configmgr', 'mde'] as const;
export type ManagedBy = (typeof MANAGED_BY)[number];

/**
 * Microsoft documents the names and the values of managementAgentType, but not which belong together. This follows the
 * descriptions of the values. Those without a documented name are missing here.
 */
const AGENTS = new Map<string, ManagedBy | typeof UNKNOWN>([
  ['mdm', 'intune'],
  ['intuneclient', 'intune'],
  ['configurationmanagerclient', 'configmgr'],
  ['configurationmanagerclientmdm', 'comanaged'],
  ['configurationmanagerclientmdmeas', 'comanaged'],
  ['mssense', 'mde'],
  ['unknown', UNKNOWN],
]);

export function managedByOf(agent: string | null | undefined): string {
  const value = agent?.trim() ?? '';
  return AGENTS.get(value.toLowerCase()) ?? value;
}

/** Compliance states with a text, the most urgent first. */
export const COMPLIANCE_STATES = ['noncompliant', 'error', 'conflict', 'inGracePeriod', 'unknown', 'configManager', 'compliant'] as const;
export const OWNERSHIPS = ['company', 'personal', 'unknown'] as const;

const oneOf = <T extends string>(values: readonly T[], value: string): T | 'unknown' => values.find((item) => item === value) ?? 'unknown';

/** Hardware data of an Apple device, which Intune only returns for one device at a time. */
export interface AppleHardware {
  /** Identifier such as "Mac15,3", or UNKNOWN if Intune reports none. */
  productName: string;
}
/** Undefined as long as the device was not read. */
export type HardwareReading = AppleHardware | 'failed' | undefined;

/** Product name of a device, or UNKNOWN. */
export const productNameOf = ({ hardware }: { hardware?: HardwareReading }): string => (hardware === undefined || hardware === 'failed' ? UNKNOWN : hardware.productName);

/** Device with another operating system than Windows. */
export interface PlatformDevice extends BaseDevice {
  /** Null if no view shows the device. */
  platform: Platform | null;
  compliance: (typeof COMPLIANCE_STATES)[number];
  ownership: (typeof OWNERSHIPS)[number];
  /** As sent by Graph, or UNKNOWN. */
  os: string;
  /** Key of MANAGED_BY, another value of Graph, or UNKNOWN. */
  managedBy: string;
  /** As sent by Graph, or UNKNOWN. */
  osVersion: string;
  /** Only for Apple devices, and only once it was read. */
  hardware?: HardwareReading;
  /** Only for Apple devices, and only once the release data is loaded. */
  rating?: AppleRating;
}

/** Null for Windows devices, which have views of their own. */
export function toPlatformDevice(raw: RawDevice, context: Pick<DeviceContext, 'companies' | 'now'>): PlatformDevice | null {
  const platform = platformOf(raw.operatingSystem);
  if (platform === 'windows') return null;
  const base = toBaseDevice(raw, context);
  return {
    ...base,
    compliance: oneOf(COMPLIANCE_STATES, base.compliance),
    ownership: oneOf(OWNERSHIPS, base.ownership),
    platform,
    os: raw.operatingSystem?.trim() || UNKNOWN,
    managedBy: managedByOf(raw.managementAgent),
    osVersion: raw.osVersion?.trim() || UNKNOWN,
  };
}

/** Devices that no view shows, by operating system, the most frequent first. */
export function unassigned(devices: readonly PlatformDevice[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const { platform, os } of devices) if (platform === null) counts.set(os, (counts.get(os) ?? 0) + 1);
  return [...counts].sort(([a, first], [b, second]) => second - first || (a < b ? -1 : 1));
}

const NUMBER = /^\d+(?:\.\d+)*/;

/** Compares part by part, so that 15.10 is newer than 15.9. Additions such as "(24B91)" only decide between equal numbers. */
export function compareOsVersions(a: string, b: string): number {
  const [left, right] = [NUMBER.exec(a)?.[0], NUMBER.exec(b)?.[0]];
  const text = a === b ? 0 : a < b ? -1 : 1;
  // Text without a number is older than every number, and a missing version is the oldest.
  if (left === undefined || right === undefined) return Number(left !== undefined) - Number(right !== undefined) || text;
  return (compareVersions(left, right) ?? 0) || text;
}
