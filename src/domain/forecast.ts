import { goalBalanceCents } from "./balance";
import { addMonths, isISODate, monthsBetween } from "./dates";
import { addCents, formatCents } from "./money";
import type { BudgetAssumption, Goal, Transaction } from "./types";

export type Confidence = "low" | "medium" | "high";

export type DateRange = { start: string; end: string };

export type SpendingPattern = {
  category: string;
  assumptionMonthlyCents: number;
  actualMonthlyCents: number;
  differenceCents: number;
  recordedCount: number;
  kind: "overspending" | "underspending" | "on-plan" | "no-activity";
};

export type CashFlowSummary = {
  monthlyIncomeCents: number;
  monthlyExpenseCents: number;
  monthlySurplusCents: number;
  confidence: Confidence;
  warning: string | null;
  assumptions: string[];
  dateRange: DateRange;
  historyMonths: number;
  patterns: SpendingPattern[];
  insufficientData: boolean;
  excludedIrregularIncomeCents: number;
  supportingTransactionIds: string[];
};

export type ForecastResult = CashFlowSummary & {
  goalBalanceCents: number;
  /** Monthly surplus after the unfunded cash buffer is reserved. */
  availableContributionCents: number;
  bufferGapCents: number;
  remainingCents: number;
  requiredMonthlyCents: number;
  forecastDate: string | null;
  monthsToGoal: number | null;
  onTrack: boolean;
  competingGoalNames: string[];
  targetCents: number;
};

export function clampHistoryMonths(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) return 3;
  return Math.min(12, Math.max(1, Math.trunc(value)));
}

type BlendSource = "assumption" | "actual" | "both" | "none";

type Blend = {
  cents: number;
  source: BlendSource;
  assumptionCents: number | null;
  actualCents: number | null;
};

function sumOrNull(values: number[]): number | null {
  if (values.length === 0) return null;
  return addCents(values);
}

function blendMonthly(assumptionCents: number | null, actualCents: number | null): Blend {
  if (assumptionCents !== null && actualCents !== null) {
    return {
      cents: Math.round((assumptionCents + actualCents) / 2),
      source: "both",
      assumptionCents,
      actualCents,
    };
  }
  if (assumptionCents !== null) {
    return { cents: assumptionCents, source: "assumption", assumptionCents, actualCents: null };
  }
  if (actualCents !== null) {
    return { cents: actualCents, source: "actual", assumptionCents: null, actualCents };
  }
  return { cents: 0, source: "none", assumptionCents: null, actualCents: null };
}

function describeBlend(label: string, blend: Blend): string {
  if (blend.source === "both") {
    return `${label} blends the monthly assumption of ${formatCents(blend.assumptionCents ?? 0)} with recent actuals of ${formatCents(blend.actualCents ?? 0)}, averaging ${formatCents(blend.cents)}.`;
  }
  if (blend.source === "assumption") {
    return `${label} uses the monthly assumption of ${formatCents(blend.cents)} because this window has no matching actuals.`;
  }
  if (blend.source === "actual") {
    return `${label} uses recent actuals of ${formatCents(blend.cents)} per month because no assumption is saved.`;
  }
  return `${label} has neither an assumption nor actuals in this window, so the best-effort estimate uses ${formatCents(0)}.`;
}

function inWindow(date: string, range: DateRange): boolean {
  return date >= range.start && date <= range.end;
}

export function summarizeCashFlow(input: {
  transactions: Transaction[];
  assumptions: BudgetAssumption[];
  historyMonths?: number;
  asOf: string;
}): CashFlowSummary {
  if (!isISODate(input.asOf)) throw new Error(`Forecast as-of date must be YYYY-MM-DD. Received "${input.asOf}".`);
  const historyMonths = clampHistoryMonths(input.historyMonths);
  const dateRange: DateRange = { start: addMonths(input.asOf, -historyMonths), end: input.asOf };
  const windowTransactions = input.transactions.filter((item) => inWindow(item.date, dateRange));

  let excludedIrregularIncomeCents = 0;
  const includedIncome: Transaction[] = [];
  for (const item of windowTransactions) {
    if (item.type !== "income") continue;
    if (item.irregular && !item.expected) {
      excludedIrregularIncomeCents = addCents([excludedIrregularIncomeCents, item.amountCents]);
      continue;
    }
    includedIncome.push(item);
  }
  const expenses = windowTransactions.filter((item) => item.type === "expense");
  const incomeAssumption = sumOrNull(
    input.assumptions.filter((item) => item.kind === "income").map((item) => item.monthlyAmountCents),
  );
  const expenseAssumption = sumOrNull(
    input.assumptions
      .filter((item) => item.kind === "category-spending" || item.kind === "recurring-expense")
      .map((item) => item.monthlyAmountCents),
  );
  const actualIncome = sumOrNull(includedIncome.map((item) => item.amountCents));
  const actualExpenses = sumOrNull(expenses.map((item) => item.amountCents));
  const income = blendMonthly(
    incomeAssumption,
    actualIncome === null ? null : Math.round(actualIncome / historyMonths),
  );
  const expense = blendMonthly(
    expenseAssumption,
    actualExpenses === null ? null : Math.round(actualExpenses / historyMonths),
  );
  const monthlySurplusCents = income.cents - expense.cents;
  const insufficientData = income.source === "none" || expense.source === "none";
  let confidence: Confidence = "low";
  if (!insufficientData && income.source === "both" && expense.source === "both") confidence = "high";
  else if (!insufficientData) confidence = "medium";

  let warning: string | null = null;
  if (insufficientData) {
    warning = "Not enough history or assumptions to forecast reliably. Showing a best-effort estimate.";
  } else if (monthlySurplusCents <= 0) {
    warning = "Monthly surplus is zero or negative, so there is no contribution pace to project from.";
  }

  const categoryAssumptions = input.assumptions.filter((item) => item.kind === "category-spending");
  const patterns: SpendingPattern[] = categoryAssumptions.map((assumption) => {
    const matches = expenses.filter((item) => item.category === assumption.category);
    const actualMonthlyCents = matches.length === 0
      ? 0
      : Math.round(addCents(matches.map((item) => item.amountCents)) / historyMonths);
    const differenceCents = actualMonthlyCents - assumption.monthlyAmountCents;
    const kind: SpendingPattern["kind"] = matches.length === 0
      ? "no-activity"
      : differenceCents > 0
        ? "overspending"
        : differenceCents < 0
          ? "underspending"
          : "on-plan";
    return {
      category: assumption.category,
      assumptionMonthlyCents: assumption.monthlyAmountCents,
      actualMonthlyCents,
      differenceCents,
      recordedCount: matches.length,
      kind,
    };
  });

  const assumptions = [
    `History window is ${historyMonths} month${historyMonths === 1 ? "" : "s"}, from ${dateRange.start} through ${dateRange.end}.`,
    describeBlend("Income", income),
    describeBlend("Spending", expense),
    "Irregular income is excluded unless you mark it as expected.",
    excludedIrregularIncomeCents > 0
      ? `Irregular income of ${formatCents(excludedIrregularIncomeCents)} in this window was excluded.`
      : "No irregular income was excluded in this window.",
    `Blended monthly surplus is ${formatCents(monthlySurplusCents)}.`,
  ];

  const supportingTransactionIds = [...includedIncome, ...expenses].map((item) => item.id).sort();

  return {
    monthlyIncomeCents: income.cents,
    monthlyExpenseCents: expense.cents,
    monthlySurplusCents,
    confidence,
    warning,
    assumptions,
    dateRange,
    historyMonths,
    patterns,
    insufficientData,
    excludedIrregularIncomeCents,
    supportingTransactionIds,
  };
}

/**
 * Forecast one goal from deterministic inputs.
 *
 * The cash buffer is reserved before available contributions are calculated.
 * If the balance does not yet cover the buffer, that gap is deducted from this
 * month's surplus. The forecast date still adds the full positive surplus to
 * the balance, because buffer money stays inside the goal. Progress toward the
 * target uses the full balance, not the balance minus the buffer.
 */
export function forecastGoal(input: {
  goal: Goal;
  goals?: Goal[];
  transactions: Transaction[];
  assumptions: BudgetAssumption[];
  historyMonths?: number;
  asOf: string;
}): ForecastResult {
  const summary = summarizeCashFlow(input);
  const balance = goalBalanceCents(input.goal, input.transactions);
  const remainingCents = Math.max(0, input.goal.targetCents - balance);
  const bufferGapCents = Math.max(0, input.goal.cashBufferCents - balance);
  const availableContributionCents = Math.max(0, summary.monthlySurplusCents - bufferGapCents);
  const pace = Math.max(0, summary.monthlySurplusCents);
  const monthsLeft = Math.max(0, monthsBetween(input.asOf, input.goal.targetDate));

  let monthsToGoal: number | null = null;
  let forecastDate: string | null = null;
  if (remainingCents === 0) {
    monthsToGoal = 0;
    forecastDate = input.asOf;
  } else if (pace > 0) {
    monthsToGoal = Math.ceil(remainingCents / pace);
    forecastDate = addMonths(input.asOf, monthsToGoal);
  }

  const requiredMonthlyCents = remainingCents === 0
    ? 0
    : monthsLeft === 0
      ? remainingCents
      : Math.ceil(remainingCents / monthsLeft);
  const onTrack = remainingCents === 0 || (monthsToGoal !== null && monthsLeft > 0 && monthsToGoal <= monthsLeft);
  const competingGoalNames = (input.goals ?? [])
    .filter((goal) => goal.id !== input.goal.id && goal.status === "active")
    .map((goal) => goal.name)
    .sort();

  const bufferLine = bufferGapCents === 0
    ? `Cash buffer of ${formatCents(input.goal.cashBufferCents)} is already covered by the goal balance, so ${formatCents(availableContributionCents)} of monthly surplus is available to contribute.`
    : `Cash buffer is short by ${formatCents(bufferGapCents)}. That gap is deducted from this month's surplus before available contributions are calculated, leaving ${formatCents(availableContributionCents)}.`;
  const competitionLine = competingGoalNames.length
    ? `Other active goals (${competingGoalNames.join(", ")}) compete for the same surplus. You decide how to split it.`
    : "No other active goal competes for this surplus.";

  const goalTransactions = input.transactions.filter(
    (item) =>
      item.goalId === input.goal.id &&
      (item.type === "contribution" || item.type === "withdrawal") &&
      item.date >= summary.dateRange.start &&
      item.date <= summary.dateRange.end,
  );
  const supportingTransactionIds = [...summary.supportingTransactionIds, ...goalTransactions.map((item) => item.id)]
    .filter((id, index, all) => all.indexOf(id) === index)
    .sort();

  let warning = summary.warning;
  if (!warning && remainingCents > 0 && pace <= 0) {
    warning = "Monthly surplus is zero or negative, so MoneyMap cannot project a completion date.";
  } else if (!warning && remainingCents > 0 && availableContributionCents === 0 && bufferGapCents > 0) {
    warning = "This month's surplus is reserved for the cash buffer, so nothing is available to contribute toward the target yet.";
  }

  return {
    ...summary,
    warning,
    assumptions: [...summary.assumptions, bufferLine, competitionLine],
    supportingTransactionIds,
    goalBalanceCents: balance,
    availableContributionCents,
    bufferGapCents,
    remainingCents,
    requiredMonthlyCents,
    forecastDate,
    monthsToGoal,
    onTrack,
    competingGoalNames,
    targetCents: input.goal.targetCents,
  };
}
