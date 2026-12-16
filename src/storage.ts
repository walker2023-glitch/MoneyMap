export type StoredGoal = {
  id: string;
  name: string;
  targetCents: number;
  savedCents: number;
  targetDate: string;
  bufferCents: number;
  status: "active" | "complete";
};

export type StoredTransaction = {
  id: string;
  type: "income" | "expense" | "contribution" | "withdrawal";
  amountCents: number;
  category: string;
  date: string;
  description: string;
  goalId?: string;
};

const DB_NAME = "moneymap";
const DB_VERSION = 1;
const GOALS_STORE = "goals";
const TRANSACTIONS_STORE = "transactions";

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(GOALS_STORE)) database.createObjectStore(GOALS_STORE, { keyPath: "id" });
      if (!database.objectStoreNames.contains(TRANSACTIONS_STORE)) database.createObjectStore(TRANSACTIONS_STORE, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function loadGoals(): Promise<StoredGoal[]> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = database.transaction(GOALS_STORE, "readonly").objectStore(GOALS_STORE).getAll();
    request.onsuccess = () => resolve(request.result as StoredGoal[]);
    request.onerror = () => reject(request.error);
  });
}

export async function saveGoals(goals: StoredGoal[]): Promise<void> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(GOALS_STORE, "readwrite");
    const store = transaction.objectStore(GOALS_STORE);
    store.clear();
    goals.forEach((goal) => store.put(goal));
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
}

export async function loadTransactions(): Promise<StoredTransaction[]> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = database.transaction(TRANSACTIONS_STORE, "readonly").objectStore(TRANSACTIONS_STORE).getAll();
    request.onsuccess = () => resolve(request.result as StoredTransaction[]);
    request.onerror = () => reject(request.error);
  });
}

export async function saveTransactions(transactions: StoredTransaction[]): Promise<void> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(TRANSACTIONS_STORE, "readwrite");
    const store = transaction.objectStore(TRANSACTIONS_STORE);
    store.clear();
    transactions.forEach((item) => store.put(item));
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
}