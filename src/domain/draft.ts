import { isISODate } from "./dates";
import type { AssumptionKind, GoalDraft, GoalType, Transaction } from "./types";

const GOAL_TYPES: GoalType[] = ["purchase", "travel", "emergency", "debt", "other"];

export class DraftValidationError extends Error {
  readonly errors: string[];

  constructor(errors: string[]) {
    super(errors.join(" "));
    this.name = "DraftValidationError";
    this.errors = errors;
  }
}

export function validateGoalDraft(draft: GoalDraft): string[] {
  const errors: string[] = [];
  if (!draft.name.trim()) errors.push("Goal name is required.");
  if (!draft.description.trim()) errors.push("Description is required.");
  if (!GOAL_TYPES.includes(draft.goalType)) errors.push("Goal type is required.");
  if (!Number.isInteger(draft.targetCents) || draft.targetCents <= 0) {
    errors.push("Target amount must be a positive amount in cents.");
  }
  if (!isISODate(draft.targetDate)) errors.push("Target date is required.");
  if (!Number.isInteger(draft.startingBalanceCents) || draft.startingBalanceCents < 0) {
    errors.push("Starting balance must be zero or a positive amount in cents.");
  }
  if (!Number.isInteger(draft.cashBufferCents) || draft.cashBufferCents < 0) {
    errors.push("Cash buffer must be zero or a positive amount in cents.");
  }
  if (!Number.isInteger(draft.priority) || draft.priority < 1) errors.push("Priority must be 1 or higher.");
  if (draft.assumptions.length === 0 || draft.assumptions.some((item) => !item.trim())) {
    errors.push("At least one assumption is required.");
  }
  if (draft.status !== "draft" || (draft.source !== "demo-adapter" && draft.source !== "gemini")) {
    errors.push("Only a coach draft can be reviewed for approval.");
  }
  return errors;
}

export type GoalInput = {
  name: string;
  description: string;
  goalType: GoalType;
  targetCents: number;
  targetDate: string;
  startingBalanceCents: number;
  cashBufferCents: number;
  priority: number;
};

export function validateGoalInput(input: GoalInput): string[] {
  const errors: string[] = [];
  if (!input.name.trim()) errors.push("Goal name is required.");
  if (!GOAL_TYPES.includes(input.goalType)) errors.push("Goal type is required.");
  if (!Number.isInteger(input.targetCents) || input.targetCents <= 0) {
    errors.push("Target amount must be a positive amount in cents.");
  }
  if (!isISODate(input.targetDate)) errors.push("Target date is required.");
  if (!Number.isInteger(input.startingBalanceCents) || input.startingBalanceCents < 0) {
    errors.push("Starting balance must be zero or a positive amount in cents.");
  }
  if (!Number.isInteger(input.cashBufferCents) || input.cashBufferCents < 0) {
    errors.push("Cash buffer must be zero or a positive amount in cents.");
  }
  if (!Number.isInteger(input.priority) || input.priority < 1) errors.push("Priority must be 1 or higher.");
  return errors;
}

export type AssumptionInput = {
  kind: AssumptionKind;
  label: string;
  category: string;
  monthlyAmountCents: number;
  notes: string;
};

export function validateAssumption(input: AssumptionInput): string[] {
  const errors: string[] = [];
  if (!["income", "category-spending", "recurring-expense"].includes(input.kind)) errors.push("Assumption type is required.");
  if (!input.label.trim()) errors.push("Assumption name is required.");
  if (!input.category.trim()) errors.push("Category is required.");
  if (!Number.isInteger(input.monthlyAmountCents) || input.monthlyAmountCents < 0) {
    errors.push("Monthly amount must be zero or a positive amount in cents.");
  }
  return errors;
}

export function validateTransaction(input: Pick<Transaction, "type" | "amountCents" | "date" | "category" | "goalId">): string[] {
  const errors: string[] = [];
  if (!Number.isInteger(input.amountCents) || input.amountCents <= 0) {
    errors.push("Amount must be a positive amount in cents.");
  }
  if (!["income", "expense", "contribution", "withdrawal"].includes(input.type)) {
    errors.push("Transaction type is required.");
  }
  if (!isISODate(input.date)) errors.push("Date is required.");
  if ((input.type === "income" || input.type === "expense") && !input.category.trim()) {
    errors.push("Category is required for income and expenses.");
  }
  if ((input.type === "contribution" || input.type === "withdrawal") && !input.goalId) {
    errors.push("Contributions and withdrawals must be tied to a goal.");
  }
  return errors;
}
