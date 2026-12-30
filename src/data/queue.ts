// Reads something for many devices, one request each, because Intune offers no list for it.
import { GraphError, PATIENCE } from '../graph/client';
import type { LoadContext } from './source';

/** Stays below the documented limit of 2,000 requests in 20 seconds per app and tenant for Intune devices. */
const CONCURRENCY = 10;
/** So many failures in a row mean that the service is not available. */
const MAX_FAILURES_IN_A_ROW = 10;

export interface QueueOptions<T> extends LoadContext {
  read: (deviceId: string, context: LoadContext) => Promise<T>;
  onResult: (deviceId: string, result: T) => void;
  onFailure: (deviceId: string) => void;
  now?: () => number;
}

export const isThrottled = (error: unknown) => error instanceof GraphError && error.kind === 'throttled';
/** A single failed device does not stop the others. A cause that affects all of them does. */
const affectsAll = (error: unknown) => !(error instanceof GraphError) || error.kind === 'forbidden' || error.kind === 'unauthorized';

/**
 * Resolves when every device was read or failed. A throttled device goes back into the queue; the source delays the
 * next request. Rejects on cancellation, if the source is not available, or if it throttles for too long.
 */
export async function readEach<T>(deviceIds: readonly string[], { read, onResult, onFailure, signal, onThrottle, now = Date.now }: QueueOptions<T>): Promise<void> {
  const queue = [...deviceIds];
  const stop = new AbortController();
  const stopped = AbortSignal.any([signal, stop.signal]);
  let failures = 0;
  let progressAt = now();
  const context: LoadContext = { signal: stopped, onThrottle, patience: 0 };
  // The workers share the queue, so that each device is read once.
  const worker = async () => {
    for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
      stopped.throwIfAborted();
      try {
        const result = await read(id, context);
        failures = 0;
        progressAt = now();
        onResult(id, result);
      } catch (error) {
        stopped.throwIfAborted();
        if (isThrottled(error) && now() - progressAt < PATIENCE) {
          queue.push(id);
          continue;
        }
        failures += 1;
        if (isThrottled(error) || affectsAll(error) || failures >= MAX_FAILURES_IN_A_ROW) {
          stop.abort(error);
          throw error;
        }
        onFailure(id);
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
}
