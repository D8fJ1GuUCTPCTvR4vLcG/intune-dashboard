import 'fake-indexeddb/auto';
import { expect, it } from 'vitest';
import { deleteSnapshots, loadSnapshots, saveSnapshot } from '../../src/data/history';
import { aggregate, type Snapshot } from '../../src/domain/snapshots';
import { trendPoints } from '../../src/domain/trend';
import { defaultState } from '../../src/domain/view';
import { device } from './fixtures';

const base = { company: 'A', manufacturer: 'B', featureVersion: 'C', build: 'D' };

it('keeps one snapshot per day and tenant, applies retention and deletes per tenant', async () => {
  const save = (tenantId: string, date: string, count: number) => saveSnapshot({ tenantId, date, rows: [{ ...base, level: 'current', count }] });
  await save('t1', '2025-01-01', 1);
  await save('t2', '2026-06-01', 1);
  await save('t1', '2026-06-01', 1);
  await save('t1', '2026-06-01', 2);
  expect((await loadSnapshots('t1')).map(({ date, rows }) => [date, rows[0]?.count])).toEqual([['2026-06-01', 2]]);
  await deleteSnapshots('t1');
  expect(await loadSnapshots('t1')).toEqual([]);
  expect(await loadSnapshots('t2')).toHaveLength(1);
});

it('counts unknown values of older snapshots in the same group as new ones, and changes nothing in the database', async () => {
  const german = { company: 'Unbekannt', manufacturer: 'Unbekannt', featureVersion: 'Unbekannt', build: 'Unbekannt' };
  const row = { level: 'unknown' as const, unsupported: 0, stale: 0 };
  const old: Snapshot = { tenantId: 'legacy', date: '2026-06-01', rows: [{ ...german, ...row, count: 4 }, { ...base, ...row, count: 1 }] };
  await saveSnapshot(old);
  const missing = device({ id: '1', company: '', manufacturer: '', featureVersion: '', build: '' });
  const real = device({ id: '2', company: 'Unbekannt' });
  await saveSnapshot({ tenantId: 'legacy', date: '2026-06-02', format: 2, rows: aggregate([missing, real]) });

  const stored = await loadSnapshots('legacy');
  const totals = (filter: object) => trendPoints(stored, { ...defaultState(), ...filter }).map(({ date, total }) => [date, total]);
  expect(totals({})).toEqual([['2026-06-01', 5], ['2026-06-02', 2]]);
  for (const key of ['company', 'manufacturer', 'version', 'build']) expect(totals({ [key]: [''] })).toEqual([['2026-06-01', 4], ['2026-06-02', 1]]);
  expect(totals({ company: ['Unbekannt'] })).toEqual([['2026-06-02', 1]]);

  const request = indexedDB.open('windows-dashboard', 1);
  const database = await new Promise<IDBDatabase>((resolve) => (request.onsuccess = () => resolve(request.result)));
  const read = database.transaction('snapshots').objectStore('snapshots').get(['legacy', '2026-06-01']);
  expect(await new Promise((resolve) => (read.onsuccess = () => resolve(read.result)))).toEqual(old);
  database.close();
});

it('reads history of the previous format without loss and shows missing metrics as missing', async () => {
  // Written with the database layout and the fields of the first release.
  const old: Snapshot = {
    tenantId: 'old',
    date: '2026-06-01',
    rows: [
      { ...base, level: 'current', count: 5 },
      { ...base, level: 'behind2', count: 3 },
      { ...base, level: 'unsupported', count: 2 },
    ],
  };
  const request = indexedDB.open('windows-dashboard', 1);
  const database = await new Promise<IDBDatabase>((resolve) => (request.onsuccess = () => resolve(request.result)));
  const transaction = database.transaction('snapshots', 'readwrite');
  transaction.objectStore('snapshots').put(old);
  await new Promise<void>((resolve) => (transaction.oncomplete = () => resolve()));
  database.close();

  const today = [device({ id: '1' }), device({ id: '2', patchLevel: 'behind3plus', supported: false, stale: true })];
  await saveSnapshot({ tenantId: 'old', date: '2026-06-02', rows: aggregate(today) });
  const stored = await loadSnapshots('old');
  expect(stored[0]).toEqual(old);
  expect(trendPoints(stored, defaultState())).toEqual([
    { date: '2026-06-01', total: 10, current: 5, behind1: 0, behind2: 3, behind3plus: null, unknown: 0, unsupported: 2, stale: null, legacy: true },
    { date: '2026-06-02', total: 2, current: 1, behind1: 0, behind2: 0, behind3plus: 1, unknown: 0, unsupported: 1, stale: 1, legacy: false },
  ]);
  expect(trendPoints(stored, { ...defaultState(), company: ['Contoso'] }).map((day) => day.date)).toEqual(['2026-06-02']);
});
