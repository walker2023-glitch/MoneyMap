import { goalBalanceCents } from "../domain/balance";
import { formatCents } from "../domain/money";
import type { AppData, BudgetAssumption, Goal } from "../domain/types";

export const CONSENT_STORAGE_KEY = "moneymap.coachConsent.v1";

export type CoachConsent = {
  remoteCoachEnabled: boolean;
  shareGoalSummaries: boolean;
  shareAssumptions: boolean;
};

export const DEFAULT_CONSENT: CoachConsent = {
  remoteCoachEnabled: false,
  shareGoalSummaries: false,
  shareAssumptions: false,
};

export type SharedGoalSummary = {
  name: string;
  goalType: Goal["goalType"];
  status: Goal["status"];
  targetCents: number;
  targetDate: string;
  balanceCents: number;
  priority: number;
};

export type SharedAssumption = {
  kind: BudgetAssumption["kind"];
  label: string;
  category: string;
  monthlyAmountCents: number;
};

/** Forecast fields the server may forward. Transaction ids and lines are intentionally absent. */
export type SharedForecast = {
  goalName: string;
  targetDate: string;
  goalBalanceCents: number;
  targetCents: number;
  remainingCents: number;
  monthlyIncomeCents: number;
  monthlyExpenseCents: number;
  monthlySurplusCents: number;
  availableContributionCents: number;
  requiredMonthlyCents: number;
  cashBufferCents: number;
  forecastDate: string | null;
  monthsToGoal: number | null;
  onTrack: boolean;
  confidence: "low" | "medium" | "high";
  dateRange: { start: string; end: string };
  warning: string | null;
};

export type SharePacket = {
  goals: SharedGoalSummary[] | null;
  assumptions: SharedAssumption[] | null;
};

type StorageLike = Pick<Storage, "getItem" | "setItem">;

export function readConsent(storage: Pick<Storage, "getItem"> | null): CoachConsent {
  if (!storage) return { ...DEFAULT_CONSENT };
  try {
    const raw = storage.getItem(CONSENT_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CONSENT };
    const parsed = JSON.parse(raw) as Partial<CoachConsent>;
    return {
      remoteCoachEnabled: parsed.remoteCoachEnabled === true,
      shareGoalSummaries: parsed.shareGoalSummaries === true,
      shareAssumptions: parsed.shareAssumptions === true,
    };
  } catch {
    return { ...DEFAULT_CONSENT };
  }
}

export function writeConsent(storage: StorageLike, consent: CoachConsent): void {
  storage.setItem(CONSENT_STORAGE_KEY, JSON.stringify({
    remoteCoachEnabled: consent.remoteCoachEnabled === true,
    shareGoalSummaries: consent.shareGoalSummaries === true,
    shareAssumptions: consent.shareAssumptions === true,
  }));
}

export function buildSharePacket(consent: CoachConsent, data: Pick<AppData, "goals" | "transactions" | "assumptions">): SharePacket {
  return {
    goals: consent.shareGoalSummaries
      ? data.goals.slice(0, 20).map((goal) => ({
        name: goal.name,
        goalType: goal.goalType,
        status: goal.status,
        targetCents: goal.targetCents,
        targetDate: goal.targetDate,
        balanceCents: goalBalanceCents(goal, data.transactions),
        priority: goal.priority,
      }))
      : null,
    assumptions: consent.shareAssumptions
      ? data.assumptions.slice(0, 30).map((item) => ({
        kind: item.kind,
        label: item.label,
        category: item.category,
        monthlyAmountCents: item.monthlyAmountCents,
      }))
      : null,
  };
}

export type OutboundPreview = {
  included: string[];
  excluded: string[];
};

export function previewOutbound(input: {
  consent: CoachConsent;
  goals: SharedGoalSummary[];
  assumptions: SharedAssumption[];
}): OutboundPreview {
  const included = [
    "The vague goal, your answers, and the messages in the open conversation.",
    "On a goal page, that goal's name and the calculated forecast summary (balance, target, surplus, dates, and confidence).",
  ];
  const excluded = [
    "Transaction history. Individual income and expense lines stay on this device.",
    "Bank credentials, account numbers, and payment details. MoneyMap does not collect them.",
    "The server API key. It is not in the browser.",
  ];
  if (input.consent.shareGoalSummaries) {
    if (input.goals.length === 0) {
      included.push("Goal summaries: you opted in, and there are no goals on this device to include.");
    } else {
      for (const goal of input.goals) {
        included.push(`Goal summary: ${goal.name}, target ${formatCents(goal.targetCents)}, balance ${formatCents(goal.balanceCents)}, priority ${goal.priority}, ${goal.status}.`);
      }
    }
  } else {
    excluded.unshift("Other goals' names, targets, and balances.");
  }
  if (input.consent.shareAssumptions) {
    if (input.assumptions.length === 0) {
      included.push("Monthly assumptions: you opted in, and there are none to include.");
    } else {
      for (const item of input.assumptions) {
        included.push(`Assumption: ${item.label} (${item.kind}), ${formatCents(item.monthlyAmountCents)} per month.`);
      }
    }
  } else {
    excluded.unshift("Monthly income, category, and recurring-expense assumptions.");
  }
  return { included, excluded };
}
