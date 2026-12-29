import { describe, expect, it, vi } from 'vitest';
import { readBiosVersions } from '../../src/data/biosQueue';
import type { BiosReading } from '../../src/domain/bios';
import { fetchBiosVersion } from '../../src/graph/beta';
import { GraphError } from '../../src/graph/client';

const ids = (count: number) => Array.from({ length: count }, (_, index) => `device-${index}`);
const failure = (kind: GraphError['kind']) => new GraphError(kind, 500, 'test');

function setup(read: (id: string) => Promise<string | null>) {
  const readings = new Map<string, BiosReading>();
  const controller = new AbortController();
  const reader = vi.fn((id: string) => read(id));
  const onThrottle = vi.fn();
  return { readings, controller, reader, onThrottle, options: { read: reader, onReading: (id: string, reading: BiosReading) => readings.set(id, reading), signal: controller.signal, onThrottle } };
}

describe('readBiosVersions', () => {
  it('reads every device with limited concurrency', async () => {
    let running = 0;
    let highest = 0;
    const { readings, options } = setup(async (id) => {
      highest = Math.max(highest, (running += 1));
      await new Promise((resolve) => setTimeout(resolve));
      running -= 1;
      return id;
    });
    await readBiosVersions(ids(50), options);
    expect(readings.size).toBe(50);
    expect(readings.get('device-7')).toEqual({ version: 'device-7' });
    expect(highest).toBe(10);
  });

  it('continues after a failed device', async () => {
    const { readings, options } = setup((id) => (id === 'device-3' ? Promise.reject(failure('notFound')) : Promise.resolve(null)));
    await readBiosVersions(ids(20), options);
    expect(readings.get('device-3')).toBe('failed');
    expect(readings.get('device-19')).toEqual({ version: null });
  });

  it.each(['forbidden', 'unauthorized'] as const)('stops at once when access is %s', async (kind) => {
    const { reader, options } = setup(() => Promise.reject(failure(kind)));
    await expect(readBiosVersions(ids(500), options)).rejects.toMatchObject({ kind });
    expect(reader.mock.calls.length).toBeLessThanOrEqual(10);
  });

  it('stops when the service is not available', async () => {
    const { reader, options } = setup(() => Promise.reject(failure('server')));
    await expect(readBiosVersions(ids(500), options)).rejects.toMatchObject({ kind: 'server' });
    expect(reader.mock.calls.length).toBeLessThanOrEqual(20);
  });

  it('pauses all requests while the service throttles', async () => {
    const pause = vi.fn((milliseconds: number) => {
      vi.setSystemTime(Date.now() + milliseconds);
      return Promise.resolve();
    });
    vi.useFakeTimers({ toFake: ['Date'] });
    const { readings, options, onThrottle } = setup(() => Promise.resolve('1.0'));
    const read = (id: string, context: { onThrottle: (seconds: number) => void }) => {
      if (id === 'device-0') context.onThrottle(7);
      return options.read(id);
    };
    await readBiosVersions(ids(30), { ...options, read, sleep: pause });
    vi.useRealTimers();
    expect(onThrottle).toHaveBeenCalledWith(7);
    expect(pause).toHaveBeenCalledWith(7000, expect.any(AbortSignal));
    expect(readings.size).toBe(30);
  });

  it('starts no further request after cancellation', async () => {
    const { reader, controller, options } = setup(async (id) => {
      await Promise.resolve();
      if (id === 'device-12') controller.abort();
      return null;
    });
    await expect(readBiosVersions(ids(500), options)).rejects.toMatchObject({ name: 'AbortError' });
    expect(reader.mock.calls.length).toBeLessThan(40);
  });
});

describe('fetchBiosVersion', () => {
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
});
