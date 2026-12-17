/**
 * Lưu danh sách ảnh đang chỉnh sửa vào IndexedDB (`image-tools`, v1) và
 * kho blob dedupe vào DB riêng (`image-tools-blobs`, v1) để giữ tương thích
 * ngược hoàn toàn với các client/script cũ mở `image-tools` v1.
 */

const DB_NAME = "image-tools";
const STORE = "pending";
const VERSION = 1;

const BLOB_DB_NAME = "image-tools-blobs";
const BLOB_STORE = "blobs";
const BLOB_VERSION = 1;

let dbPromise: Promise<IDBDatabase> | null = null;
let blobDbPromise: Promise<IDBDatabase> | null = null;

function db(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, VERSION);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(STORE)) {
          database.createObjectStore(STORE, { keyPath: "key" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  return dbPromise;
}

function blobDb(): Promise<IDBDatabase> {
  if (!blobDbPromise) {
    blobDbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(BLOB_DB_NAME, BLOB_VERSION);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(BLOB_STORE)) {
          database.createObjectStore(BLOB_STORE, { keyPath: "hash" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  return blobDbPromise;
}

export interface StoredBlob {
  hash: string;
  blob: Blob;
  size: number;
  type: string;
  updatedAt: number;
}

export interface StoredSnapshot {
  label: string;
  at: number;
  /** Bản cũ lưu blob trực tiếp; bản mới dùng fileHash để dedupe. */
  file?: Blob;
  fileHash?: string;
  fileType?: string;
  layersJson: string;
  groupsJson: string;
  activeLayerId: string | null;
  /** v2.5: snapshot nhiều trang (blob-ref đã externalize). */
  pagesJson?: string;
  activePageId?: string;
}

export interface StoredFile {
  key: string;
  name: string;
  type: string;
  lastModified: number;
  size: number;
  /** Bản cũ lưu blob trực tiếp; bản mới dùng blobHash để dedupe. */
  blob?: Blob;
  blobHash?: string;
  /** Ảnh gốc lúc thêm vào, giữ riêng để preset/cắt nhanh luôn dùng ảnh gốc. */
  original?: Blob;
  originalHash?: string;
  originalType?: string;
  updatedAt?: number;
  layersJson?: string;
  groupsJson?: string;
  activeLayerId?: string | null;
  /** Snapshot undo/redo để F5 vẫn giữ lịch sử. */
  history?: StoredSnapshot[];
  historyCursor?: number;
  /** v2.5: danh sách trang (khi docVersion 2 / nhiều trang). */
  pagesJson?: string;
  activePageId?: string;
  docVersion?: number;
  title?: string;
  isDesign?: boolean;
}

export async function putFile(record: StoredFile): Promise<void> {
  const database = await db();
  await new Promise<void>((resolve, reject) => {
    const tx = database.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export async function deleteFile(key: string): Promise<void> {
  const database = await db();
  await new Promise<void>((resolve, reject) => {
    const tx = database.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function allFiles(): Promise<StoredFile[]> {
  const database = await db();
  return new Promise((resolve, reject) => {
    const tx = database.transaction(STORE, "readonly");
    const request = tx.objectStore(STORE).getAll();
    request.onsuccess = () => resolve((request.result as StoredFile[]) ?? []);
    request.onerror = () => reject(request.error);
  });
}

export async function putBlob(record: StoredBlob): Promise<void> {
  const database = await blobDb();
  await new Promise<void>((resolve, reject) => {
    const tx = database.transaction(BLOB_STORE, "readwrite");
    tx.objectStore(BLOB_STORE).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export async function getBlob(hash: string): Promise<StoredBlob | undefined> {
  const database = await blobDb();
  return new Promise((resolve, reject) => {
    const tx = database.transaction(BLOB_STORE, "readonly");
    const request = tx.objectStore(BLOB_STORE).get(hash);
    request.onsuccess = () => resolve(request.result as StoredBlob | undefined);
    request.onerror = () => reject(request.error);
  });
}

export async function hasBlob(hash: string): Promise<boolean> {
  const database = await blobDb();
  return new Promise((resolve, reject) => {
    const tx = database.transaction(BLOB_STORE, "readonly");
    const request = tx.objectStore(BLOB_STORE).count(hash);
    request.onsuccess = () => resolve((request.result ?? 0) > 0);
    request.onerror = () => reject(request.error);
  });
}

export async function allBlobKeys(): Promise<string[]> {
  const database = await blobDb();
  return new Promise((resolve, reject) => {
    const tx = database.transaction(BLOB_STORE, "readonly");
    const request = tx.objectStore(BLOB_STORE).getAllKeys();
    request.onsuccess = () => resolve((request.result as string[]) ?? []);
    request.onerror = () => reject(request.error);
  });
}

export async function deleteBlobs(hashes: string[]): Promise<void> {
  if (hashes.length === 0) return;
  const database = await blobDb();
  await new Promise<void>((resolve, reject) => {
    const tx = database.transaction(BLOB_STORE, "readwrite");
    const store = tx.objectStore(BLOB_STORE);
    for (const hash of hashes) store.delete(hash);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
