import type { ForecastResult } from "../domain/forecast";
import { isISODate } from "../domain/dates";
import type { CoachAnswers, GoalType } from "../domain/types";
import type { CoachOperationRequest } from "./runOperation";
import type { SharePacket, SharedAssumption, SharedForecast, SharedGoalSummary } from "./privacy";

const GOAL_TYPES: GoalType[] = ["purchase", "travel", "emergency", "debt", "other"];
const ASSUMPTION_KINDS = ["income", "category-spending", "recurring-expense"] as const;

export function toSharedForecast(
  goalName: string,
  targetDate: string,
  cashBufferCents: number,
  forecast: ForecastResult,
): SharedForecast {
  return {
    goalName: clip(goalName, 120),
    targetDate,
    goalBalanceCents: forecast.goalBalanceCents,
    targetCents: forecast.targetCents,
    remainingCents: forecast.remainingCents,
    monthlyIncomeCents: forecast.monthlyIncomeCents,
    monthlyExpenseCents: forecast.monthlyExpenseCents,
    monthlySurplusCents: forecast.monthlySurplusCents,
    availableContributionCents: forecast.availableContributionCents,
    requiredMonthlyCents: forecast.requiredMonthlyCents,
    cashBufferCents,
    forecastDate: forecast.forecastDate,
    monthsToGoal: forecast.monthsToGoal,
    onTrack: forecast.onTrack,
    confidence: forecast.confidence,
    dateRange: { start: forecast.dateRange.start, end: forecast.dateRange.end },
    warning: forecast.warning ? clip(forecast.warning, 400) : null,
  };
}

export function sanitizeCoachRequest(value: unknown): CoachOperationRequest | null {
  const record = asRecord(value);
  if (!record || typeof record.operation !== "string") return null;
  const share = sanitizeShare(record.share);
  if (!share) return null;
  if (record.operation === "generateGoalQuestions") {
    const vagueGoal = clipRequired(record.vagueGoal, 300);
    if (!vagueGoal) return null;
    return { operation: "generateGoalQuestions", vagueGoal, share };
  }
  if (record.operation === "sendChatMessage") {
    const vagueGoal = clipRequired(record.vagueGoal, 300);
    if (!vagueGoal || !Array.isArray(record.messages) || record.messages.length > 8) return null;
    const messages: { role: "user" | "coach"; content: string }[] = [];
    for (const message of record.messages.slice(-8)) {
      const item = asRecord(message);
      if (!item || (item.role !== "user" && item.role !== "coach")) return null;
      const content = clipRequired(item.content, 2000);
      if (!content) return null;
      messages.push({ role: item.role, content });
    }
    return { operation: "sendChatMessage", vagueGoal, messages, share };
  }
  if (record.operation === "draftGoal") {
    const answers = sanitizeAnswers(record.answers);
    if (!answers || !isISODate(String(record.asOf ?? ""))) return null;
    return { operation: "draftGoal", answers, asOf: String(record.asOf), share };
  }
  if (record.operation === "explainForecast" || record.operation === "suggestGoalAdjustment") {
    const forecast = sanitizeForecast(record.forecast);
    if (!forecast) return null;
    return { operation: record.operation, forecast, share };
  }
  return null;
}

export function sanitizeShare(value: unknown): SharePacket | null {
  if (value === undefined || value === null) return { goals: null, assumptions: null };
  const record = asRecord(value);
  if (!record) return null;
  let goals: SharedGoalSummary[] | null = null;
  if (record.goals !== null && record.goals !== undefined) {
    const parsed = sanitizeGoals(record.goals);
    if (!parsed) return null;
    goals = parsed;
  }
  let assumptions: SharedAssumption[] | null = null;
  if (record.assumptions !== null && record.assumptions !== undefined) {
    const parsed = sanitizeAssumptions(record.assumptions);
    if (!parsed) return null;
    assumptions = parsed;
  }
  return { goals, assumptions };
}

function sanitizeGoals(value: unknown): SharedGoalSummary[] | null {
  if (!Array.isArray(value) || value.length > 20) return null;
  const goals: SharedGoalSummary[] = [];
  for (const item of value) {
    const record = asRecord(item);
    if (!record) return null;
    const name = clipRequired(record.name, 120);
    if (!name || typeof record.goalType !== "string" || !GOAL_TYPES.includes(record.goalType as GoalType)) return null;
    if (record.status !== "active" && record.status !== "complete") return null;
    if (!isCents(record.targetCents) || !isCents(record.balanceCents) || !isISODate(String(record.targetDate ?? ""))) return null;
    if (!Number.isInteger(record.priority) || (record.priority as number) < 1) return null;
    goals.push({
      name,
      goalType: record.goalType as GoalType,
      status: record.status,
      targetCents: record.targetCents as number,
      targetDate: String(record.targetDate),
      balanceCents: record.balanceCents as number,
      priority: record.priority as number,
    });
  }
  return goals;
}

function sanitizeAssumptions(value: unknown): SharedAssumption[] | null {
  if (!Array.isArray(value) || value.length > 30) return null;
  const items: SharedAssumption[] = [];
  for (const item of value) {
    const record = asRecord(item);
    if (!record) return null;
    const label = clipRequired(record.label, 120);
    const category = clipRequired(record.category, 80);
    if (!label || !category || !isCents(record.monthlyAmountCents)) return null;
    if (typeof record.kind !== "string" || !(ASSUMPTION_KINDS as readonly string[]).includes(record.kind)) return null;
    items.push({
      kind: record.kind as SharedAssumption["kind"],
      label,
      category,
      monthlyAmountCents: record.monthlyAmountCents as number,
    });
  }
  return items;
}

function sanitizeAnswers(value: unknown): CoachAnswers | null {
  const record = asRecord(value);
  if (!record) return null;
  const vagueGoal = clip(String(record.vagueGoal ?? ""), 300);
  const useCase = clip(String(record.useCase ?? ""), 400);
  const osOrModel = clip(String(record.osOrModel ?? ""), 400);
  const performanceNeeds = clip(String(record.performanceNeeds ?? ""), 400);
  const priceRange = clip(String(record.priceRange ?? ""), 80);
  const desiredDate = clip(String(record.desiredDate ?? ""), 40);
  if (!vagueGoal || !useCase || !osOrModel || !performanceNeeds || !priceRange || !desiredDate) return null;
  return { vagueGoal, useCase, osOrModel, performanceNeeds, priceRange, desiredDate };
}

function sanitizeForecast(value: unknown): SharedForecast | null {
  const record = asRecord(value);
  if (!record) return null;
  const goalName = clipRequired(record.goalName, 120);
  if (!goalName || !isISODate(String(record.targetDate ?? ""))) return null;
  const cents = [
    record.goalBalanceCents,
    record.targetCents,
    record.remainingCents,
    record.monthlyIncomeCents,
    record.monthlyExpenseCents,
    record.monthlySurplusCents,
    record.availableContributionCents,
    record.requiredMonthlyCents,
    record.cashBufferCents,
  ];
  if (!cents.every((item) => isCents(item))) return null;
  const forecastDate = record.forecastDate === null ? null : String(record.forecastDate ?? "");
  if (forecastDate !== null && !isISODate(forecastDate)) return null;
  const months = record.monthsToGoal;
  if (months !== null && (!Number.isInteger(months) || (months as number) < 0)) return null;
  if (record.confidence !== "low" && record.confidence !== "medium" && record.confidence !== "high") return null;
  const range = asRecord(record.dateRange);
  if (!range || !isISODate(String(range.start ?? "")) || !isISODate(String(range.end ?? ""))) return null;
  if (typeof record.onTrack !== "boolean") return null;
  return {
    goalName,
    targetDate: String(record.targetDate),
    goalBalanceCents: record.goalBalanceCents as number,
    targetCents: record.targetCents as number,
    remainingCents: record.remainingCents as number,
    monthlyIncomeCents: record.monthlyIncomeCents as number,
    monthlyExpenseCents: record.monthlyExpenseCents as number,
    monthlySurplusCents: record.monthlySurplusCents as number,
    availableContributionCents: record.availableContributionCents as number,
    requiredMonthlyCents: record.requiredMonthlyCents as number,
    cashBufferCents: record.cashBufferCents as number,
    forecastDate,
    monthsToGoal: months as number | null,
    onTrack: record.onTrack,
    confidence: record.confidence,
    dateRange: { start: String(range.start), end: String(range.end) },
    warning: record.warning === null || record.warning === undefined ? null : clip(String(record.warning), 400),
  };
}

function isCents(value: unknown): boolean {
  return typeof value === "number" && Number.isInteger(value);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function clip(value: string, max: number): string {
  return value.trim().slice(0, max);
}

function clipRequired(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, max);
}
