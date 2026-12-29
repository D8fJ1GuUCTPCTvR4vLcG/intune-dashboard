// Reads something for many devices, one request each, because Intune offers no list for it.
import { GraphError, sleep } from '../graph/client';
import type { LoadContext } from './source';

/** Stays below the documented Intune limit of 2,000 requests in 20 seconds per app and tenant. */
const CONCURRENCY = 10;
/** So many failures in a row mean that the service is not available. */
const MAX_FAILURES_IN_A_ROW = 10;

export interface QueueOptions<T> extends LoadContext {
  read: (deviceId: string, context: LoadContext) => Promise<T>;
  onResult: (deviceId: string, result: T) => void;
  onFailure: (deviceId: string) => void;
  sleep?: typeof sleep;
}

/** A single failed device does not stop the others. A cause that affects all of them does. */
const affectsAll = (error: unknown) => !(error instanceof GraphError) || error.kind === 'forbidden' || error.kind === 'unauthorized';

/** Resolves when every device was read or failed. Rejects on cancellation or if the source is not available. */
export async function readEach<T>(deviceIds: readonly string[], { read, onResult, onFailure, signal, onThrottle, sleep: pause = sleep }: QueueOptions<T>): Promise<void> {
  const queue = deviceIds.values();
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
  // The workers share the iterator, so that each device is read once.
  const worker = async () => {
    for (const id of queue) {
      while (pausedUntil > Date.now()) await pause(pausedUntil - Date.now(), stopped);
      stopped.throwIfAborted();
      try {
        const result = await read(id, context);
        failures = 0;
        onResult(id, result);
      } catch (error) {
        stopped.throwIfAborted();
        failures += 1;
        if (affectsAll(error) || failures >= MAX_FAILURES_IN_A_ROW) {
          stop.abort(error);
          throw error;
        }
        onFailure(id);
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
}
