import { describe, expect, it } from "vitest";
import { SEED_ASSUMPTIONS, SEED_GOALS, SEED_TRANSACTIONS } from "./seed";
import { clampHistoryMonths, forecastGoal, summarizeCashFlow } from "./forecast";
import type { BudgetAssumption, Goal, Transaction } from "./types";

const asOf = "2026-12-16";

function goal(partial: Partial<Goal> = {}): Goal {
  return {
    id: "goal-test",
    name: "Test goal",
    description: "A test goal",
    goalType: "purchase",
    targetCents: 50000,
    targetDate: "2027-06-16",
    startingBalanceCents: 10000,
    cashBufferCents: 5000,
    priority: 1,
    status: "active",
    origin: "manual",
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...partial,
  };
}

function transaction(partial: Partial<Transaction> & Pick<Transaction, "id" | "type" | "amountCents" | "date">): Transaction {
  return {
    category: partial.type === "income" ? "Income" : "Dining",
    description: "",
    irregular: false,
    expected: true,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...partial,
  };
}

describe("forecast inputs and assumptions", () => {
  it("clamps the history window to 1–12 months and defaults to 3", () => {
    expect(clampHistoryMonths(undefined)).toBe(3);
    expect(clampHistoryMonths(Number.NaN)).toBe(3);
    expect(clampHistoryMonths(0)).toBe(1);
    expect(clampHistoryMonths(-4)).toBe(1);
    expect(clampHistoryMonths(1.9)).toBe(1);
    expect(clampHistoryMonths(12)).toBe(12);
    expect(clampHistoryMonths(18)).toBe(12);
  });

  it("blends assumptions with actuals and excludes irregular income that is not expected", () => {
    const result = forecastGoal({
      goal: SEED_GOALS[0],
      goals: SEED_GOALS,
      transactions: SEED_TRANSACTIONS,
      assumptions: SEED_ASSUMPTIONS,
      asOf,
    });
    expect(result.historyMonths).toBe(3);
    expect(result.dateRange).toEqual({ start: "2026-09-16", end: "2026-12-16" });
    expect(result.monthlyIncomeCents).toBe(280000);
    expect(result.monthlyExpenseCents).toBe(148800);
    expect(result.monthlySurplusCents).toBe(131200);
    expect(result.excludedIrregularIncomeCents).toBe(80000);
    expect(result.supportingTransactionIds).not.toContain("tx-gift");
    expect(result.supportingTransactionIds).toContain("tx-paycheck");
    expect(result.confidence).toBe("high");
    expect(result.insufficientData).toBe(false);
    expect(result.goalBalanceCents).toBe(92000);
    expect(result.remainingCents).toBe(88000);
    expect(result.bufferGapCents).toBe(0);
    expect(result.availableContributionCents).toBe(131200);
    expect(result.monthsToGoal).toBe(1);
    expect(result.forecastDate).toBe("2027-01-16");
    expect(result.requiredMonthlyCents).toBe(17600);
    expect(result.onTrack).toBe(true);
    expect(result.competingGoalNames).toEqual(["Summer trip"]);
    expect(result.assumptions.some((line) => /cash buffer/i.test(line))).toBe(true);
    expect(result.assumptions.some((line) => /irregular income of \$800\.00/i.test(line))).toBe(true);
    const dining = result.patterns.find((pattern) => pattern.category === "Dining");
    const groceries = result.patterns.find((pattern) => pattern.category === "Groceries");
    expect(dining).toMatchObject({ kind: "overspending", actualMonthlyCents: 8933, differenceCents: 3933 });
    expect(groceries).toMatchObject({ kind: "underspending", actualMonthlyCents: 26667, differenceCents: -18333 });
  });

  it("deducts an unfunded cash buffer before available contributions", () => {
    const assumptions: BudgetAssumption[] = [
      { id: "pay", kind: "income", label: "Pay", category: "Income", monthlyAmountCents: 20000, notes: "", createdAt: "", updatedAt: "" },
      { id: "rent", kind: "recurring-expense", label: "Rent", category: "Housing", monthlyAmountCents: 12000, notes: "", createdAt: "", updatedAt: "" },
    ];
    const funded = forecastGoal({
      goal: goal({ startingBalanceCents: 10000, cashBufferCents: 15000, targetCents: 50000 }),
      transactions: [],
      assumptions,
      asOf,
    });
    expect(funded.monthlySurplusCents).toBe(8000);
    expect(funded.bufferGapCents).toBe(5000);
    expect(funded.availableContributionCents).toBe(3000);
    expect(funded.goalBalanceCents).toBe(10000);
    expect(funded.remainingCents).toBe(40000);

    const reserved = forecastGoal({
      goal: goal({ startingBalanceCents: 0, cashBufferCents: 25000, targetCents: 50000 }),
      transactions: [],
      assumptions,
      asOf,
    });
    expect(reserved.availableContributionCents).toBe(0);
    expect(reserved.warning).toMatch(/cash buffer/i);
  });

  it("counts irregular income only when it is marked expected", () => {
    const assumptions: BudgetAssumption[] = [
      { id: "rent", kind: "recurring-expense", label: "Rent", category: "Housing", monthlyAmountCents: 10000, notes: "", createdAt: "", updatedAt: "" },
    ];
    const base = [
      transaction({ id: "gift", type: "income", amountCents: 30000, date: "2026-11-01", irregular: true, expected: false }),
    ];
    const excluded = summarizeCashFlow({ transactions: base, assumptions, asOf, historyMonths: 3 });
    const included = summarizeCashFlow({
      transactions: [{ ...base[0], expected: true }],
      assumptions,
      asOf,
      historyMonths: 3,
    });
    expect(excluded.monthlyIncomeCents).toBe(0);
    expect(excluded.excludedIrregularIncomeCents).toBe(30000);
    expect(included.monthlyIncomeCents).toBe(Math.round(30000 / 3));
    expect(included.supportingTransactionIds).toContain("gift");
  });

  it("uses the selected history window and warns when data is insufficient", () => {
    const old = transaction({ id: "old", type: "income", amountCents: 90000, date: "2026-08-01" });
    const recent = transaction({ id: "recent", type: "income", amountCents: 30000, date: "2026-12-01" });
    const shortWindow = summarizeCashFlow({ transactions: [old, recent], assumptions: [], asOf, historyMonths: 3 });
    const longWindow = summarizeCashFlow({ transactions: [old, recent], assumptions: [], asOf, historyMonths: 6 });
    expect(shortWindow.supportingTransactionIds).toEqual(["recent"]);
    expect(longWindow.supportingTransactionIds).toEqual(["old", "recent"]);
    expect(shortWindow.dateRange.start).toBe("2026-09-16");
    expect(longWindow.dateRange.start).toBe("2026-06-16");

    const empty = forecastGoal({ goal: goal(), transactions: [], assumptions: [], asOf });
    expect(empty.insufficientData).toBe(true);
    expect(empty.confidence).toBe("low");
    expect(empty.warning).toMatch(/best-effort/i);
    expect(empty.monthlySurplusCents).toBe(0);
    expect(empty.forecastDate).toBeNull();
    expect(empty.remainingCents).toBe(40000);
  });
});
