import { addMonths, isISODate } from "../domain/dates";
import { formatCents, parseDollarsToCents } from "../domain/money";
import type {
  CoachAnswers,
  DraftField,
  FieldSource,
  GoalDraft,
  GoalQuestion,
  GoalType,
} from "../domain/types";
import { createId } from "../domain/ids";
import {
  DEMO_DISCLAIMER,
  DEMO_PROVIDER_ID,
  type DraftGoalInput,
  type ExplainForecastInput,
  type ExplainForecastResult,
  type GenerateGoalQuestionsInput,
  type GenerateGoalQuestionsResult,
  type GoalAdjustmentSuggestion,
  type GoalCoachProvider,
  type SendChatMessageInput,
  type SendChatMessageResult,
  type SuggestGoalAdjustmentInput,
} from "./types";

const DEMO_FIELDS: Record<DraftField, FieldSource> = {
  name: "demo-suggestion",
  description: "demo-suggestion",
  goalType: "demo-suggestion",
  targetCents: "demo-suggestion",
  targetDate: "demo-suggestion",
  startingBalanceCents: "demo-suggestion",
  cashBufferCents: "demo-suggestion",
  priority: "demo-suggestion",
  assumptions: "demo-suggestion",
};

function questionsFor(vagueGoal: string): GoalQuestion[] {
  const product = /computer|laptop|pc|phone|tablet/i.test(vagueGoal);
  return [
    {
      id: "useCase",
      prompt: product ? "What will you use the computer for?" : "What will this goal be used for?",
      hint: "Work, school, creative projects, or something else you care about.",
      input: "text",
      origin: "demo-suggestion",
    },
    {
      id: "osOrModel",
      prompt: product
        ? "Do you have a preferred operating system or model?"
        : "Do you have a preferred operating system, brand, or model?",
      hint: "If this is not a product, describe the option you have in mind.",
      input: "text",
      origin: "demo-suggestion",
    },
    {
      id: "performanceNeeds",
      prompt: "What performance do you need?",
      hint: "Everyday tasks, photo or video work, gaming, or a lighter setup.",
      input: "text",
      origin: "demo-suggestion",
    },
    {
      id: "priceRange",
      prompt: "What price range are you considering?",
      hint: "A single price or a range, such as $1,200–$1,800. This is not a live price.",
      input: "text",
      origin: "demo-suggestion",
    },
    {
      id: "desiredDate",
      prompt: "When do you want to buy it or reach this goal?",
      hint: "Pick the date you want the plan to aim for.",
      input: "date",
      origin: "demo-suggestion",
    },
  ];
}

export function interpretPriceRange(priceRange: string): { targetCents: number; assumption: string } {
  const matches = priceRange.match(/\d[\d,]*(?:\.\d+)?/g);
  if (!matches || matches.length === 0) {
    return {
      targetCents: 150000,
      assumption:
        "No numeric price was provided, so the demo adapter used a placeholder target of $1,500.00. This is not a live price.",
    };
  }
  const amounts = matches.map((value) => parseDollarsToCents(value));
  const targetCents = Math.max(...amounts);
  const assumption = amounts.length > 1
    ? `The demo adapter set the target to the top of the range you entered (${formatCents(targetCents)}). Prices can change, and this is not a live quote.`
    : `The demo adapter set the target from the price you entered (${formatCents(targetCents)}). Prices can change, and this is not a live quote.`;
  return { targetCents, assumption };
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

function resolveTargetDate(desired: string, asOf: string): { targetDate: string; assumption: string } {
  if (isISODate(desired)) {
    return { targetDate: desired, assumption: `Target date is the date you entered (${desired}).` };
  }
  const fallback = isISODate(asOf) ? addMonths(asOf, 12) : desired;
  return {
    targetDate: isISODate(fallback) ? fallback : "2027-12-16",
    assumption: `The desired date could not be read, so the demo adapter used ${isISODate(fallback) ? fallback : "2027-12-16"}, about twelve months out.`,
  };
}

export const demoGoalCoach: GoalCoachProvider = {
  async sendChatMessage(input: SendChatMessageInput): Promise<SendChatMessageResult> {
    const topic = input.vagueGoal.trim() || "this goal";
    return {
      provider: DEMO_PROVIDER_ID,
      disclaimer: DEMO_DISCLAIMER,
      reply: `${DEMO_DISCLAIMER} Tell me what “${topic}” needs to cover: use, preferred operating system or model, performance, price range, and the date you want. Your answers stay editable. Nothing financial is saved until you approve a draft.`,
    };
  },

  async generateGoalQuestions(input: GenerateGoalQuestionsInput): Promise<GenerateGoalQuestionsResult> {
    return {
      provider: DEMO_PROVIDER_ID,
      disclaimer: DEMO_DISCLAIMER,
      questions: questionsFor(input.vagueGoal),
    };
  },

  async draftGoal(input: DraftGoalInput): Promise<GoalDraft> {
    const answers = normalizeAnswers(input.answers);
    const price = interpretPriceRange(answers.priceRange);
    const goalType = inferGoalType(`${answers.vagueGoal} ${answers.useCase}`);
    const targetDate = resolveTargetDate(answers.desiredDate, input.asOf);
    const cashBufferCents = Math.round(price.targetCents / 10);
    const name = answers.vagueGoal.trim()
      ? answers.vagueGoal.trim().charAt(0).toUpperCase() + answers.vagueGoal.trim().slice(1)
      : "Savings goal";
    const description = [
      `Save for ${name}.`,
      answers.useCase.trim() ? `Use: ${answers.useCase.trim()}.` : "",
      answers.osOrModel.trim() ? `Preference: ${answers.osOrModel.trim()}.` : "",
      answers.performanceNeeds.trim() ? `Performance: ${answers.performanceNeeds.trim()}.` : "",
    ]
      .filter(Boolean)
      .join(" ");
    const assumptions = [
      price.assumption,
      targetDate.assumption,
      goalType.assumption,
      "Starting balance is $0.00 until you enter money already set aside.",
      `Cash buffer is ${formatCents(cashBufferCents)}, a demo suggestion of 10% of the target. Change it if you want a different reserve.`,
      "Priority is 1. Lower the number only if you want this goal first; raise it if other goals matter more.",
      "No live product research was done. Prices can change.",
      DEMO_DISCLAIMER,
    ];
    return {
      id: createId(),
      source: "demo-adapter",
      status: "draft",
      vagueGoal: answers.vagueGoal,
      answers,
      name,
      description,
      goalType: goalType.goalType,
      targetCents: price.targetCents,
      targetDate: targetDate.targetDate,
      startingBalanceCents: 0,
      cashBufferCents,
      priority: 1,
      assumptions,
      fieldSources: { ...DEMO_FIELDS },
    };
  },

  async explainForecast(input: ExplainForecastInput): Promise<ExplainForecastResult> {
    const { forecast, goalName } = input;
    const pace = forecast.monthsToGoal === null
      ? "No completion date can be projected from the current surplus."
      : forecast.monthsToGoal === 0
        ? "The calculated balance already covers the target."
        : `At the calculated surplus, the balance would reach the target in about ${forecast.monthsToGoal} month${forecast.monthsToGoal === 1 ? "" : "s"}${forecast.forecastDate ? `, around ${forecast.forecastDate}` : ""}.`;
    return {
      provider: DEMO_PROVIDER_ID,
      disclaimer: DEMO_DISCLAIMER,
      paragraphs: [
        `${DEMO_DISCLAIMER} This note only restates numbers calculated by MoneyMap for ${goalName}.`,
        `Balance ${formatCents(forecast.goalBalanceCents)} toward a ${formatCents(forecast.targetCents)} target, with ${formatCents(forecast.remainingCents)} still to go. Confidence is ${forecast.confidence}. Window: ${forecast.dateRange.start} through ${forecast.dateRange.end}.`,
        pace,
        `Available to contribute this month, after the cash buffer rule: ${formatCents(forecast.availableContributionCents)}. Required pace to hit the target date: ${formatCents(forecast.requiredMonthlyCents)} per month.`,
        forecast.warning ?? "The calculated inputs were sufficient for this estimate. You decide what to change.",
      ],
    };
  },

  async suggestGoalAdjustment(input: SuggestGoalAdjustmentInput): Promise<GoalAdjustmentSuggestion> {
    const { forecast, goalName, targetDate } = input;
    if (forecast.remainingCents === 0) {
      return {
        provider: DEMO_PROVIDER_ID,
        disclaimer: DEMO_DISCLAIMER,
        summary: `${goalName} is already funded on the calculated balance. No change is suggested.`,
        rationale: "The suggestion is not applied. There is nothing to approve.",
        proposedTargetDate: null,
        requiresApproval: true,
      };
    }
    if (forecast.forecastDate && !forecast.onTrack && forecast.forecastDate !== targetDate) {
      return {
        provider: DEMO_PROVIDER_ID,
        disclaimer: DEMO_DISCLAIMER,
        summary: `Demo suggestion: move the target date for ${goalName} from ${targetDate} to ${forecast.forecastDate} so it matches the calculated pace.`,
        rationale: "This is a suggestion only. The saved goal stays the same until you approve the date change.",
        proposedTargetDate: forecast.forecastDate,
        requiresApproval: true,
      };
    }
    return {
      provider: DEMO_PROVIDER_ID,
      disclaimer: DEMO_DISCLAIMER,
      summary: `Demo suggestion: keep the current target date for ${goalName}. The calculated pace already fits, or there is not a better date to propose.`,
      rationale: "No date change is proposed. Nothing will be saved unless you edit the goal and approve that edit.",
      proposedTargetDate: null,
      requiresApproval: true,
    };
  },
};

function normalizeAnswers(answers: CoachAnswers): CoachAnswers {
  return {
    vagueGoal: answers.vagueGoal ?? "",
    useCase: answers.useCase ?? "",
    osOrModel: answers.osOrModel ?? "",
    performanceNeeds: answers.performanceNeeds ?? "",
    priceRange: answers.priceRange ?? "",
    desiredDate: answers.desiredDate ?? "",
  };
}
