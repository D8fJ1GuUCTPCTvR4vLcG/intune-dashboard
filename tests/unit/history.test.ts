import 'fake-indexeddb/auto';
import { expect, it } from 'vitest';
import { deleteSnapshots, loadSnapshots, saveSnapshot } from '../../src/data/history';

it('keeps one snapshot per day and tenant, applies retention and deletes per tenant', async () => {
  const save = (tenantId: string, date: string, count: number) =>
    saveSnapshot({ tenantId, date, rows: [{ company: 'A', manufacturer: 'B', featureVersion: 'C', build: 'D', level: 'current', count }] });
  await save('t1', '2025-01-01', 1);
  await save('t2', '2026-06-01', 1);
  await save('t1', '2026-06-01', 1);
  await save('t1', '2026-06-01', 2);
  expect((await loadSnapshots('t1')).map(({ date, rows }) => [date, rows[0]?.count])).toEqual([['2026-06-01', 2]]);
  await deleteSnapshots('t1');
  expect(await loadSnapshots('t1')).toEqual([]);
  expect(await loadSnapshots('t2')).toHaveLength(1);
});
