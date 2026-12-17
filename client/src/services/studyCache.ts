import { parseSnapshot, type RecoveryCopy, type StudySnapshot } from './studyPersistence';

type RecordData = StudySnapshot & { userId: string; updatedAt: number; pending: boolean; baseRevision: number };
const storeName = 'copies';
let opening: Promise<IDBDatabase> | undefined;
function database() {
  if (!opening) {
    opening = new Promise<IDBDatabase>((resolve,reject) => {
      const request = indexedDB.open('neurostudy-backups', 1);
      request.onupgradeneeded = () => {
        const store = request.result.createObjectStore(storeName);
        store.createIndex('user', 'userId');
      };
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('Backup local bloqueado.'));
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); opening = undefined; };
        db.onclose = () => { opening = undefined; };
        resolve(db);
      };
    });
    opening.catch(() => { opening = undefined; });
  }
  return opening;
}

// Keep pending sessions separate. Replace only the last confirmed copy for this account.
export async function writeStudyCache(key: string, value: RecordData) {
  const db = await database();
  await new Promise<void>((resolve,reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    if (value.pending) store.put(value, key);
    else {
      const synced = 'synced:' + value.userId;
      const previous = store.get(synced);
      previous.onsuccess = () => {
        if (!previous.result || previous.result.baseRevision <= value.baseRevision) store.put(value, synced);
        store.delete(key);
      };
    }
  });
}

export async function readStudyCache(userId: string): Promise<RecoveryCopy[]> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const found: RecoveryCopy[] = [];
    const tx = db.transaction(storeName, 'readonly');
    const cursor = tx.objectStore(storeName).index('user').openCursor(userId);
    cursor.onsuccess = () => {
      const item = cursor.result;
      if (!item) return;
      const raw = item.value;
      try {
        if (raw.userId === userId) found.push({ ...parseSnapshot(raw), id: 'idb:' + item.primaryKey,
          updatedAt: raw.updatedAt, label: raw.pending ? 'Cópia local pendente' : 'Cópia local sincronizada' });
      } catch { /* Ignore only the corrupt entry. */ }
      item.continue();
    };
    tx.oncomplete = () => resolve(found.sort((a,b) => b.updatedAt - a.updatedAt));
    tx.onabort = () => reject(tx.error);
  });
}
