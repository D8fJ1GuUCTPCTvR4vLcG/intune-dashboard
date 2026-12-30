// Shared state for all requests to one service that throttles them together.
import { retryAfterSeconds, sleep } from './client';

const WINDOW_MS = 20_000;
const LONGEST_WAIT_SECONDS = 60;
/** A longer Retry-After than the patience of a list would only hide that loading stopped. */
const LONGEST_RETRY_AFTER_SECONDS = 600;
const SLOWEST_PER_SECOND = 0.2;
/** A few requests before the first pause say little about the limit. */
const SLOWEST_FIRST_ESTIMATE = 1;
const SUCCESSES_TO_SPEED_UP = 20;
const SPEED_UP = 1.1;

export interface Throttle {
  /** Resolves when the next request may be sent. Returns a ticket for the answer. Reports a pause, but not the normal pace. */
  acquire: (signal: AbortSignal, onPause?: (seconds: number) => void) => Promise<number>;
  succeeded: (ticket: number) => void;
  /** Pauses all requests. */
  throttled: (ticket: number, retryAfter: string | null) => void;
  /** Learned limit, or null as long as the service did not throttle. */
  readonly perSecond: number | null;
  now: () => number;
}

interface Clock {
  now?: () => number;
  sleep?: typeof sleep;
  random?: () => number;
}

export function createThrottle({ now = Date.now, sleep: pause = sleep, random = Math.random }: Clock = {}): Throttle {
  let pausedUntil = 0;
  let nextAt = 0;
  let perSecond: number | null = null;
  /** Counts the pauses. Answers to requests from before a pause say nothing about the time after it. */
  let pauses = 0;
  /** Throttled answers in a row, reduced by successes. */
  let level = 0;
  let successes = 0;
  /** Whether a request succeeded since the last pause. */
  let resumed = false;
  /** Times of the last requests, only needed until the first pause. */
  let sent: number[] = [];

  const observedRate = () => {
    const recent = sent.filter((time) => time > now() - WINDOW_MS);
    return recent.length / Math.max(1, (now() - (recent[0] ?? now())) / 1000);
  };
  /** Doubles with each throttled answer. The random part keeps several open tabs from returning at the same time. */
  const backoffSeconds = () => Math.min(LONGEST_WAIT_SECONDS, 2 ** (level + 1)) * (1 - 0.25 * random());

  return {
    acquire: async (signal, onPause) => {
      for (;;) {
        signal.throwIfAborted();
        const time = now();
        if (pausedUntil > time) {
          onPause?.(Math.ceil((pausedUntil - time) / 1000));
          await pause(pausedUntil - time, signal);
        } else if (nextAt > time) {
          await pause(nextAt - time, signal);
        } else {
          if (perSecond === null) {
            sent.push(time);
            if (sent.length > 5000) sent = sent.filter((earlier) => earlier > time - WINDOW_MS);
          } else {
            nextAt = time + 1000 / perSecond;
          }
          return pauses;
        }
      }
    },
    succeeded: (ticket) => {
      if (ticket !== pauses || perSecond === null) return;
      level = Math.max(0, level - 1);
      resumed = true;
      successes += 1;
      if (successes < SUCCESSES_TO_SPEED_UP) return;
      successes = 0;
      perSecond *= SPEED_UP;
    },
    throttled: (ticket, retryAfter) => {
      const seconds = retryAfter === null ? null : retryAfterSeconds(retryAfter, level, now(), LONGEST_RETRY_AFTER_SECONDS);
      // Several requests can be on their way when the service starts to throttle. They count once.
      if (ticket !== pauses) {
        if (seconds !== null) pausedUntil = Math.max(pausedUntil, now() + seconds * 1000);
        return;
      }
      pausedUntil = now() + (seconds ?? backoffSeconds()) * 1000;
      // Further throttled answers before the next success only mean that the pause was too short.
      if (perSecond === null) perSecond = Math.max(SLOWEST_FIRST_ESTIMATE, observedRate() / 2);
      else if (resumed) perSecond = Math.max(SLOWEST_PER_SECOND, perSecond / 2);
      resumed = false;
      sent = [];
      pauses += 1;
      level += 1;
      successes = 0;
    },
    get perSecond() {
      return perSecond;
    },
    now,
  };
}
