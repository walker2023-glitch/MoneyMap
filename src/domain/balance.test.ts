import { describe, expect, it } from "vitest";
import { goalBalanceCents, progressPercent } from "./balance";
import type { Goal, Transaction } from "./types";

const goal: Goal = {
  id: "goal-1",
  name: "Camera",
  description: "",
  goalType: "purchase",
  targetCents: 50000,
  targetDate: "2027-06-01",
  startingBalanceCents: 10000,
  cashBufferCents: 5000,
  priority: 1,
  status: "active",
  origin: "manual",
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
};

function transaction(partial: Partial<Transaction> & Pick<Transaction, "id" | "type" | "amountCents">): Transaction {
  return {
    date: "2026-12-01",
    category: "Savings",
    description: "",
    irregular: false,
    expected: true,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    goalId: goal.id,
    ...partial,
  };
}

describe("goal balance", () => {
  it("adds contributions and subtracts withdrawals from the starting balance", () => {
    const balance = goalBalanceCents(goal, [
      transaction({ id: "c", type: "contribution", amountCents: 2500 }),
      transaction({ id: "w", type: "withdrawal", amountCents: 400 }),
      transaction({ id: "i", type: "income", amountCents: 99999, goalId: undefined }),
      transaction({ id: "e", type: "expense", amountCents: 5000, goalId: undefined }),
      transaction({ id: "other", type: "contribution", amountCents: 8000, goalId: "someone-else" }),
    ]);
    expect(balance).toBe(12100);
  });

  it("can go below zero when withdrawals exceed the balance", () => {
    expect(goalBalanceCents(goal, [transaction({ id: "w", type: "withdrawal", amountCents: 15000 })])).toBe(-5000);
  });

  it("measures progress against the target", () => {
    expect(progressPercent(25000, 50000)).toBe(50);
    expect(progressPercent(0, 0)).toBe(0);
  });
});
