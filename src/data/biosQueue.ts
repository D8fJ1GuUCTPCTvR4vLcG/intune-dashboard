// Reads the BIOS version of many devices, one request each, because Intune offers no list for it.
import type { BiosReading } from '../domain/bios';
import { GraphError, sleep } from '../graph/client';
import type { LoadContext } from './source';

/** Stays below the documented Intune limit of 2,000 requests in 20 seconds per app and tenant. */
const CONCURRENCY = 10;
/** So many failures in a row mean that the service is not available. */
const MAX_FAILURES_IN_A_ROW = 10;

export interface QueueOptions extends LoadContext {
  read: (deviceId: string, context: LoadContext) => Promise<string | null>;
  onReading: (deviceId: string, reading: BiosReading) => void;
  sleep?: typeof sleep;
}

/** A single failed device does not stop the others. A cause that affects all of them does. */
const affectsAll = (error: unknown) => !(error instanceof GraphError) || error.kind === 'forbidden' || error.kind === 'unauthorized';

/** Resolves when every device has a reading. Rejects on cancellation or if the source is not available. */
export async function readBiosVersions(deviceIds: readonly string[], { read, onReading, signal, onThrottle, sleep: pause = sleep }: QueueOptions): Promise<void> {
  const queue = [...deviceIds];
  const stop = new AbortController();
  const stopped = AbortSignal.any([signal, stop.signal]);
  let pausedUntil = 0;
  let failures = 0;
  const context: LoadContext = {
    signal: stopped,
    // Throttling applies to the whole app, so no other request may start in the meantime.
    onThrottle: (seconds) => {
      pausedUntil = Math.max(pausedUntil, Date.now() + seconds * 1000);
      onThrottle(seconds);
    },
  };
  const worker = async () => {
    for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
      while (pausedUntil > Date.now()) await pause(pausedUntil - Date.now(), stopped);
      stopped.throwIfAborted();
      try {
        const version = await read(id, context);
        failures = 0;
        onReading(id, { version });
      } catch (error) {
        stopped.throwIfAborted();
        failures += 1;
        if (affectsAll(error) || failures >= MAX_FAILURES_IN_A_ROW) {
          stop.abort(error);
          throw error;
        }
        onReading(id, 'failed');
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
}
