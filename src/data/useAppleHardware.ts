import { useCallback, useMemo, useState } from 'preact/hooks';
import { createAppleRater } from '../domain/appleRating';
import type { AppleCatalog } from '../domain/appleVersions';
import { isApple, type ApplePlatform, type HardwareReading, type PlatformDevice } from '../domain/platforms';
import { localDay } from '../domain/snapshots';
import type { DataSource } from './source';
import { useDeviceQueue, type DeviceQueue } from './useDeviceQueue';

export interface AppleHardwareData extends Pick<DeviceQueue<unknown>, 'problem' | 'throttledUntil' | 'retry' | 'reset'> {
  /** The devices with their ratings. Those that did not change stay the same objects. */
  devices: PlatformDevice[] | null;
  loading: boolean;
  cancelled: boolean;
  cancel: () => void;
  resume: () => void;
}

const NO_IDS: string[] = [];

/**
 * Rates the Apple devices, at first by their model. The product names follow one device at a time while a view for macOS or
 * iOS/iPadOS is open, starting with the devices whose model is unknown. Everything stays in memory only.
 */
export function useAppleHardware(source: DataSource, listed: PlatformDevice[] | null, catalog: AppleCatalog | null, platform: ApplePlatform | null, ready: boolean, selectedId: string | null): AppleHardwareData {
  const [cancelled, setCancelled] = useState(false);
  const rate = useMemo(() => catalog && createAppleRater(catalog, localDay(new Date())), [catalog]);
  const byModel = useMemo(() => (rate && listed ? listed.map((device) => (isApple(device.platform) ? { ...device, rating: rate(device) } : device)) : listed), [listed, rate]);
  // The order only depends on the models, so that an answer does not restart the queue.
  const ids = useMemo(() => {
    if (!platform || !byModel) return NO_IDS;
    const devices = byModel.filter((device) => device.platform === platform);
    const isKnown = ({ rating }: PlatformDevice) => rating?.modelKnown === true;
    return [...devices.filter((device) => !isKnown(device)), ...devices.filter(isKnown)].map(({ id }) => id);
  }, [byModel, platform]);
  const active = platform !== null && ready && !cancelled;
  // The running queue reads a selected device next. Only without it, the device needs a request of its own.
  const queued = useMemo(() => active && selectedId !== null && ids.includes(selectedId), [active, ids, selectedId]);
  const read = source.appleHardware;
  const { results, problem, throttledUntil, retry, reset: resetReadings } = useDeviceQueue(read, ids, active, platform && !queued ? selectedId : null, queued ? selectedId : null);

  const withHardware = useMemo(() => {
    const cache = new WeakMap<PlatformDevice, { hardware: HardwareReading; device: PlatformDevice }>();
    return (device: PlatformDevice, hardware: NonNullable<HardwareReading>): PlatformDevice => {
      const cached = cache.get(device);
      if (cached?.hardware === hardware) return cached.device;
      const changed = { ...device, hardware };
      if (rate) changed.rating = rate(changed);
      cache.set(device, { hardware, device: changed });
      return changed;
    };
  }, [rate]);
  const devices = useMemo(
    () =>
      byModel?.map((device) => {
        const hardware = results.get(device.id);
        return hardware === undefined ? device : withHardware(device, hardware);
      }) ?? null,
    [byModel, results, withHardware],
  );

  const reset = useCallback(() => {
    setCancelled(false);
    resetReadings();
  }, [resetReadings]);
  const cancel = useCallback(() => setCancelled(true), []);
  const resume = useCallback(() => setCancelled(false), []);
  const loading = active && !problem && ids.some((id) => !results.has(id));
  return { devices, loading, cancelled, problem, throttledUntil, cancel, resume, retry, reset };
}
