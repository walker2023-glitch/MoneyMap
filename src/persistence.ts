export type LocalState<TGoal, TTransaction> = {
  goals: TGoal[];
  transactions: TTransaction[];
};

const DB_NAME = "moneymap";
const DB_VERSION = 1;
const STORE = "state";
const KEY = "current";

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function loadLocalState<TGoal, TTransaction>(): Promise<LocalState<TGoal, TTransaction> | null> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = database.transaction(STORE, "readonly").objectStore(STORE).get(KEY);
    request.onsuccess = () => resolve((request.result as LocalState<TGoal, TTransaction> | undefined) ?? null);
    request.onerror = () => reject(request.error);
  });
}

export async function saveLocalState<TGoal, TTransaction>(state: LocalState<TGoal, TTransaction>): Promise<void> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE, "readwrite");
    transaction.objectStore(STORE).put(state, KEY);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
}