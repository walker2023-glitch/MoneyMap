import { describe, expect, it } from "vitest";
import { goalCoach } from "../ai/service";
import { validateGoalDraft, validateGoalInput, validateTransaction } from "./draft";
import type { GoalDraft } from "./types";

const answers = {
  vagueGoal: "Buy a computer",
  useCase: "Photo editing",
  osOrModel: "MacBook",
  performanceNeeds: "16 GB memory",
  priceRange: "$1,200 - $1,800",
  desiredDate: "2027-06-01",
};

async function validDraft(): Promise<GoalDraft> {
  return goalCoach.draftGoal({ answers, asOf: "2026-12-16" });
}

describe("goal draft validation", () => {
  it("accepts a complete draft and reports every missing required field", async () => {
    const draft = await validDraft();
    expect(validateGoalDraft(draft)).toEqual([]);

    const blank: GoalDraft = {
      ...draft,
      name: " ",
      description: "",
      goalType: "purchase",
      targetCents: 0,
      targetDate: "",
      startingBalanceCents: -1,
      cashBufferCents: 1.5,
      priority: 0,
      assumptions: [],
    };
    const errors = validateGoalDraft(blank);
    expect(errors).toEqual(expect.arrayContaining([
      "Goal name is required.",
      "Description is required.",
      "Target amount must be a positive amount in cents.",
      "Target date is required.",
      "Starting balance must be zero or a positive amount in cents.",
      "Cash buffer must be zero or a positive amount in cents.",
      "Priority must be 1 or higher.",
      "At least one assumption is required.",
    ]));
  });

  it("requires a goal type and integer money on manual goals", () => {
    expect(validateGoalInput({
      name: "Trip",
      description: "",
      goalType: "travel",
      targetCents: 1000,
      targetDate: "2027-01-01",
      startingBalanceCents: 0,
      cashBufferCents: 0,
      priority: 2,
    })).toEqual([]);
    expect(validateTransaction({
      type: "contribution",
      amountCents: 100,
      date: "2026-12-16",
      category: "",
      goalId: undefined,
    })).toContain("Contributions and withdrawals must be tied to a goal.");
  });
});
