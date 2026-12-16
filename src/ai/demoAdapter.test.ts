import { describe, expect, it } from "vitest";
import { forecastGoal } from "../domain/forecast";
import type { ForecastResult } from "../domain/forecast";
import type { Goal } from "../domain/types";
import { formatCents } from "../domain/money";
import { demoGoalCoach } from "./demoAdapter";
import { createGoalCoachService, goalCoach } from "./service";

const answers = {
  vagueGoal: "Buy a computer",
  useCase: "Photo editing and classwork",
  osOrModel: "macOS, any recent MacBook",
  performanceNeeds: "Smooth photo edits, 16 GB memory",
  priceRange: "$1,200 - $1,800",
  desiredDate: "2027-06-01",
};

function expectPlaceholder(text: string) {
  expect(text).toMatch(/demo placeholder/i);
  expect(text).not.toMatch(/GPT|OpenAI|ChatGPT|Claude|Anthropic|language model|I am an AI/i);
}

describe("demo goal coach", () => {
  it("asks the clarifying questions and labels itself as a placeholder", async () => {
    const questions = await goalCoach.generateGoalQuestions({ vagueGoal: "Buy a computer" });
    expect(questions.provider).toBe("demo-placeholder");
    expectPlaceholder(questions.disclaimer);
    expect(questions.questions.map((question) => question.id)).toEqual([
      "useCase",
      "osOrModel",
      "performanceNeeds",
      "priceRange",
      "desiredDate",
    ]);
    const prompts = questions.questions.map((question) => question.prompt).join(" ");
    expect(prompts).toMatch(/use/i);
    expect(prompts).toMatch(/operating system or model/i);
    expect(prompts).toMatch(/performance/i);
    expect(prompts).toMatch(/price range/i);
    expect(prompts).toMatch(/when do you want/i);

    const reply = await goalCoach.sendChatMessage({
      vagueGoal: "Buy a computer",
      messages: [{ role: "user", content: "Buy a computer" }],
    });
    expect(reply.provider).toBe("demo-placeholder");
    expectPlaceholder(reply.reply);
    expectPlaceholder(reply.disclaimer);
  });

  it("drafts an editable proposal from the answers without calling a model", async () => {
    const draft = await goalCoach.draftGoal({ answers, asOf: "2026-12-16" });
    expect(draft.status).toBe("draft");
    expect(draft.source).toBe("demo-adapter");
    expect(draft.name).toBe("Buy a computer");
    expect(draft.goalType).toBe("purchase");
    expect(draft.targetCents).toBe(180000);
    expect(draft.targetDate).toBe("2027-06-01");
    expect(draft.startingBalanceCents).toBe(0);
    expect(draft.cashBufferCents).toBe(18000);
    expect(draft.priority).toBe(1);
    expect(draft.description).toMatch(/Photo editing/);
    expect(draft.assumptions.length).toBeGreaterThan(0);
    expect(draft.assumptions.join(" ")).toMatch(/not a live quote/i);
    expect(draft.fieldSources.name).toBe("demo-suggestion");
    expectPlaceholder(draft.assumptions.join(" "));
  });

  it("explains a forecast by restating calculated numbers", async () => {
    const forecast = baseForecast({ remainingCents: 12345, goalBalanceCents: 5000, targetCents: 17345 });
    const explanation = await goalCoach.explainForecast({ goalName: "Camera", forecast });
    expect(explanation.provider).toBe("demo-placeholder");
    expectPlaceholder(explanation.disclaimer);
    const text = explanation.paragraphs.join(" ");
    expectPlaceholder(text);
    expect(text).toContain(formatCents(12345));
    expect(text).toContain(forecast.dateRange.start);
    expect(text).toContain("low");
  });

  it("suggests an adjustment without changing the goal", async () => {
    const saved: Goal = {
      id: "goal-late",
      name: "Camera",
      description: "",
      goalType: "purchase",
      targetCents: 500000,
      targetDate: "2027-01-16",
      startingBalanceCents: 0,
      cashBufferCents: 0,
      priority: 1,
      status: "active",
      origin: "manual",
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z",
    };
    const before = structuredClone(saved);
    const forecast = forecastGoal({
      goal: saved,
      transactions: [],
      assumptions: [
        { id: "pay", kind: "income", label: "Pay", category: "Income", monthlyAmountCents: 20000, notes: "", createdAt: "", updatedAt: "" },
        { id: "rent", kind: "recurring-expense", label: "Rent", category: "Housing", monthlyAmountCents: 10000, notes: "", createdAt: "", updatedAt: "" },
      ],
      asOf: "2026-12-16",
    });
    const suggestion = await goalCoach.suggestGoalAdjustment({
      goalName: saved.name,
      targetDate: saved.targetDate,
      forecast,
    });
    expect(saved).toEqual(before);
    expect(suggestion.provider).toBe("demo-placeholder");
    expect(suggestion.requiresApproval).toBe(true);
    expect(suggestion.proposedTargetDate).toBe(forecast.forecastDate);
    expectPlaceholder(suggestion.disclaimer);
    expect(suggestion.summary).toMatch(/demo suggestion/i);
    expect(suggestion.summary).not.toMatch(/GPT|OpenAI|ChatGPT|Claude|Anthropic|language model|I am an AI/i);
  });

  it("uses the service boundary rather than a hard-coded provider in the factory", async () => {
    let called = false;
    const service = createGoalCoachService({
      ...demoGoalCoach,
      async sendChatMessage(input) {
        called = true;
        return demoGoalCoach.sendChatMessage(input);
      },
    });
    await service.sendChatMessage({ vagueGoal: "Trip", messages: [] });
    expect(called).toBe(true);
  });
});

function baseForecast(overrides: Partial<ForecastResult>): ForecastResult {
  return {
    monthlyIncomeCents: 0,
    monthlyExpenseCents: 0,
    monthlySurplusCents: 0,
    confidence: "low",
    warning: "Not enough history or assumptions to forecast reliably. Showing a best-effort estimate.",
    assumptions: ["History window is 3 months."],
    dateRange: { start: "2026-09-16", end: "2026-12-16" },
    historyMonths: 3,
    patterns: [],
    insufficientData: true,
    excludedIrregularIncomeCents: 0,
    supportingTransactionIds: [],
    goalBalanceCents: 0,
    availableContributionCents: 0,
    bufferGapCents: 0,
    remainingCents: 0,
    requiredMonthlyCents: 0,
    forecastDate: null,
    monthsToGoal: null,
    onTrack: false,
    competingGoalNames: [],
    targetCents: 0,
    ...overrides,
  };
}
