/**
 * Shared IndexedDB helper for Phase C zero-upload in-browser conversion.
 * Stores BOTH the latest preview AND a persistent shelf of converted local books
 * so they appear immediately inside `/library/` under "My Local Books".
 */
const DB_NAME = "flipbook-local-preview-v2";
const STORE_NAME = "books";
const LATEST_KEY = "__latest__";

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveLocalPreview(payload) {
  const db = await openDb();
  const slug = payload?.slug || payload?.manifest?.slug || `local-${Date.now()}`;
  const record = { ...payload, slug, savedAt: new Date().toISOString() };
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    store.put(record, slug);
    store.put(slug, LATEST_KEY);
    tx.oncomplete = () => {
      db.close();
      resolve(slug);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function loadLocalPreview(slug = null) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const store = tx.objectStore(STORE_NAME);

    const readByKey = (key) => {
      const req = store.get(key);
      req.onsuccess = () => {
        db.close();
        resolve(req.result || null);
      };
      req.onerror = () => {
        db.close();
        reject(req.error);
      };
    };

    if (slug) {
      readByKey(slug);
      return;
    }

    const latestReq = store.get(LATEST_KEY);
    latestReq.onsuccess = () => {
      const latestSlug = latestReq.result;
      if (!latestSlug) {
        db.close();
        resolve(null);
        return;
      }
      readByKey(latestSlug);
    };
    latestReq.onerror = () => {
      db.close();
      reject(latestReq.error);
    };
  });
}

export async function listLocalBooks() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => {
      db.close();
      const rows = (req.result || []).filter((item) => item && typeof item === "object" && item.manifest);
      rows.sort((a, b) => String(b.savedAt || "").localeCompare(String(a.savedAt || "")));
      resolve(rows);
    };
    req.onerror = () => {
      db.close();
      reject(req.error);
    };
  });
}

export async function deleteLocalBook(slug) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    store.delete(slug);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}
