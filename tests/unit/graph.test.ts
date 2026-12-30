import { describe, expect, it, vi } from 'vitest';
import { graphGet, graphList, GraphError, retryAfterSeconds, sleep, type GraphOptions } from '../../src/graph/client';
import { listDeviceApps } from '../../src/graph/beta';
import { fetchCompanies, fetchDevices, listAppDevices, listDetectedApps, listOtherDevices } from '../../src/graph/endpoints';

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers });

function setup(responses: (Response | Error)[]) {
  const request = vi.fn<typeof fetch>(() => {
    const next = responses.shift() ?? new Error('unexpected request');
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
  });
  const pause = vi.fn(() => Promise.resolve());
  const getToken = vi.fn(() => Promise.resolve('token'));
  const controller = new AbortController();
  const options: GraphOptions = { fetch: request, sleep: pause, getToken, signal: controller.signal };
  const urls = () => request.mock.calls.map(([url]) => decodeURIComponent(url as string));
  return { options, request, pause, getToken, controller, urls };
}

describe('graphGet', () => {
  it('honours Retry-After on 429 and reports it', async () => {
    const { options, pause } = setup([json({}, 429, { 'Retry-After': '7' }), json({ ok: 1 })]);
    const onThrottle = vi.fn();
    await expect(graphGet('/v1.0/me', { ...options, onThrottle })).resolves.toEqual({ ok: 1 });
    expect(pause).toHaveBeenCalledWith(7000, options.signal);
    expect(onThrottle).toHaveBeenCalledWith(7);
  });

  it('gives up after five throttled attempts', async () => {
    const { options, request } = setup(Array.from({ length: 5 }, () => json({}, 429)));
    await expect(graphGet('/v1.0/me', options)).rejects.toMatchObject({ kind: 'throttled' });
    expect(request).toHaveBeenCalledTimes(5);
  });

  it('refreshes the token once on 401', async () => {
    const { options, getToken } = setup([json({}, 401), json({}, 401)]);
    await expect(graphGet('/v1.0/me', options)).rejects.toMatchObject({ kind: 'unauthorized' });
    expect(getToken.mock.calls).toEqual([[false], [true]]);
  });

  it('does not retry 403 and keeps only the error code', async () => {
    const { options, request } = setup([json({ error: { code: 'Forbidden', message: 'secret tenant detail' } }, 403)]);
    const error = await graphGet('/v1.0/me', options).catch((cause: unknown) => cause as GraphError);
    expect(error).toMatchObject({ kind: 'forbidden', code: 'Forbidden' });
    expect((error as GraphError).message).not.toContain('secret');
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('retries network failures and server errors', async () => {
    const { options, pause } = setup([new TypeError('failed'), json({}, 503), json({ ok: 1 })]);
    await expect(graphGet('/v1.0/me', options)).resolves.toEqual({ ok: 1 });
    expect(pause).toHaveBeenCalledTimes(2);
  });

  it('never sends the token to another host', async () => {
    const { options, request } = setup([]);
    await expect(graphGet('https://evil.example/v1.0/me', options)).rejects.toBeInstanceOf(GraphError);
    expect(request).not.toHaveBeenCalled();
  });

  it('stops when cancelled', async () => {
    const { options, controller, request } = setup([json({})]);
    controller.abort();
    await expect(graphGet('/v1.0/me', options)).rejects.toThrow();
    expect(request).not.toHaveBeenCalled();
    await expect(sleep(60_000, controller.signal)).rejects.toThrow();
  });

  it('reads both Retry-After formats', () => {
    const now = Date.parse('2026-06-01T00:00:00Z');
    expect(retryAfterSeconds('Mon, 01 Jun 2026 00:00:30 GMT', 0, now)).toBe(30);
    expect(retryAfterSeconds('9999', 0)).toBe(120);
    expect(retryAfterSeconds(null, 3)).toBe(8);
    expect(retryAfterSeconds('rubbish', 1)).toBe(2);
  });
});

describe('devices of other platforms', () => {
  it('asks for everything except Windows in one list', async () => {
    const { options, urls } = setup([json({ value: [{ id: '1' }], '@odata.nextLink': 'https://graph.microsoft.com/next' }), json({ value: [{ id: '2' }] })]);
    expect(await listOtherDevices().load(options)).toEqual([{ id: '1' }, { id: '2' }]);
    expect(urls()).toHaveLength(2);
    expect(urls()[0]).toMatch(/^https:\/\/graph\.microsoft\.com\/v1\.0\/deviceManagement\/managedDevices\?\$select=[\w,]*\bmanagementAgent&\$filter=operatingSystem ne 'Windows'$/);
  });

  it('reads all devices if the filter is rejected', async () => {
    const { options, urls } = setup([json({}, 400), json({ value: [{ id: '1' }] })]);
    expect(await listOtherDevices().load(options)).toEqual([{ id: '1' }]);
    expect(urls()[1]).not.toContain('$filter');
  });
});

describe('paging', () => {
  const link = 'https://graph.microsoft.com/v1.0/items?$skiptoken=2';

  it('follows next links', async () => {
    const { options, urls } = setup([json({ value: [1, 2], '@odata.nextLink': link }), json({ value: [3] })]);
    await expect(graphList('/v1.0/items', options)).resolves.toEqual({ items: [1, 2, 3], truncated: false });
    expect(urls()[1]).toBe(link);
  });

  it('stops at the limit and on repeated links', async () => {
    const limited = setup([json({ value: [1, 2], '@odata.nextLink': link })]);
    await expect(graphList('/v1.0/items', limited.options, { maxItems: 2 })).resolves.toEqual({ items: [1, 2], truncated: true });
    const loop = setup([json({ value: [1], '@odata.nextLink': link }), json({ value: [2], '@odata.nextLink': link })]);
    await expect(graphList('/v1.0/items', loop.options)).resolves.toMatchObject({ items: [1, 2] });
  });
});

describe('endpoints', () => {
  it('falls back to client-side filtering when the OS filter is rejected', async () => {
    const value = [{ id: '1', operatingSystem: 'Windows' }, { id: '2', operatingSystem: 'iOS' }];
    const { options, urls } = setup([json({}, 400), json({ value })]);
    await expect(fetchDevices(options, () => undefined)).resolves.toEqual([value[0]]);
    expect(urls()[0]).toContain('$filter');
    expect(urls()[1]).not.toContain('$filter');
  });

  const id = (index: number) => `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`;

  it('reads all pages of the detected apps and reports the progress', async () => {
    const next = 'https://graph.microsoft.com/v1.0/deviceManagement/detectedApps?$skiptoken=2';
    const { options, urls } = setup([json({ value: [{ id: 'a' }, { id: 'b' }], '@odata.nextLink': next }), json({ value: [{ id: 'c' }] })]);
    const list = listDetectedApps();
    const progress: number[] = [];
    await expect(list.load(options, () => progress.push(list.count))).resolves.toHaveLength(3);
    expect(progress).toEqual([2, 3]);
    expect(urls()).toEqual(['https://graph.microsoft.com/v1.0/deviceManagement/detectedApps', next]);
  });

  it('reads the devices of an app version without $select if it is rejected', async () => {
    const { options, urls } = setup([json({}, 400), json({ value: [{ id: 'd1' }] })]);
    await expect(listAppDevices('a/1').load(options)).resolves.toEqual([{ id: 'd1' }]);
    expect(urls()[0]).toContain('?$select=id,deviceName');
    expect(urls()[1]).toBe('https://graph.microsoft.com/v1.0/deviceManagement/detectedApps/a/1/managedDevices');
    await expect(listAppDevices('a').load(setup([json({}, 403)]).options)).rejects.toMatchObject({ kind: 'forbidden' });
  });

  it('reads the apps of a device from the beta endpoint', async () => {
    const { options, urls } = setup([json({ value: [{ id: 'a' }] })]);
    await expect(listDeviceApps('d1').load(options)).resolves.toEqual([{ id: 'a' }]);
    expect(urls()).toEqual(['https://graph.microsoft.com/beta/deviceManagement/managedDevices/d1/detectedApps']);
  });

  it('requests few users in groups of 15', async () => {
    const { options, urls } = setup([json({ value: [{ id: id(1), companyName: 'Contoso' }] }), json({ value: [] })]);
    const companies = await fetchCompanies(Array.from({ length: 16 }, (_, index) => id(index)), options);
    expect([...companies]).toEqual([[id(1), 'Contoso']]);
    expect(urls()).toHaveLength(2);
  });

  it('pages through the directory for many users and stops when all are found', async () => {
    const ids = Array.from({ length: 301 }, (_, index) => id(index));
    const users = ids.map((value) => ({ id: value, companyName: 'Contoso' }));
    const { options, request } = setup([json({ value: users, '@odata.nextLink': 'https://graph.microsoft.com/v1.0/users?x=1' })]);
    expect((await fetchCompanies(ids, options)).size).toBe(301);
    expect(request).toHaveBeenCalledTimes(1);
  });
});
