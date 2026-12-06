import { Product } from '../types';

const IDB_NAME = 'AlaaReklamCatalogDB';
const IDB_VERSION = 1;
const STORE_NAME = 'catalog';
const PRODUCTS_KEY = 'products_v1';

interface CachedCatalogRecord {
  key: string;
  products: Product[];
  updatedAt: number;
}

function openCatalogDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function loadProductsFromIdb(): Promise<{ products: Product[]; updatedAt: number } | null> {
  const db = await openCatalogDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(PRODUCTS_KEY);
      getReq.onsuccess = () => {
        const rec = getReq.result as CachedCatalogRecord | undefined;
        if (rec && Array.isArray(rec.products) && rec.products.length > 0) {
          resolve({ products: rec.products, updatedAt: Number(rec.updatedAt) || 0 });
        } else {
          resolve(null);
        }
      };
      getReq.onerror = () => resolve(null);
      tx.oncomplete = () => {
        try { db.close(); } catch {}
      };
    } catch {
      try { db.close(); } catch {}
      resolve(null);
    }
  });
}

export async function saveProductsToIdb(products: Product[]): Promise<void> {
  if (!Array.isArray(products) || products.length === 0) return;
  const db = await openCatalogDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const record: CachedCatalogRecord = {
        key: PRODUCTS_KEY,
        products,
        updatedAt: Date.now(),
      };
      store.put(record);
      tx.oncomplete = () => {
        try { db.close(); } catch {}
        resolve();
      };
      tx.onerror = () => {
        try { db.close(); } catch {}
        resolve();
      };
    } catch {
      try { db.close(); } catch {}
      resolve();
    }
  });
}
