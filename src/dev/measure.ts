// Measures how Graph answers the list of detected apps. Only part of the development server, see README.md.
// It reports counts, times and header values, but never an app, a device or a token.
import type { RawApp } from '../domain/apps';
import { PATIENCE, type GraphOptions, type Page, type TokenProvider } from '../graph/client';
import { createPagedLoad } from '../graph/paged';
import { createThrottle } from '../graph/throttle';

const PATH = '/v1.0/deviceManagement/detectedApps';
const FILTER = `$filter=${encodeURIComponent("platform eq 'windows'")}`;
const VARIANTS = ['', '$top=100', '$top=500', '$top=1000', FILTER, `${FILTER}&$top=1000`];

export async function measure(getToken: TokenProvider, full: boolean): Promise<void> {
  const { signal } = new AbortController();
  const report = (step: string, values: object) => console.info(`measure ${step} ${JSON.stringify(values)}`);
  const addressOf = (variant: string) => (variant ? `${PATH}?${variant}` : PATH);

  const usable: string[] = [];
  let plainEntries = 0;
  for (const variant of VARIANTS) {
    const started = performance.now();
    const response = await fetch(`https://graph.microsoft.com${addressOf(variant)}`, { headers: { Authorization: `Bearer ${await getToken(false)}` }, cache: 'no-store' });
    const page = response.ok ? ((await response.json()) as Page<RawApp>) : null;
    const entries = page?.value.length ?? 0;
    if (!variant) plainEntries = entries;
    else if (page && (entries > plainEntries || variant === FILTER)) usable.push(variant);
    report('page', { variant, status: response.status, entries, windows: page?.value.filter(({ platform }) => platform === 'windows').length, more: !!page?.['@odata.nextLink'], ms: Math.round(performance.now() - started) });
  }
  if (!full) return;

  let plainIds: Set<string> | null = null;
  for (const variant of ['', ...usable]) {
    const throttle = createThrottle();
    const started = performance.now();
    const seconds = () => Math.round((performance.now() - started) / 100) / 10;
    let requests = 0;
    let throttled = 0;
    const options: GraphOptions = {
      getToken,
      signal,
      throttle,
      patience: PATIENCE,
      fetch: async (...request) => {
        const response = await fetch(...request);
        requests += 1;
        if (response.status === 429) {
          throttled += 1;
          report('throttled', { variant, request: requests, second: seconds(), retryAfter: response.headers.get('Retry-After'), reason: response.headers.get('Rate-Limit-Reason') });
        }
        return response;
      },
    };
    const list = createPagedLoad<RawApp>(addressOf(variant));
    const outcome = await list.load(options).then(() => 'complete', (error: unknown) => String(error));
    const windows = new Set(list.items.filter(({ platform }) => platform === 'windows').map(({ id }) => id));
    plainIds ??= windows;
    report('list', { variant, outcome, entries: list.count, windows: windows.size, missing: [...plainIds].filter((id) => !windows.has(id)).length, requests, throttled, seconds: seconds(), perSecond: throttle.perSecond });
  }
  report('done', {});
}
