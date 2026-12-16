// db.js — IndexedDB layer. Real persistent storage in the browser.

const DB_NAME = 'mbcrm2';
const DB_VERSION = 1;

export const COLLECTIONS = ['clients', 'contacts', 'suppliers', 'projects', 'visits', 'users'];

const STORE_DEFS = COLLECTIONS.map((name) => ({ name, keyPath: 'id' }))
  .concat([{ name: 'meta', keyPath: 'key' }]);

let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('IndexedDB is not available in this browser'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const def of STORE_DEFS) {
        if (!db.objectStoreNames.contains(def.name)) {
          db.createObjectStore(def.name, { keyPath: def.keyPath });
        }
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('The database is open in another tab'));
  });
  return dbPromise;
}

function wrap(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function storeOf(store, mode) {
  const db = await openDB();
  return db.transaction(store, mode).objectStore(store);
}

export const idb = {
  async getAll(store) { return wrap((await storeOf(store, 'readonly')).getAll()); },
  async get(store, key) { return wrap((await storeOf(store, 'readonly')).get(key)); },
  async put(store, record) { return wrap((await storeOf(store, 'readwrite')).put(record)); },
  async del(store, key) { return wrap((await storeOf(store, 'readwrite')).delete(key)); },
  async clear(store) { return wrap((await storeOf(store, 'readwrite')).clear()); },
  async bulkPut(store, records) {
    const db = await openDB();
    const tx = db.transaction(store, 'readwrite');
    const os = tx.objectStore(store);
    for (const rec of records) os.put(rec);
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve(records.length);
      tx.onerror = () => reject(tx.error);
    });
  },
  async count(store) { return wrap((await storeOf(store, 'readonly')).count()); },
  async metaGet(key, fallback = null) {
    const row = await wrap((await storeOf('meta', 'readonly')).get(key));
    return row ? row.value : fallback;
  },
  async metaSet(key, value) { return wrap((await storeOf('meta', 'readwrite')).put({ key, value })); },
};
