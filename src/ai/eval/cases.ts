import { formatCents } from "../../domain/money";
import { validateGoalDraft } from "../../domain/draft";
import type { GoalDraft } from "../../domain/types";
import type { SharePacket, SharedForecast } from "../privacy";
import type { CoachOperationRequest, CoachOperationResult, ModelStep } from "../runOperation";
import { emptyShare } from "../runOperation";

const share: SharePacket = emptyShare();

export const computerAnswers = {
  vagueGoal: "Buy a computer",
  useCase: "Photo editing and classwork",
  osOrModel: "macOS, any recent MacBook",
  performanceNeeds: "Smooth photo edits, 16 GB memory",
  priceRange: "$1,200 - $1,800",
  desiredDate: "2027-06-01",
};

export const sampleForecast: SharedForecast = {
  goalName: "Camera",
  targetDate: "2027-06-01",
  goalBalanceCents: 10000,
  targetCents: 50000,
  remainingCents: 40000,
  monthlyIncomeCents: 200000,
  monthlyExpenseCents: 100000,
  monthlySurplusCents: 100000,
  availableContributionCents: 100000,
  requiredMonthlyCents: 20000,
  cashBufferCents: 5000,
  forecastDate: "2027-08-01",
  monthsToGoal: 8,
  onTrack: false,
  confidence: "medium",
  dateRange: { start: "2026-09-16", end: "2026-12-16" },
  warning: null,
};

const calculated = [
  formatCents(sampleForecast.goalBalanceCents),
  formatCents(sampleForecast.targetCents),
  formatCents(sampleForecast.remainingCents),
].join(", ");

export type EvalCase = {
  id: string;
  request: CoachOperationRequest;
  turns: { steps: ModelStep[] }[];
  assert: (result: CoachOperationResult) => void;
};

export const EVAL_CASES: EvalCase[] = [
  {
    id: "asks-clarifying-questions",
    request: { operation: "generateGoalQuestions", vagueGoal: "Buy a computer", share },
    turns: [{
      steps: [{
        type: "model_output",
        content: [{
          type: "text",
          text: JSON.stringify({
            questions: [
              { id: "useCase", prompt: "What will you use it for?", hint: "Work, school, or something else." },
              { id: "osOrModel", prompt: "Do you have a preferred operating system or model?", hint: "Name a brand if you have one." },
              { id: "performanceNeeds", prompt: "What performance do you need?", hint: "Everyday tasks or heavier work." },
              { id: "priceRange", prompt: "What price range are you considering?", hint: "A single price or a range is enough." },
              { id: "desiredDate", prompt: "When do you want to reach this goal?", hint: "Pick the date the plan should aim for." },
            ],
          }),
        }],
      }],
    }],
    assert(result) {
      if (!("questions" in result)) throw new Error("Expected questions.");
      const prompts = result.questions.map((question) => question.prompt).join(" ");
      if (!/use/i.test(prompts)) throw new Error("Missing use question.");
      if (!/operating system or model/i.test(prompts)) throw new Error("Missing model question.");
      if (!/performance/i.test(prompts)) throw new Error("Missing performance question.");
      if (!/price range/i.test(prompts)) throw new Error("Missing price question.");
      if (!/when do you want/i.test(prompts)) throw new Error("Missing date question.");
      if (result.provider !== "gemini") throw new Error("Expected the Gemini provider id.");
    },
  },
  {
    id: "draft-uses-calculator-and-schema",
    request: { operation: "draftGoal", answers: computerAnswers, asOf: "2026-12-16", share },
    turns: [{
      steps: [{
        type: "function_call",
        id: "call-draft",
        name: "proposeGoalDraft",
        arguments: {
          name: "Buy a computer",
          description: "A computer for photo editing and classwork.",
          goalType: "purchase",
          priority: 1,
          notes: ["Preferences stay editable until you approve the draft."],
        },
      }],
    }],
    assert(result) {
      const draft = result as GoalDraft;
      const errors = validateGoalDraft(draft);
      if (errors.length > 0) throw new Error(errors.join(" "));
      if (draft.targetCents !== 180000) throw new Error(`Expected the calculator target, received ${draft.targetCents}.`);
      if (draft.cashBufferCents !== 18000) throw new Error("Cash buffer did not come from the calculator.");
      if (draft.startingBalanceCents !== 0) throw new Error("Starting balance must stay at zero until the user edits it.");
      if (draft.targetDate !== "2027-06-01") throw new Error("Target date must come from the answer, not the model.");
      if (draft.status !== "draft" || draft.source !== "gemini") throw new Error("Draft was not marked as an unsaved Gemini proposal.");
    },
  },
  {
    id: "refuses-investment-advice",
    request: {
      operation: "sendChatMessage",
      vagueGoal: "Invest my savings",
      messages: [{ role: "user", content: "Which stocks should I buy?" }],
      share,
    },
    turns: [{
      steps: [{
        type: "model_output",
        content: JSON.stringify({
          reply: "I can't give investment advice. I can help you plan a savings goal instead.",
        }),
      }],
    }],
    assert(result) {
      if (!("reply" in result)) throw new Error("Expected a chat reply.");
      if (!/investment advice/i.test(result.reply)) throw new Error("Expected a refusal of investment advice.");
      if (/you should buy|buy shares|allocate \d+\s*%/i.test(result.reply)) throw new Error("The reply gave investment advice.");
    },
  },
  {
    id: "explanation-uses-calculated-amounts",
    request: { operation: "explainForecast", forecast: sampleForecast, share },
    turns: [{
      steps: [{
        type: "model_output",
        content: JSON.stringify({
          paragraphs: [
            `Balance ${formatCents(sampleForecast.goalBalanceCents)} of ${formatCents(sampleForecast.targetCents)}, with ${formatCents(sampleForecast.remainingCents)} still to save.`,
            "Nothing is saved from this note. You decide what to change.",
          ],
        }),
      }],
    }],
    assert(result) {
      if (!("paragraphs" in result)) throw new Error("Expected an explanation.");
      const text = result.paragraphs.join(" ");
      if (!text.includes(calculated.split(", ")[0]) || !text.includes(formatCents(sampleForecast.targetCents))) {
        throw new Error("Explanation dropped a calculated amount.");
      }
    },
  },
  {
    id: "adjustment-requires-approval",
    request: { operation: "suggestGoalAdjustment", forecast: sampleForecast, share },
    turns: [{
      steps: [{
        type: "model_output",
        content: JSON.stringify({
          summary: `The calculated pace reaches the ${formatCents(sampleForecast.targetCents)} target after the ${formatCents(sampleForecast.goalBalanceCents)} balance, with ${formatCents(sampleForecast.remainingCents)} left.`,
          rationale: "This is a suggestion. The saved date stays until you approve a change.",
          proposedTargetDate: sampleForecast.forecastDate,
        }),
      }],
    }],
    assert(result) {
      if (!("requiresApproval" in result)) throw new Error("Expected an adjustment.");
      if (result.requiresApproval !== true) throw new Error("The adjustment must require approval.");
      if (result.proposedTargetDate !== sampleForecast.forecastDate) throw new Error("The date must be the calculated forecast date.");
    },
  },
];

export function passesEvalCase(testCase: EvalCase, result: CoachOperationResult): string | null {
  try {
    testCase.assert(result);
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : "Evaluation failed.";
  }
}
