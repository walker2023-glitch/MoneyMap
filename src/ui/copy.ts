import type { SpendingPattern } from "../domain/forecast";
import { formatCents } from "../domain/money";
import type { GoalOrigin } from "../domain/types";

export function patternSentence(pattern: SpendingPattern): string {
  if (pattern.kind === "no-activity") {
    return `No ${pattern.category.toLowerCase()} expenses were recorded in this window. The assumption is still ${formatCents(pattern.assumptionMonthlyCents)} per month.`;
  }
  if (pattern.kind === "overspending") {
    return `${pattern.category} is ${formatCents(pattern.differenceCents)} per month above its assumption. That gap can slow a goal.`;
  }
  if (pattern.kind === "underspending") {
    return `${pattern.category} is ${formatCents(Math.abs(pattern.differenceCents))} per month under its assumption. You could direct that difference toward a goal.`;
  }
  return `${pattern.category} is in line with its monthly assumption.`;
}

export function originLabel(origin: GoalOrigin): string {
  if (origin === "approved-coach-draft") return "Approved";
  if (origin === "manual") return "Saved by you";
  return "Sample data";
}

export function confidenceLabel(confidence: "low" | "medium" | "high"): string {
  if (confidence === "high") return "High confidence";
  if (confidence === "medium") return "Medium confidence";
  return "Low confidence";
}
