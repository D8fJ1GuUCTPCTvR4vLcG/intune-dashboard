// Behaviour while Intune throttles, with a simulated clock.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthService } from '../../src/auth/service';
import { readEach } from '../../src/data/queue';
import { createGraphSource, type LoadContext } from '../../src/data/source';
import { GraphError, PATIENCE } from '../../src/graph/client';
import { createThrottle } from '../../src/graph/throttle';

const LIST = 'https://graph.microsoft.com/v1.0/deviceManagement/detectedApps';
const MINUTE = 60_000;
type Answer = { status?: number; body?: unknown; retryAfter?: string };
type Service = (url: URL) => Answer;

beforeEach(() => {
  vi.useFakeTimers({ now: 0 });
  vi.spyOn(Math, 'random').mockReturnValue(0);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const pageOf = (url: URL) => Number(url.searchParams.get('$skiptoken') ?? 1);
/** Pages with two entries each. */
const paged = (pages: number): Service => (url) => {
  const page = pageOf(url);
  return { body: { value: [{ id: `${page}-a` }, { id: `${page}-b` }], ...(page < pages ? { '@odata.nextLink': `${LIST}?$skiptoken=${page + 1}` } : {}) } };
};
const THROTTLED: Answer = { status: 429, body: { error: { code: 'TooManyRequests' } } };

function setup(service: Service, latency = 100) {
  const requests: { time: number; url: URL }[] = [];
  vi.stubGlobal('fetch', async (target: string, { signal }: { signal: AbortSignal }) => {
    const url = new URL(target);
    requests.push({ time: Date.now(), url });
    const { status = 200, body = {}, retryAfter } = service(url);
    await new Promise((resolve) => setTimeout(resolve, latency));
    signal.throwIfAborted();
    return new Response(JSON.stringify(body), { status, headers: retryAfter ? { 'Retry-After': retryAfter } : {} });
  });
  const auth = { getToken: () => Promise.resolve('token'), isGranted: () => true } as unknown as AuthService;
  const source = createGraphSource(auth, 'tenant');
  const start = () => {
    const controller = new AbortController();
    const onThrottle = vi.fn<LoadContext['onThrottle']>();
    return { controller, onThrottle, context: { signal: controller.signal, onThrottle } };
  };
  const pages = () => requests.map(({ url }) => pageOf(url));
  return { source, requests, start, pages };
}

/** Lets the simulated time pass until the promise settles. */
async function settle<T>(promise: Promise<T>, limit = 60 * MINUTE): Promise<{ value?: T; error?: unknown }> {
  let result: { value?: T; error?: unknown } | undefined;
  promise.then((value) => (result = { value }), (error: unknown) => (result = { error }));
  for (let passed = 0; !result && passed < limit; passed += 100) await vi.advanceTimersByTimeAsync(100);
  if (!result) throw new Error('not settled');
  return result;
}

describe('a throttled list', () => {
  it('waits longer and longer without Retry-After, up to a minute', async () => {
    const { source, start, requests, pages } = setup((url) => (pageOf(url) === 3 && Date.now() < 5 * MINUTE ? THROTTLED : paged(4)(url)));
    const { value } = await settle(source.detectedApps().load(start().context));
    expect(value).toHaveLength(8);
    const times = requests.filter(({ url }) => pageOf(url) === 3).map(({ time }) => time);
    const waits = times.slice(1).map((time, index) => Math.round((time - (times[index] ?? 0)) / 1000));
    expect(waits.slice(0, 6)).toEqual([2, 4, 8, 16, 32, 60]);
    expect(Math.max(...waits)).toBeLessThanOrEqual(61);
    expect(pages().filter((page) => page !== 3)).toEqual([1, 2, 4]);
  });

  it('spreads the waits randomly', async () => {
    vi.mocked(Math.random).mockReturnValue(1);
    const { source, start, requests } = setup((url) => (requests.length === 1 ? THROTTLED : paged(1)(url)));
    await settle(source.detectedApps().load(start().context));
    expect((requests[1]?.time ?? 0) - 100).toBe(1500);
  });

  it('honours Retry-After and reports the wait', async () => {
    const { source, start, requests } = setup((url) => (requests.length === 1 ? { ...THROTTLED, retryAfter: '45' } : paged(1)(url)));
    const { context, onThrottle } = start();
    await settle(source.detectedApps().load(context));
    expect(requests[1]?.time).toBe(45_100);
    expect(onThrottle.mock.calls).toEqual([[45]]);
  });

  it('gives up after ten minutes without a page, and continues there later', async () => {
    let down = true;
    const { source, start, pages } = setup((url) => (down && pageOf(url) === 3 ? THROTTLED : paged(4)(url)));
    const list = source.detectedApps();
    const { error } = await settle(list.load(start().context));
    expect(error).toMatchObject({ kind: 'throttled', status: 429 });
    expect(Date.now()).toBeGreaterThanOrEqual(PATIENCE);
    expect(Date.now()).toBeLessThan(PATIENCE + 90_000);
    expect(list.count).toBe(4);
    down = false;
    const before = pages().length;
    expect((await settle(list.load(start().context))).value).toHaveLength(8);
    expect(pages().slice(before)).toEqual([3, 4]);
  });

  it('starts the ten minutes again with every page', async () => {
    // Each page is available only seven minutes after the one before it.
    const { source, start } = setup((url) => (Date.now() < (pageOf(url) - 1) * 7 * MINUTE ? THROTTLED : paged(4)(url)));
    expect((await settle(source.detectedApps().load(start().context))).value).toHaveLength(8);
    expect(Date.now()).toBeGreaterThan(20 * MINUTE);
  });

  it('keeps the limit of five attempts for other errors', async () => {
    const { source, start, requests } = setup(() => ({ status: 503 }));
    expect((await settle(source.detectedApps().load(start().context))).error).toMatchObject({ kind: 'server' });
    expect(requests).toHaveLength(5);
  });

  it('stops at once when it is cancelled while waiting, and keeps its pages', async () => {
    const { source, start, pages } = setup((url) => (pageOf(url) === 3 && Date.now() < MINUTE ? THROTTLED : paged(4)(url)));
    const list = source.detectedApps();
    const { context, controller } = start();
    const loading = list.load(context);
    loading.catch(() => undefined);
    await vi.advanceTimersByTimeAsync(5_000);
    const before = pages().length;
    controller.abort();
    await expect(loading).rejects.toMatchObject({ name: 'AbortError' });
    await vi.advanceTimersByTimeAsync(5 * MINUTE);
    expect(pages()).toHaveLength(before);
    expect((await settle(list.load(start().context))).value).toHaveLength(8);
    expect(pages().filter((page) => page < 3)).toEqual([1, 2]);
  });
});

describe('a list that continues', () => {
  it('starts again once if the link is no longer valid, without duplicates and removed entries', async () => {
    let expired = false;
    const { source, start, pages } = setup((url) => {
      if (expired && pageOf(url) === 3) {
        expired = false;
        return { status: 400, body: { error: { code: 'BadRequest' } } };
      }
      // The first page changed in the meantime.
      return pageOf(url) === 1 && pages().length > 1 ? { body: { value: [{ id: '1-a' }, { id: 'new' }], '@odata.nextLink': `${LIST}?$skiptoken=2` } } : paged(4)(url);
    });
    const list = source.detectedApps();
    const { context, controller } = start();
    const loading = list.load(context, () => list.count === 4 && controller.abort());
    await settle(loading);
    expired = true;
    const { value } = await settle(list.load(start().context));
    expect(value?.map(({ id }) => id).sort()).toEqual(['1-a', '2-a', '2-b', '3-a', '3-b', '4-a', '4-b', 'new']);
    expect(pages()).toEqual([1, 2, 3, 1, 2, 3, 4]);
  });

  it('starts again only once', async () => {
    const { source, start, pages } = setup((url) => (pageOf(url) === 2 ? { status: 400 } : paged(4)(url)));
    const list = source.detectedApps();
    expect((await settle(list.load(start().context))).error).toMatchObject({ kind: 'badRequest' });
    expect(pages()).toEqual([1, 2, 1, 2]);
    expect(list.count).toBe(2);
  });

  it('removes duplicates by ID', async () => {
    const { source, start } = setup((url) => ({ body: pageOf(url) === 1 ? { value: [{ id: 'a' }, { id: 'b' }], '@odata.nextLink': `${LIST}?$skiptoken=2` } : { value: [{ id: 'b' }, { id: 'c' }] } }));
    expect((await settle(source.detectedApps().load(start().context))).value?.map(({ id }) => id)).toEqual(['a', 'b', 'c']);
  });

  it('sends no request when it is complete', async () => {
    const { source, start, requests } = setup(paged(2));
    const list = source.detectedApps();
    await settle(list.load(start().context));
    expect((await settle(list.load(start().context))).value).toHaveLength(4);
    expect(requests).toHaveLength(2);
  });
});

describe('the pace', () => {
  const run = async (throttle: ReturnType<typeof createThrottle>, count: number, everyMs: number) => {
    for (let index = 0; index < count; index += 1) {
      const { value: ticket = 0 } = await settle(throttle.acquire(new AbortController().signal));
      await vi.advanceTimersByTimeAsync(everyMs);
      throttle.succeeded(ticket);
    }
  };

  it('halves the observed rate after the first throttled request and raises it slowly', async () => {
    const throttle = createThrottle();
    await run(throttle, 50, 200);
    expect(throttle.perSecond).toBeNull();
    const { value: ticket = 0 } = await settle(throttle.acquire(new AbortController().signal));
    throttle.throttled(ticket, '1');
    const learned = throttle.perSecond ?? 0;
    expect(learned).toBeGreaterThan(1.5);
    expect(learned).toBeLessThan(3);
    const before = Date.now();
    await run(throttle, 19, 0);
    expect(throttle.perSecond).toBe(learned);
    expect(Date.now() - before).toBeGreaterThan((18 / learned) * 1000);
    await run(throttle, 1, 0);
    expect(throttle.perSecond).toBeCloseTo(learned * 1.1);
  });

  it('counts requests that were already on their way only once', () => {
    const throttle = createThrottle();
    throttle.throttled(0, null);
    const learned = throttle.perSecond;
    throttle.throttled(0, null);
    throttle.succeeded(0);
    expect(throttle.perSecond).toBe(learned);
  });

  it('slows down once per pause, and never below one request in five seconds', () => {
    const throttle = createThrottle();
    throttle.throttled(0, null);
    const learned = throttle.perSecond;
    throttle.throttled(1, null);
    expect(throttle.perSecond).toBe(learned);
    for (let pause = 2; pause < 20; pause += 1) {
      throttle.succeeded(pause);
      throttle.throttled(pause, null);
    }
    expect(throttle.perSecond).toBe(0.2);
  });
});

describe('shared throttling', () => {
  it('stops all Intune requests, but no other service', async () => {
    const { source, start, requests } = setup((url) => {
      if (url.pathname.endsWith('/organization')) return { body: { value: [{ displayName: 'Test' }] } };
      if (url.pathname.endsWith('/detectedApps') && Date.now() < 1000) return { ...THROTTLED, retryAfter: '30' };
      return { body: { value: [] } };
    });
    const list = source.detectedApps().load(start().context);
    await vi.advanceTimersByTimeAsync(1000);
    const bios = start();
    const others = Promise.all([source.biosVersion('d1', bios.context), source.devices(bios.context, () => undefined), source.appDevices('a').load(bios.context), source.deviceApps('d1').load(bios.context)]);
    await expect((async () => (await settle(source.tenantName(start().context))).value)()).resolves.toBe('Test');
    expect(Date.now()).toBeLessThan(2000);
    await settle(Promise.all([list, others]));
    const intune = requests.slice(1).filter(({ url }) => url.pathname.includes('/deviceManagement/'));
    expect(intune).toHaveLength(5);
    expect(Math.min(...intune.map(({ time }) => time))).toBeGreaterThanOrEqual(30_100);
    expect(bios.onThrottle).toHaveBeenCalledWith(30);
    // The requests do not start together after the pause.
    expect(new Set(intune.map(({ time }) => time)).size).toBe(5);
  });
});

describe('the evaluation of devices', () => {
  const ids = Array.from({ length: 40 }, (_, index) => `device-${index}`);

  it('puts throttled devices back into the queue', async () => {
    const { source, start, requests } = setup(() => (requests.length > 15 && Date.now() < 20_000 ? THROTTLED : { body: { value: [] } }));
    const results = new Set<string>();
    const onFailure = vi.fn();
    const { context } = start();
    const { error } = await settle(readEach(ids, { ...context, read: (id, inner) => source.deviceApps(id).load(inner), onResult: (id) => results.add(id), onFailure }));
    expect(error).toBeUndefined();
    expect(results.size).toBe(40);
    expect(onFailure).not.toHaveBeenCalled();
    expect(requests.length).toBeLessThan(70);
  });

  it('reads throttled devices again even if there are fewer devices than workers', async () => {
    const { source, start, requests } = setup(() => (requests.length === 1 ? THROTTLED : { body: { value: [] } }));
    const results: string[] = [];
    await settle(readEach(ids.slice(0, 3), { ...start().context, read: (id, inner) => source.deviceApps(id).load(inner), onResult: (id) => results.push(id), onFailure: vi.fn() }));
    expect(results.sort()).toEqual(['device-0', 'device-1', 'device-2']);
  });

  it('stops after ten minutes without an answer and marks no device as failed', async () => {
    const { source, start } = setup(() => THROTTLED);
    const onFailure = vi.fn();
    const { error } = await settle(readEach(ids, { ...start().context, read: (id, inner) => source.deviceApps(id).load(inner), onResult: vi.fn(), onFailure }));
    expect(error).toBeInstanceOf(GraphError);
    expect(error).toMatchObject({ kind: 'throttled' });
    expect(Date.now()).toBeGreaterThanOrEqual(PATIENCE);
    expect(onFailure).not.toHaveBeenCalled();
  });
});

it('loads 20,000 app versions from a service that allows 100 requests per minute', async () => {
  const sent: number[] = [];
  const { source, start, requests, pages } = setup((url) => {
    const recent = sent.filter((time) => time > Date.now() - MINUTE).length;
    if (recent >= 100) return THROTTLED;
    sent.push(Date.now());
    const page = pageOf(url);
    return { body: { value: Array.from({ length: 50 }, (_, index) => ({ id: `${page}-${index}` })), ...(page < 400 ? { '@odata.nextLink': `${LIST}?$skiptoken=${page + 1}` } : {}) } };
  }, 200);
  const { value } = await settle(source.detectedApps().load(start().context));
  expect(value).toHaveLength(20_000);
  expect(new Set(pages()).size).toBe(400);
  // Few requests are wasted, and the list needs little more than the time that the service enforces.
  expect(requests.length).toBeLessThan(430);
  expect(Date.now()).toBeLessThan(8 * MINUTE);
  console.info(`simulated: ${requests.length} requests, ${requests.length - 400} throttled, ${Math.round(Date.now() / 1000)} s`);
});
