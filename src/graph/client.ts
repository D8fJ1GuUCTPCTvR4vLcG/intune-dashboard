import type { Throttle } from './throttle';

export type GraphErrorKind = 'unauthorized' | 'forbidden' | 'throttled' | 'notFound' | 'badRequest' | 'server' | 'network';

export class GraphError extends Error {
  constructor(
    readonly kind: GraphErrorKind,
    readonly status: number,
    /** Graph error code only: messages may contain tenant data. */
    readonly code: string,
  ) {
    super(`Graph ${status || 'network'} ${code}`.trim());
    this.name = 'GraphError';
  }
}

export type TokenProvider = (forceRefresh: boolean) => Promise<string>;

export interface GraphOptions {
  getToken: TokenProvider;
  signal: AbortSignal;
  onThrottle?: (seconds: number) => void;
  /** Shared by all requests that the service throttles together. */
  throttle?: Throttle;
  /** Only with `throttle`: milliseconds after which a throttled request gives up, instead of after five attempts. */
  patience?: number;
  fetch?: typeof fetch;
  sleep?: (milliseconds: number, signal: AbortSignal) => Promise<void>;
}

export interface Page<T> {
  value: T[];
  '@odata.nextLink'?: string;
}

const ORIGIN = 'https://graph.microsoft.com';
const MAX_ATTEMPTS = 5;
const MAX_WAIT_SECONDS = 120;
/** How long loading of a list goes on without any new page. */
export const PATIENCE = 10 * 60_000;

export function sleep(milliseconds: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      reject(signal.reason as Error);
    };
    if (signal.aborted) {
      reject(signal.reason as Error);
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, milliseconds);
    signal.addEventListener('abort', abort, { once: true });
  });
}

/** Retry-After is either a number of seconds or an HTTP date. */
export function retryAfterSeconds(header: string | null, attempt: number, now = Date.now(), longest = MAX_WAIT_SECONDS): number {
  const seconds = header ? (/^\d+$/.test(header) ? Number(header) : Math.ceil((Date.parse(header) - now) / 1000)) : NaN;
  const wait = Number.isFinite(seconds) ? Math.max(seconds, 1) : 2 ** attempt;
  return Math.min(wait, longest);
}

const kindOf = (status: number): GraphErrorKind =>
  status === 401 ? 'unauthorized'
  : status === 403 ? 'forbidden'
  : status === 404 ? 'notFound'
  : status === 429 ? 'throttled'
  : status >= 500 ? 'server'
  : 'badRequest';

/** Sends a GET request. The client offers no other method, so the app cannot write. */
export async function graphGet<T>(url: string, options: GraphOptions): Promise<T> {
  const target = new URL(url, ORIGIN);
  // A paging link must never receive the token on a different host.
  if (target.origin !== ORIGIN) throw new GraphError('badRequest', 0, 'foreign_origin');
  const { getToken, signal, onThrottle, throttle, patience } = options;
  const request = options.fetch ?? fetch;
  const pause = options.sleep ?? sleep;
  const startedAt = throttle?.now() ?? 0;
  let refreshed = false;

  for (let attempt = 0; ; attempt += 1) {
    signal.throwIfAborted();
    const ticket = (await throttle?.acquire(signal, onThrottle)) ?? 0;
    const token = await getToken(refreshed);
    let response: Response;
    try {
      response = await request(target.href, {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
        cache: 'no-store',
        signal,
      });
    } catch (cause) {
      signal.throwIfAborted();
      if (attempt + 1 >= MAX_ATTEMPTS) throw new GraphError('network', 0, (cause as Error).name);
      await pause(1000 * 2 ** attempt, signal);
      continue;
    }
    if (response.ok) {
      throttle?.succeeded(ticket);
      return (await response.json()) as T;
    }

    if (response.status === 401 && !refreshed) {
      refreshed = true;
      continue;
    }
    if (response.status === 429 && throttle) {
      throttle.throttled(ticket, response.headers.get('Retry-After'));
      if (patience === undefined ? attempt + 1 < MAX_ATTEMPTS : throttle.now() - startedAt < patience) {
        // The next round waits. With patience, throttling does not use up the attempts for other errors.
        if (patience !== undefined) attempt -= 1;
        continue;
      }
    }
    const retryable = response.status === 429 || [500, 502, 503, 504].includes(response.status);
    if (retryable && attempt + 1 < MAX_ATTEMPTS && !(response.status === 429 && throttle)) {
      const seconds = retryAfterSeconds(response.headers.get('Retry-After'), attempt);
      if (response.status === 429) onThrottle?.(seconds);
      await pause(seconds * 1000, signal);
      continue;
    }
    const body = (await response.json().catch(() => null)) as { error?: { code?: string } } | null;
    throw new GraphError(kindOf(response.status), response.status, body?.error?.code ?? '');
  }
}

/** Follows @odata.nextLink. Stops when the callback returns false or after maxItems. */
export async function graphList<T>(
  url: string,
  options: GraphOptions,
  { maxItems = Infinity, onPage }: { maxItems?: number; onPage?: (items: T[], total: number) => boolean | undefined } = {},
): Promise<{ items: T[]; truncated: boolean }> {
  const items: T[] = [];
  const visited = new Set<string>();
  let next: string | undefined = url;
  while (next && !visited.has(next)) {
    visited.add(next);
    const page: Page<T> = await graphGet<Page<T>>(next, options);
    items.push(...page.value);
    next = page['@odata.nextLink'];
    if (onPage?.(page.value, items.length) === false) return { items, truncated: false };
    if (items.length >= maxItems) return { items: items.slice(0, maxItems), truncated: !!next || items.length > maxItems };
  }
  return { items, truncated: false };
}
