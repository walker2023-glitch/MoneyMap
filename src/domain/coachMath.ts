import { addMonths, isISODate } from "./dates";
import { parseDollarsToCents } from "./money";
import type { GoalType } from "./types";

/**
 * Deterministic goal-draft arithmetic.
 * Both the demo adapter and the Gemini path use these functions.
 * Model output is not a source of cent amounts.
 */

const PLACEHOLDER_TARGET_CENTS = 150000;

export function priceTargetCents(priceRange: string): { targetCents: number; placeholder: boolean; range: boolean } {
  const matches = priceRange.match(/\d[\d,]*(?:\.\d+)?/g);
  if (!matches || matches.length === 0) {
    return { targetCents: PLACEHOLDER_TARGET_CENTS, placeholder: true, range: false };
  }
  const amounts = matches.map((value) => parseDollarsToCents(value));
  return { targetCents: Math.max(...amounts), placeholder: false, range: amounts.length > 1 };
}

/** Ten percent of the target, rounded to the nearest cent. An app rule, not a model estimate. */
export function cashBufferCentsFor(targetCents: number): number {
  if (!Number.isInteger(targetCents)) {
    throw new Error("Cash buffer requires an integer number of cents.");
  }
  return Math.round(targetCents / 10);
}

export function resolvePlanningDate(desired: string, asOf: string): string {
  if (isISODate(desired)) return desired;
  const fallback = isISODate(asOf) ? addMonths(asOf, 12) : "2027-12-16";
  return isISODate(fallback) ? fallback : "2027-12-16";
}

export function inferGoalType(text: string): { goalType: GoalType; assumption: string } {
  const value = text.toLowerCase();
  if (/debt|loan|payoff|pay off|credit card/.test(value)) {
    return { goalType: "debt", assumption: "Goal type is debt payoff, treated as an ordinary planning goal with no automated debt management." };
  }
  if (/emergency|rainy day|buffer fund/.test(value)) {
    return { goalType: "emergency", assumption: "Goal type is an emergency fund, based on the words you used." };
  }
  if (/trip|travel|vacation|flight|weekend away/.test(value)) {
    return { goalType: "travel", assumption: "Goal type is travel, based on the words you used." };
  }
  if (/computer|laptop|phone|camera|bike|car|buy|purchase/.test(value)) {
    return { goalType: "purchase", assumption: "Goal type is a purchase, based on the words you used." };
  }
  return { goalType: "other", assumption: "Goal type is other, because the description did not match a more specific type." };
}
