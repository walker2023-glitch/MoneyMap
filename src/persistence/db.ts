import type { AuditEvent, BudgetAssumption, ChatSession, Goal, Transaction } from "../domain/types";

export const DB_NAME = "moneymap";
export const DB_VERSION = 2;

export const STORE_NAMES = [
  "goals",
  "transactions",
  "assumptions",
  "chatSessions",
  "auditEvents",
  "meta",
] as const;

export type StoreName = (typeof STORE_NAMES)[number];

export type StoreRecord =
  | Goal
  | Transaction
  | BudgetAssumption
  | ChatSession
  | AuditEvent
  | { id: string; seeded?: boolean; seededAt?: string };

export class PersistenceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PersistenceError";
  }
}

const SYNC_SENTENCE = "Financial data is stored only on this device and does not sync across devices.";

export function describeStorageError(error: unknown): string {
  if (typeof indexedDB === "undefined") {
    return `IndexedDB is unavailable in this browser. MoneyMap cannot save goals, transactions, assumptions, chat, or audit history. ${SYNC_SENTENCE}`;
  }
  if (error instanceof PersistenceError) return `${error.message} ${SYNC_SENTENCE}`;
  const detail = error instanceof Error ? error.message : "Unknown storage error.";
  return `IndexedDB failed: ${detail} ${SYNC_SENTENCE}`;
}

let opening: Promise<IDBDatabase> | null = null;

export async function closeDatabase(): Promise<void> {
  const current = opening;
  opening = null;
  if (!current) return;
  try {
    const database = await current;
    database.close();
  } catch {
    // The open already failed. Nothing is left to close.
  }
}

export async function resetDatabaseConnection(): Promise<void> {
  await closeDatabase();
}

function requestFailed(error: DOMException | null, fallback: string): PersistenceError {
  return new PersistenceError(error?.message ? `${fallback} ${error.message}` : fallback);
}

export function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new PersistenceError("IndexedDB is unavailable in this browser."));
  }
  if (!opening) {
    opening = new Promise((resolve, reject) => {
      let request: IDBOpenDBRequest;
      try {
        request = indexedDB.open(DB_NAME, DB_VERSION);
      } catch (error) {
        opening = null;
        const message = error instanceof Error ? error.message : "unknown error";
        reject(new PersistenceError(`IndexedDB could not be opened. ${message}`));
        return;
      }
      request.onupgradeneeded = (event) => {
        const upgrade = event as IDBVersionChangeEvent;
        const database = request.result;
        if (upgrade.oldVersion < DB_VERSION) {
          for (const name of Array.from(database.objectStoreNames)) {
            database.deleteObjectStore(name);
          }
          for (const name of STORE_NAMES) {
            database.createObjectStore(name, { keyPath: "id" });
          }
        }
      };
      request.onsuccess = () => {
        const database = request.result;
        database.onversionchange = () => database.close();
        database.onclose = () => {
          if (opening) opening = null;
        };
        resolve(database);
      };
      request.onerror = () => {
        opening = null;
        reject(requestFailed(request.error, "IndexedDB failed to open."));
      };
      request.onblocked = () => {
        opening = null;
        reject(new PersistenceError("IndexedDB is blocked by another open tab."));
      };
    });
  }
  return opening;
}

export function runWrite(storeNames: StoreName[], work: (transaction: IDBTransaction) => void): Promise<void> {
  return openDatabase().then(
    (database) =>
      new Promise((resolve, reject) => {
        let transaction: IDBTransaction;
        try {
          transaction = database.transaction(storeNames, "readwrite");
        } catch (error) {
          const message = error instanceof Error ? error.message : "unknown error";
          reject(new PersistenceError(`IndexedDB write failed. ${message}`));
          return;
        }
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(requestFailed(transaction.error, "IndexedDB write failed."));
        transaction.onabort = () => reject(requestFailed(transaction.error, "IndexedDB write was aborted."));
        try {
          work(transaction);
        } catch (error) {
          try {
            transaction.abort();
          } catch {
            // The transaction may already be closing.
          }
          reject(error instanceof PersistenceError ? error : new PersistenceError("IndexedDB write failed."));
        }
      }),
  );
}
