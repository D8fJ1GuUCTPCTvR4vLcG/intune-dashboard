import { readSnapshot, type Snapshot } from '../domain/snapshots';

/** Keeps the former name of the app, because browsers would otherwise lose their recorded history. */
const DATABASE = 'windows-dashboard';
const STORE = 'snapshots';
const RETENTION_DAYS = 400;

const settle = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB'));
  });

async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => Promise<T>): Promise<T> {
  const open = indexedDB.open(DATABASE, 1);
  open.onupgradeneeded = () => open.result.createObjectStore(STORE, { keyPath: ['tenantId', 'date'] });
  const database = await settle(open);
  try {
    return await run(database.transaction(STORE, mode).objectStore(STORE));
  } finally {
    database.close();
  }
}

const tenantRange = (tenantId: string, until = '9999-12-31') => IDBKeyRange.bound([tenantId, ''], [tenantId, until]);

/** Keeps the latest snapshot of each day and drops entries beyond the retention period. */
export async function saveSnapshot(snapshot: Snapshot): Promise<void> {
  const limit = new Date(Date.parse(snapshot.date) - RETENTION_DAYS * 86_400_000).toISOString().slice(0, 10);
  await withStore('readwrite', async (store) => {
    await settle(store.put(snapshot));
    await settle(store.delete(tenantRange(snapshot.tenantId, limit)));
  });
}

export const loadSnapshots = async (tenantId: string): Promise<Snapshot[]> =>
  (await withStore('readonly', (store) => settle(store.getAll(tenantRange(tenantId)) as IDBRequest<Snapshot[]>))).map(readSnapshot);

export const deleteSnapshots = (tenantId: string): Promise<void> =>
  withStore('readwrite', async (store) => {
    await settle(store.delete(tenantRange(tenantId)));
  });
