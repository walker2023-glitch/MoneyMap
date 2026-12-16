import { describe, expect, it } from "vitest";
import { SEED_ASSUMPTIONS, SEED_GOALS, SEED_TRANSACTIONS } from "../domain/seed";
import type { AuditEvent, BudgetAssumption, ChatSession, Goal, Transaction } from "../domain/types";
import { closeDatabase, describeStorageError, PersistenceError, resetDatabaseConnection } from "./db";
import { loadAll, loadOrSeed, saveAssumption, saveAuditEvent, saveChatSession, saveGoal, saveTransaction, seedIfEmpty } from "./repository";

const stamp = "2026-12-16T00:00:00.000Z";

const goal: Goal = {
  id: "goal-1",
  name: "Camera",
  description: "A used camera",
  goalType: "purchase",
  targetCents: 50000,
  targetDate: "2027-04-01",
  startingBalanceCents: 1000,
  cashBufferCents: 500,
  priority: 1,
  status: "active",
  origin: "manual",
  createdAt: stamp,
  updatedAt: stamp,
};

const transaction: Transaction = {
  id: "tx-1",
  type: "expense",
  amountCents: 2599,
  date: "2026-12-16",
  category: "Dining",
  description: "Lunch",
  irregular: false,
  expected: true,
  createdAt: stamp,
  updatedAt: stamp,
};

const assumption: BudgetAssumption = {
  id: "assumption-1",
  kind: "category-spending",
  label: "Dining",
  category: "Dining",
  monthlyAmountCents: 8000,
  notes: "Meals out",
  createdAt: stamp,
  updatedAt: stamp,
};

const session: ChatSession = {
  id: "chat-1",
  title: "Buy a computer",
  phase: "draft",
  provider: "demo-placeholder",
  questions: [],
  answers: {
    vagueGoal: "Buy a computer",
    useCase: "School",
    osOrModel: "Any",
    performanceNeeds: "Light",
    priceRange: "1000",
    desiredDate: "2027-05-01",
  },
  draft: null,
  approvedGoalId: null,
  messages: [{ id: "m1", role: "user", origin: "user", content: "Buy a computer", createdAt: stamp }],
  createdAt: stamp,
  updatedAt: stamp,
};

const auditEvent: AuditEvent = {
  id: "audit-1",
  action: "create",
  entityType: "goal",
  entityId: goal.id,
  summary: "Saved a goal.",
  createdAt: stamp,
  snapshot: { goalId: goal.id },
};

describe("IndexedDB persistence", () => {
  it("saves and loads every entity", async () => {
    await saveGoal(goal);
    await saveTransaction(transaction);
    await saveAssumption(assumption);
    await saveChatSession(session);
    await saveAuditEvent(auditEvent);
    const loaded = await loadAll();
    expect(loaded.goals).toEqual([goal]);
    expect(loaded.transactions).toEqual([transaction]);
    expect(loaded.assumptions).toEqual([assumption]);
    expect(loaded.chatSessions).toEqual([session]);
    expect(loaded.auditEvents).toEqual([auditEvent]);
  });

  it("keeps entities after the database connection closes", async () => {
    await saveGoal(goal);
    await saveTransaction(transaction);
    await saveAssumption(assumption);
    await saveChatSession(session);
    await saveAuditEvent(auditEvent);
    await closeDatabase();
    const loaded = await loadAll();
    expect(loaded.goals).toEqual([goal]);
    expect(loaded.transactions).toEqual([transaction]);
    expect(loaded.assumptions).toEqual([assumption]);
    expect(loaded.chatSessions).toEqual([session]);
    expect(loaded.auditEvents).toEqual([auditEvent]);
  });

  it("seeds an empty database once and does not duplicate rows", async () => {
    expect(await seedIfEmpty()).toEqual({ seeded: true });
    const first = await loadAll();
    expect(first.goals.map((item) => item.id).sort()).toEqual(SEED_GOALS.map((item) => item.id).sort());
    expect(first.transactions.map((item) => item.id).sort()).toEqual(SEED_TRANSACTIONS.map((item) => item.id).sort());
    expect(first.assumptions.map((item) => item.id).sort()).toEqual(SEED_ASSUMPTIONS.map((item) => item.id).sort());
    expect(first.chatSessions).toEqual([]);
    expect(first.auditEvents).toEqual([]);

    expect(await seedIfEmpty()).toEqual({ seeded: false });
    const second = await loadAll();
    expect(second.goals).toHaveLength(SEED_GOALS.length);
    expect(second.transactions).toHaveLength(SEED_TRANSACTIONS.length);
    expect(second.assumptions).toHaveLength(SEED_ASSUMPTIONS.length);

    await saveGoal(goal);
    expect(await seedIfEmpty()).toEqual({ seeded: false });
    expect((await loadAll()).goals).toHaveLength(SEED_GOALS.length + 1);
  });

  it("does not duplicate seed data when seeding runs concurrently", async () => {
    await Promise.all([seedIfEmpty(), seedIfEmpty()]);
    const loaded = await loadAll();
    expect(new Set(loaded.goals.map((item) => item.id)).size).toBe(SEED_GOALS.length);
    expect(loaded.goals).toHaveLength(SEED_GOALS.length);
  });

  it("loadOrSeed fills an empty database and reloads the same rows", async () => {
    const first = await loadOrSeed();
    await closeDatabase();
    const second = await loadOrSeed();
    expect(second.goals).toEqual(first.goals);
    expect(second.transactions).toEqual(first.transactions);
    expect(second.assumptions).toEqual(first.assumptions);
  });

  it("rejects money that is not integer cents", async () => {
    await expect(saveGoal({ ...goal, targetCents: 10.5 })).rejects.toBeInstanceOf(PersistenceError);
    expect((await loadAll()).goals).toEqual([]);
  });

  it("reports a clear error when IndexedDB is unavailable", async () => {
    await resetDatabaseConnection();
    const original = globalThis.indexedDB;
    Object.defineProperty(globalThis, "indexedDB", { value: undefined, configurable: true, writable: true });
    try {
      await expect(loadAll()).rejects.toThrow(/IndexedDB is unavailable/i);
      expect(describeStorageError(new PersistenceError("IndexedDB is unavailable in this browser."))).toMatch(/does not sync across devices/i);
      expect(describeStorageError(new Error("disk full"))).toMatch(/IndexedDB is unavailable/i);
    } finally {
      Object.defineProperty(globalThis, "indexedDB", { value: original, configurable: true, writable: true });
    }
  });

  it("reports a failed open attempt", async () => {
    await resetDatabaseConnection();
    const original = globalThis.indexedDB;
    const failing = {
      open() {
        const request = {
          error: { message: "permission denied" },
          onupgradeneeded: null as null | (() => void),
          onsuccess: null as null | (() => void),
          onerror: null as null | (() => void),
          onblocked: null as null | (() => void),
        };
        queueMicrotask(() => request.onerror?.());
        return request;
      },
    };
    Object.defineProperty(globalThis, "indexedDB", { value: failing, configurable: true, writable: true });
    try {
      await expect(loadAll()).rejects.toThrow(/permission denied/i);
      expect(describeStorageError(new PersistenceError("IndexedDB failed to open. permission denied"))).toMatch(/does not sync across devices/);
    } finally {
      Object.defineProperty(globalThis, "indexedDB", { value: original, configurable: true, writable: true });
    }
  });
});
