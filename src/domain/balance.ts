import { addCents } from "./money";
import type { Goal, Transaction } from "./types";

/**
 * Goal balance is the starting balance plus contributions minus withdrawals.
 * Income and expenses do not change a goal balance. Transactions for other goals are ignored.
 */
export function goalBalanceCents(goal: Goal, transactions: Transaction[]): number {
  const contributions = transactions
    .filter((item) => item.goalId === goal.id && item.type === "contribution")
    .map((item) => item.amountCents);
  const withdrawals = transactions
    .filter((item) => item.goalId === goal.id && item.type === "withdrawal")
    .map((item) => item.amountCents);
  return goal.startingBalanceCents + addCents(contributions) - addCents(withdrawals);
}

export function progressPercent(balanceCents: number, targetCents: number): number {
  if (targetCents <= 0) return 0;
  return Math.round((balanceCents / targetCents) * 100);
}
