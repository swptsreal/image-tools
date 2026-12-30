/** Lưu Gemini API key mã hoá bằng passphrase (PBKDF2 + AES-GCM). */

import { wt } from "../i18n/locale";
import type { GeminiConfig } from "./types";
import { DEFAULT_GEMINI_CONFIG } from "./types";

const DB_NAME = "it-agent";
const STORE = "kv";
const KEY = "gemini";
const ITERATIONS = 600_000;
const AUTO_LOCK_MS = 15 * 60 * 1000;

interface Stored {
  v: 1;
  salt: string;
  iv: string;
  ct: string;
}

let session: { config: GeminiConfig; key: CryptoKey; salt: string } | null = null;
let timer: number | null = null;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error(wt("agent.errors.idbOpen")));
  });
}

async function readStored(): Promise<Stored | null> {
  const db = await openDb();
  try {
    return await new Promise<Stored | null>((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const request = tx.objectStore(STORE).get(KEY);
      request.onsuccess = () => resolve((request.result as Stored | undefined) ?? null);
      request.onerror = () => reject(request.error ?? new Error(wt("agent.errors.idbRead")));
    });
  } finally {
    db.close();
  }
}

async function writeStored(value: Stored): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(value, KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error(wt("agent.errors.idbWrite")));
    });
  } finally {
    db.close();
  }
}

async function deleteStored(): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error(wt("agent.errors.idbDelete")));
    });
  } finally {
    db.close();
  }
}

function bytesToB64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function b64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function deriveKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: salt as unknown as BufferSource, iterations: ITERATIONS, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

async function encrypt(config: GeminiConfig, key: CryptoKey): Promise<Stored> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv as unknown as BufferSource },
    key,
    new TextEncoder().encode(JSON.stringify(config)),
  );
  return { v: 1, salt: "", iv: bytesToB64(iv), ct: bytesToB64(new Uint8Array(ct)) };
}

function scheduleLock(): void {
  if (timer !== null) window.clearTimeout(timer);
  timer = window.setTimeout(() => {
    session = null;
    timer = null;
  }, AUTO_LOCK_MS);
}

export async function hasStoredConfig(): Promise<boolean> {
  try {
    return (await readStored()) !== null;
  } catch {
    return false;
  }
}

export function isUnlocked(): boolean {
  return session !== null;
}

export function getConfig(): GeminiConfig | null {
  return session?.config ?? null;
}

export function touch(): void {
  if (session) scheduleLock();
}

export function lockConfig(): void {
  session = null;
  if (timer !== null) window.clearTimeout(timer);
  timer = null;
}

export async function saveConfig(config: GeminiConfig, passphrase: string): Promise<void> {
  if (!config.apiKey.trim()) throw new Error(wt("agent.errors.missingApiKey"));
  if (passphrase.length < 6) throw new Error(wt("agent.errors.passphraseTooShort"));
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await deriveKey(passphrase, salt);
  const parts = await encrypt(config, key);
  await writeStored({ ...parts, salt: bytesToB64(salt) });
  session = { config: { ...config }, key, salt: bytesToB64(salt) };
  scheduleLock();
}

export async function unlockConfig(passphrase: string): Promise<GeminiConfig> {
  const stored = await readStored();
  if (!stored) throw new Error(wt("agent.errors.noStoredKey"));
  const salt = b64ToBytes(stored.salt);
  const key = await deriveKey(passphrase, salt);
  try {
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: b64ToBytes(stored.iv) as unknown as BufferSource },
      key,
      b64ToBytes(stored.ct) as unknown as BufferSource,
    );
    const parsed = JSON.parse(new TextDecoder().decode(plain)) as GeminiConfig;
    const config: GeminiConfig = {
      ...DEFAULT_GEMINI_CONFIG,
      ...parsed,
      apiKey: String(parsed.apiKey ?? ""),
    };
    session = { config, key, salt: stored.salt };
    scheduleLock();
    return config;
  } catch {
    throw new Error(wt("agent.errors.wrongPassphrase"));
  }
}

/** Cập nhật cấu hình khi đang mở khoá (không hỏi lại passphrase). */
export async function updateConfig(config: GeminiConfig): Promise<void> {
  if (!session) throw new Error(wt("agent.errors.keyNotUnlocked"));
  const parts = await encrypt(config, session.key);
  await writeStored({ ...parts, salt: session.salt });
  session.config = { ...config };
  scheduleLock();
}

export async function clearConfig(): Promise<void> {
  await deleteStored();
  lockConfig();
}
