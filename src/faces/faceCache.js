/**
 * Remembers the faces found in each photo (in this browser, with IndexedDB), so a second
 * scan only looks at new photos. Nothing leaves the device.
 */
const DB_NAME = 'memories-faces';
const STORE = 'photos';
const VERSION = 1;

let dbPromise = null;
function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, VERSION);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    }).catch(() => null);
  }
  return dbPromise;
}

const cacheKey = (photo) => `${photo.id}:${photo.rotate || 0}`;

/** @returns {Promise<Array|undefined>} the faces saved for this photo, or undefined if not scanned yet */
export async function readFaces(photo) {
  const db = await openDb();
  if (!db) return undefined;
  return new Promise((resolve) => {
    const request = db.transaction(STORE).objectStore(STORE).get(cacheKey(photo));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(undefined);
  });
}

export async function saveFaces(photo, faces) {
  const db = await openDb();
  if (!db) return;
  await new Promise((resolve) => {
    const transaction = db.transaction(STORE, 'readwrite');
    transaction.objectStore(STORE).put(faces, cacheKey(photo));
    transaction.oncomplete = resolve;
    transaction.onerror = resolve;
  });
}
