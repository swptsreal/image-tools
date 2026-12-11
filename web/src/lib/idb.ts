/** Lưu danh sách ảnh đang chỉnh sửa vào IndexedDB để F5 không mất. */

const DB_NAME = "image-tools";
const STORE = "pending";
const VERSION = 1;

let dbPromise: Promise<IDBDatabase> | null = null;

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

export interface StoredSnapshot {
  label: string;
  at: number;
  file: Blob;
  layersJson: string;
  groupsJson: string;
  activeLayerId: string | null;
}

export interface StoredFile {
  key: string;
  name: string;
  type: string;
  lastModified: number;
  size: number;
  blob: Blob;
  /** Ảnh gốc lúc thêm vào, giữ riêng để preset/cắt nhanh luôn dùng ảnh gốc. */
  original?: Blob;
  updatedAt?: number;
  layersJson?: string;
  groupsJson?: string;
  activeLayerId?: string | null;
  /** Snapshot undo/redo để F5 vẫn giữ lịch sử. */
  history?: StoredSnapshot[];
  historyCursor?: number;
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
