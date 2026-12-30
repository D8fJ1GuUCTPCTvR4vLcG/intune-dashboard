import { describe, expect, it, vi } from 'vitest';
import { readEach } from '../../src/data/queue';
import { fetchAppleHardware, fetchBiosVersion } from '../../src/graph/beta';
import { GraphError } from '../../src/graph/client';

const ids = (count: number) => Array.from({ length: count }, (_, index) => `device-${index}`);
const failure = (kind: GraphError['kind']) => new GraphError(kind, 500, 'test');

function setup(read: (id: string) => Promise<string | null>) {
  const readings = new Map<string, string | null>();
  const controller = new AbortController();
  const reader = vi.fn((id: string) => read(id));
  const onThrottle = vi.fn();
  return { readings, controller, reader, onThrottle, options: { read: reader, onResult: (id: string, result: string | null) => readings.set(id, result), onFailure: (id: string) => readings.set(id, 'failed'), signal: controller.signal, onThrottle } };
}

describe('readEach', () => {
  it('reads every device with limited concurrency', async () => {
    let running = 0;
    let highest = 0;
    const { readings, options } = setup(async (id) => {
      highest = Math.max(highest, (running += 1));
      await new Promise((resolve) => setTimeout(resolve));
      running -= 1;
      return id;
    });
    await readEach(ids(50), options);
    expect(readings.size).toBe(50);
    expect(readings.get('device-7')).toBe('device-7');
    expect(highest).toBe(10);
  });

  it('reads an urgent device next and only once', async () => {
    let urgent: string | null = null;
    const { reader, options } = setup(async (id) => {
      await Promise.resolve();
      if (id === 'device-0') urgent = 'device-40';
      return id;
    });
    await readEach(ids(50), { ...options, urgent: () => urgent });
    const order = reader.mock.calls.map(([id]) => id);
    expect(order).toHaveLength(50);
    expect(order.indexOf('device-40')).toBeLessThan(15);
    expect(new Set(order).size).toBe(50);
  });

  it('continues after a failed device', async () => {
    const { readings, options } = setup((id) => (id === 'device-3' ? Promise.reject(failure('notFound')) : Promise.resolve(null)));
    await readEach(ids(20), options);
    expect(readings.get('device-3')).toBe('failed');
    expect(readings.get('device-19')).toBeNull();
  });

  it.each(['forbidden', 'unauthorized'] as const)('stops at once when access is %s', async (kind) => {
    const { reader, options } = setup(() => Promise.reject(failure(kind)));
    await expect(readEach(ids(500), options)).rejects.toMatchObject({ kind });
    expect(reader.mock.calls.length).toBeLessThanOrEqual(10);
  });

  it('stops when the service is not available', async () => {
    const { reader, options } = setup(() => Promise.reject(failure('server')));
    await expect(readEach(ids(500), options)).rejects.toMatchObject({ kind: 'server' });
    expect(reader.mock.calls.length).toBeLessThanOrEqual(20);
  });

  it('starts no further request after cancellation', async () => {
    const { reader, controller, options } = setup(async (id) => {
      await Promise.resolve();
      if (id === 'device-12') controller.abort();
      return null;
    });
    await expect(readEach(ids(500), options)).rejects.toMatchObject({ name: 'AbortError' });
    expect(reader.mock.calls.length).toBeLessThan(40);
  });
});

describe('hardware data of a device', () => {
  const answer = (body: unknown) => {
    const request = vi.fn<typeof fetch>(() => Promise.resolve(new Response(JSON.stringify(body))));
    return { request, options: { fetch: request, getToken: () => Promise.resolve('token'), signal: new AbortController().signal } };
  };

  it('reads one device with GET', async () => {
    const { request, options } = answer({ hardwareInformation: { systemManagementBIOSVersion: 'N9AET93W (1.58 )' } });
    await expect(fetchBiosVersion('a/b', options)).resolves.toBe('N9AET93W (1.58 )');
    expect(request).toHaveBeenCalledWith('https://graph.microsoft.com/beta/deviceManagement/managedDevices/a%2Fb?$select=hardwareInformation', expect.objectContaining({ method: 'GET' }));
  });

  it('returns null if Intune has no value', async () => {
    await expect(fetchBiosVersion('a', answer({ hardwareInformation: null }).options)).resolves.toBeNull();
    await expect(fetchBiosVersion('a', answer({ hardwareInformation: { systemManagementBIOSVersion: null } }).options)).resolves.toBeNull();
  });

  it('reads the product name of an Apple device with the same request', async () => {
    const { request, options } = answer({ hardwareInformation: { productName: ' Mac15,3 ', model: 'MacBook Pro' } });
    await expect(fetchAppleHardware('a/b', options)).resolves.toEqual({ productName: 'Mac15,3' });
    expect(request).toHaveBeenCalledWith('https://graph.microsoft.com/beta/deviceManagement/managedDevices/a%2Fb?$select=hardwareInformation', expect.objectContaining({ method: 'GET' }));
  });

  it.each([[{}], [{ hardwareInformation: null }], [{ hardwareInformation: { productName: null } }], [{ hardwareInformation: { productName: 7 } }]])('reports no product name for %j', async (body) =>
    expect(fetchAppleHardware('a', answer(body).options)).resolves.toEqual({ productName: '' }),
  );
});
