export interface OfflineChapterPayload {
  key?: string;
  bookId: string;
  chapterIndex: number;
  titleEn: string;
  titleMy: string | null;
  htmlMy: string | null;
  htmlEn: string | null;
  recapMy: string | null;
  takeaways: string[];
  status: string;
  byteSize: number;
  lastAccessedAt: number;
}

interface OfflineAssetRecord {
  key: string;
  bookId: string;
  filename: string;
  blob: Blob;
  byteSize: number;
  lastAccessedAt: number;
}

const DB_NAME = "saroak-v3-offline";
const DB_VERSION = 1;
const STORE_CHAPTERS = "chapters";
const STORE_ASSETS = "assets";
const MAX_CHAPTERS = 50;
const MAX_TOTAL_BYTES = 100 * 1024 * 1024;

function chapterKey(bookId: string, chapterIndex: number): string {
  return `${bookId}:${chapterIndex}`;
}

function assetKey(bookId: string, filename: string): string {
  return `${bookId}:${filename}`;
}

function openOfflineDb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_CHAPTERS)) {
          const chStore = db.createObjectStore(STORE_CHAPTERS, { keyPath: "key" });
          chStore.createIndex("by_accessed", "lastAccessedAt");
        }
        if (!db.objectStoreNames.contains(STORE_ASSETS)) {
          const assetStore = db.createObjectStore(STORE_ASSETS, { keyPath: "key" });
          assetStore.createIndex("by_accessed", "lastAccessedAt");
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function idbReq<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function enforceLruBudget(db: IDBDatabase): Promise<void> {
  try {
    const tx = db.transaction([STORE_CHAPTERS, STORE_ASSETS], "readwrite");
    const chStore = tx.objectStore(STORE_CHAPTERS);
    const asStore = tx.objectStore(STORE_ASSETS);

    const chapters = (await idbReq(chStore.getAll())) as OfflineChapterPayload[];
    const assets = (await idbReq(asStore.getAll())) as OfflineAssetRecord[];

    chapters.sort((a, b) => a.lastAccessedAt - b.lastAccessedAt);
    while (chapters.length > MAX_CHAPTERS) {
      const oldest = chapters.shift();
      if (oldest?.key) {
        chStore.delete(oldest.key);
      }
    }

    let totalBytes =
      chapters.reduce((sum, c) => sum + (c.byteSize || 0), 0) +
      assets.reduce((sum, a) => sum + (a.byteSize || 0), 0);

    if (totalBytes > MAX_TOTAL_BYTES) {
      assets.sort((a, b) => a.lastAccessedAt - b.lastAccessedAt);
      while (totalBytes > MAX_TOTAL_BYTES && assets.length > 0) {
        const oldestAsset = assets.shift();
        if (oldestAsset) {
          asStore.delete(oldestAsset.key);
          totalBytes -= oldestAsset.byteSize || 0;
        }
      }
      while (totalBytes > MAX_TOTAL_BYTES && chapters.length > 1) {
        const oldestChapter = chapters.shift();
        if (oldestChapter?.key) {
          chStore.delete(oldestChapter.key);
          totalBytes -= oldestChapter.byteSize || 0;
        }
      }
    }
  } catch {
    // Non-fatal eviction failure
  }
}

export async function saveChapterOffline(
  payload: Omit<OfflineChapterPayload, "key" | "byteSize" | "lastAccessedAt">
): Promise<boolean> {
  const db = await openOfflineDb();
  if (!db) return false;
  try {
    const key = chapterKey(payload.bookId, payload.chapterIndex);
    const byteSize =
      (payload.htmlMy?.length ?? 0) * 2 +
      (payload.htmlEn?.length ?? 0) * 2 +
      (payload.recapMy?.length ?? 0) * 2 +
      1024;
    const record: OfflineChapterPayload = {
      ...payload,
      key,
      byteSize,
      lastAccessedAt: Date.now(),
    };
    const tx = db.transaction(STORE_CHAPTERS, "readwrite");
    await idbReq(tx.objectStore(STORE_CHAPTERS).put(record));
    await enforceLruBudget(db);
    db.close();
    return true;
  } catch {
    db.close();
    return false;
  }
}

export async function loadChapterOffline(
  bookId: string,
  chapterIndex: number
): Promise<OfflineChapterPayload | null> {
  const db = await openOfflineDb();
  if (!db) return null;
  try {
    const key = chapterKey(bookId, chapterIndex);
    const tx = db.transaction(STORE_CHAPTERS, "readwrite");
    const store = tx.objectStore(STORE_CHAPTERS);
    const record = (await idbReq(store.get(key))) as OfflineChapterPayload | undefined;
    if (!record) {
      db.close();
      return null;
    }
    record.lastAccessedAt = Date.now();
    store.put(record);
    db.close();
    return record;
  } catch {
    db.close();
    return null;
  }
}

export async function saveAssetOffline(
  bookId: string,
  filename: string,
  blob: Blob
): Promise<void> {
  const db = await openOfflineDb();
  if (!db) return;
  try {
    const tx = db.transaction(STORE_ASSETS, "readwrite");
    const record: OfflineAssetRecord = {
      key: assetKey(bookId, filename),
      bookId,
      filename,
      blob,
      byteSize: blob.size,
      lastAccessedAt: Date.now(),
    };
    await idbReq(tx.objectStore(STORE_ASSETS).put(record));
    await enforceLruBudget(db);
  } catch {
    // ignore
  } finally {
    db.close();
  }
}

export async function loadAssetOffline(
  bookId: string,
  filename: string
): Promise<Blob | null> {
  const db = await openOfflineDb();
  if (!db) return null;
  try {
    const tx = db.transaction(STORE_ASSETS, "readwrite");
    const store = tx.objectStore(STORE_ASSETS);
    const rec = (await idbReq(
      store.get(assetKey(bookId, filename))
    )) as OfflineAssetRecord | undefined;
    if (!rec) {
      db.close();
      return null;
    }
    rec.lastAccessedAt = Date.now();
    store.put(rec);
    db.close();
    return rec.blob;
  } catch {
    db.close();
    return null;
  }
}

export async function deleteAssetOffline(
  bookId: string,
  filename: string
): Promise<void> {
  const db = await openOfflineDb();
  if (!db) return;
  try {
    const tx = db.transaction(STORE_ASSETS, "readwrite");
    await idbReq(tx.objectStore(STORE_ASSETS).delete(assetKey(bookId, filename)));
  } catch {
    // ignore
  } finally {
    db.close();
  }
}

function isValidImageBlob(blob: Blob | null | undefined): blob is Blob {
  return Boolean(
    blob &&
      blob.size > 0 &&
      blob.type &&
      blob.type.toLowerCase().startsWith("image/")
  );
}

export async function resolveOfflineImageUrl(
  bookId: string,
  assetPath: string
): Promise<{ src: string; revoke?: () => void }> {
  const cleanPath = assetPath.split("?")[0]?.split("#")[0] ?? assetPath;
  const filename = cleanPath.split("/").pop();
  if (!filename || typeof window === "undefined") {
    return { src: assetPath };
  }

  try {
    const cachedBlob = await loadAssetOffline(bookId, filename);
    if (isValidImageBlob(cachedBlob)) {
      const objectUrl = URL.createObjectURL(cachedBlob);
      return {
        src: objectUrl,
        revoke: () => URL.revokeObjectURL(objectUrl),
      };
    }
    if (cachedBlob) {
      await deleteAssetOffline(bookId, filename);
    }
  } catch {
    // fall back to network asset URL
  }

  return { src: assetPath };
}

export function hydrateOfflineImages(
  containerEl: HTMLElement | null,
  bookId: string
): () => void {
  if (!containerEl || typeof window === "undefined") return () => {};
  const imgs = Array.from(
    containerEl.querySelectorAll<HTMLImageElement>("img[data-asset-src]")
  );

  let disposed = false;
  const createdUrls: string[] = [];

  void (async () => {
    for (const img of imgs) {
      if (disposed) break;
      const assetPath = img.getAttribute("data-asset-src");
      if (!assetPath) continue;
      const filename = assetPath.split("/").pop();
      if (!filename) continue;

      img.loading = "lazy";
      img.decoding = "async";

      try {
        const cachedBlob = await loadAssetOffline(bookId, filename);
        if (disposed) break;
        if (isValidImageBlob(cachedBlob)) {
          const objectUrl = URL.createObjectURL(cachedBlob);
          createdUrls.push(objectUrl);
          img.src = objectUrl;
          continue;
        }
        if (cachedBlob) {
          await deleteAssetOffline(bookId, filename);
        }

        if (navigator.onLine) {
          if (!img.getAttribute("src")) {
            img.src = assetPath;
          }
          const resp = await fetch(assetPath, { credentials: "same-origin" });
          if (disposed) break;
          const contentType = (resp.headers.get("content-type") ?? "").toLowerCase();
          if (resp.ok && contentType.startsWith("image/")) {
            const blob = await resp.blob();
            if (!disposed && blob.size > 0) {
              await saveAssetOffline(bookId, filename, blob);
            }
          }
        }
      } catch {
        if (!disposed && !img.getAttribute("src")) {
          img.src = assetPath;
        }
      }
    }
  })();

  return () => {
    disposed = true;
    for (const url of createdUrls) {
      URL.revokeObjectURL(url);
    }
  };
}

export async function clearAllOfflineData(): Promise<void> {
  if (typeof window === "undefined") return;

  try {
    await new Promise<void>((resolve) => {
      if (!("indexedDB" in window)) {
        resolve();
        return;
      }
      const req = window.indexedDB.deleteDatabase(DB_NAME);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      req.onblocked = () => resolve();
      setTimeout(resolve, 600);
    });
  } catch {
    // ignore
  }

  try {
    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      const target = navigator.serviceWorker.controller ?? reg?.active;
      if (target) {
        await new Promise<void>((resolve) => {
          const channel = new MessageChannel();
          channel.port1.onmessage = () => resolve();
          target.postMessage({ type: "CLEAR_USER_CACHE" }, [channel.port2]);
          setTimeout(resolve, 500);
        });
      }
    }
  } catch {
    // ignore
  }

  try {
    if ("caches" in window) {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((k) => window.caches.delete(k)));
    }
  } catch {
    // ignore
  }
}
