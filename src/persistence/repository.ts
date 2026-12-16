import { isIntegerCents } from "../domain/money";
import { SEED_ASSUMPTIONS, SEED_GOALS, SEED_TRANSACTIONS } from "../domain/seed";
import {
  emptyAppData,
  isDatabaseEmpty,
  type AppData,
  type AuditEvent,
  type BudgetAssumption,
  type ChatSession,
  type Goal,
  type Transaction,
} from "../domain/types";
import { openDatabase, PersistenceError, runWrite, type StoreName, type StoreRecord } from "./db";

export type WriteOp =
  | { type: "put"; store: StoreName; value: StoreRecord }
  | { type: "delete"; store: StoreName; id: string };

let loadInFlight: Promise<AppData> | null = null;

function requireId(id: string, label: string): void {
  if (!id.trim()) throw new PersistenceError(`${label} id is required.`);
}

function requireCents(value: number, label: string): void {
  if (!isIntegerCents(value)) throw new PersistenceError(`${label} must be integer cents.`);
}

function assertRecord(store: StoreName, value: StoreRecord): void {
  requireId(value.id, store);
  if (store === "goals") {
    const goal = value as Goal;
    requireCents(goal.targetCents, "Target amount");
    requireCents(goal.startingBalanceCents, "Starting balance");
    requireCents(goal.cashBufferCents, "Cash buffer");
    if (!Number.isInteger(goal.priority)) throw new PersistenceError("Priority must be an integer.");
  }
  if (store === "transactions") {
    requireCents((value as Transaction).amountCents, "Transaction amount");
  }
  if (store === "assumptions") {
    requireCents((value as BudgetAssumption).monthlyAmountCents, "Assumption amount");
  }
  if (store === "auditEvents") {
    const event = value as AuditEvent;
    if (!event.action || !event.entityType || !event.entityId) {
      throw new PersistenceError("Audit events need an action, entity type, and entity id.");
    }
  }
  if (store === "chatSessions") {
    const session = value as ChatSession;
    if (!Array.isArray(session.messages) || !session.answers || !session.phase) {
      throw new PersistenceError("Chat session is missing messages, answers, or phase.");
    }
  }
}

function readStore<T>(database: IDBDatabase, store: StoreName): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(store, "readonly");
    const request = transaction.objectStore(store).getAll();
    request.onsuccess = () => resolve(request.result as T[]);
    request.onerror = () => reject(new PersistenceError(request.error?.message || `Could not read ${store}.`));
  });
}

export async function loadAll(): Promise<AppData> {
  const database = await openDatabase();
  const [goals, transactions, assumptions, chatSessions, auditEvents] = await Promise.all([
    readStore<Goal>(database, "goals"),
    readStore<Transaction>(database, "transactions"),
    readStore<BudgetAssumption>(database, "assumptions"),
    readStore<ChatSession>(database, "chatSessions"),
    readStore<AuditEvent>(database, "auditEvents"),
  ]);
  return { goals, transactions, assumptions, chatSessions, auditEvents };
}

export async function writeAtomically(operations: WriteOp[]): Promise<void> {
  if (operations.length === 0) return;
  for (const operation of operations) {
    if (operation.type === "put") assertRecord(operation.store, operation.value);
    else requireId(operation.id, operation.store);
  }
  const stores = [...new Set(operations.map((operation) => operation.store))];
  await runWrite(stores, (transaction) => {
    for (const operation of operations) {
      const store = transaction.objectStore(operation.store);
      if (operation.type === "put") store.put(cloneForStorage(operation.value));
      else store.delete(operation.id);
    }
  });
}

function cloneForStorage<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export async function saveGoal(goal: Goal): Promise<void> {
  await writeAtomically([{ type: "put", store: "goals", value: goal }]);
}

export async function saveTransaction(transaction: Transaction): Promise<void> {
  await writeAtomically([{ type: "put", store: "transactions", value: transaction }]);
}

export async function saveAssumption(assumption: BudgetAssumption): Promise<void> {
  await writeAtomically([{ type: "put", store: "assumptions", value: assumption }]);
}

export async function saveChatSession(session: ChatSession): Promise<void> {
  await writeAtomically([{ type: "put", store: "chatSessions", value: session }]);
}

export async function saveAuditEvent(event: AuditEvent): Promise<void> {
  await writeAtomically([{ type: "put", store: "auditEvents", value: event }]);
}

export async function seedIfEmpty(now = "2026-12-01T15:00:00.000Z"): Promise<{ seeded: boolean }> {
  const existing = await loadAll();
  if (!isDatabaseEmpty(existing)) return { seeded: false };
  await writeAtomically([
    ...SEED_GOALS.map((goal) => ({ type: "put" as const, store: "goals" as const, value: goal })),
    ...SEED_TRANSACTIONS.map((transaction) => ({ type: "put" as const, store: "transactions" as const, value: transaction })),
    ...SEED_ASSUMPTIONS.map((assumption) => ({ type: "put" as const, store: "assumptions" as const, value: assumption })),
    { type: "put", store: "meta", value: { id: "seed", seeded: true, seededAt: now } },
  ]);
  return { seeded: true };
}

export function loadOrSeed(): Promise<AppData> {
  if (!loadInFlight) {
    loadInFlight = (async () => {
      await seedIfEmpty();
      return loadAll();
    })().finally(() => {
      loadInFlight = null;
    });
  }
  return loadInFlight;
}

export { emptyAppData };
