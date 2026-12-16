import { priceTargetCents, resolvePlanningDate } from "../domain/coachMath";
import { validateGoalDraft } from "../domain/draft";
import type { GoalDraft } from "../domain/types";
import { demoGoalCoach } from "./demoAdapter";
import type { CoachConsent, SharePacket } from "./privacy";
import { sanitizeCoachRequest, toSharedForecast } from "./sanitize";
import { parseAdjustment, parseChatReply, parseExplanation, parseGoalQuestions } from "./schema";
import {
  DEMO_PROVIDER_ID,
  GEMINI_PROVIDER_ID,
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

export class CoachRequestError extends Error {
  readonly code: "invalid_model_output" | "unavailable";

  constructor(code: CoachRequestError["code"], message: string) {
    super(message);
    this.name = "CoachRequestError";
    this.code = code;
  }
}

type FetchLike = typeof fetch;

export function createGeminiGoalCoach(options: {
  consent: () => CoachConsent;
  share: () => SharePacket;
  fetchImpl?: FetchLike;
}): GoalCoachProvider {
  const fetchImpl = options.fetchImpl ?? fetch;

  return {
    async sendChatMessage(input: SendChatMessageInput): Promise<SendChatMessageResult> {
      return gate(options.consent, () => demoGoalCoach.sendChatMessage(input), async () => {
        const payload = await post(fetchImpl, {
          consent: { remoteCoachEnabled: true },
          operation: "sendChatMessage",
          vagueGoal: input.vagueGoal,
          messages: input.messages.slice(-8),
          share: options.share(),
        });
        const parsed = parseChatReply(
          { reply: textField(payload, "reply") },
          [input.vagueGoal, ...input.messages.map((message) => message.content)].join("\n"),
        );
        if (!parsed || providerOf(payload) !== GEMINI_PROVIDER_ID) rejectShape();
        return { provider: GEMINI_PROVIDER_ID, disclaimer: String((payload as { disclaimer?: unknown }).disclaimer ?? ""), reply: parsed.reply };
      });
    },

    async generateGoalQuestions(input: GenerateGoalQuestionsInput): Promise<GenerateGoalQuestionsResult> {
      return gate(options.consent, () => demoGoalCoach.generateGoalQuestions(input), async () => {
        const payload = await post(fetchImpl, {
          consent: { remoteCoachEnabled: true },
          operation: "generateGoalQuestions",
          vagueGoal: input.vagueGoal,
          share: options.share(),
        });
        const parsed = parseGoalQuestions(payload);
        if (!parsed || providerOf(payload) !== GEMINI_PROVIDER_ID) rejectShape();
        return { provider: GEMINI_PROVIDER_ID, disclaimer: String((payload as { disclaimer?: unknown }).disclaimer ?? ""), questions: parsed.questions };
      });
    },

    async draftGoal(input): Promise<GoalDraft> {
      return gate(options.consent, () => demoGoalCoach.draftGoal(input), async () => {
        const payload = await post(fetchImpl, {
          consent: { remoteCoachEnabled: true },
          operation: "draftGoal",
          answers: input.answers,
          asOf: input.asOf,
          share: options.share(),
        });
        const draft = payload as GoalDraft;
        const price = priceTargetCents(input.answers.priceRange);
        const targetDate = resolvePlanningDate(input.answers.desiredDate, input.asOf);
        if (
          draft.source !== "gemini"
          || draft.targetCents !== price.targetCents
          || draft.cashBufferCents !== Math.round(price.targetCents / 10)
          || draft.startingBalanceCents !== 0
          || draft.targetDate !== targetDate
          || validateGoalDraft(draft).length > 0
        ) {
          rejectShape();
        }
        return draft;
      });
    },

    async explainForecast(input: ExplainForecastInput): Promise<ExplainForecastResult> {
      return gate(options.consent, () => demoGoalCoach.explainForecast(input), async () => {
        const forecast = toSharedForecast(input.goalName, input.targetDate ?? input.forecast.dateRange.end, input.cashBufferCents ?? 0, input.forecast);
        const payload = await post(fetchImpl, {
          consent: { remoteCoachEnabled: true },
          operation: "explainForecast",
          forecast,
          share: options.share(),
        });
        const parsed = parseExplanation(payload, forecast);
        if (!parsed || providerOf(payload) !== GEMINI_PROVIDER_ID) rejectShape();
        return { provider: GEMINI_PROVIDER_ID, disclaimer: String((payload as { disclaimer?: unknown }).disclaimer ?? ""), paragraphs: parsed.paragraphs };
      });
    },

    async suggestGoalAdjustment(input: SuggestGoalAdjustmentInput): Promise<GoalAdjustmentSuggestion> {
      return gate(options.consent, () => demoGoalCoach.suggestGoalAdjustment(input), async () => {
        const forecast = toSharedForecast(input.goalName, input.targetDate, input.cashBufferCents ?? 0, input.forecast);
        const payload = await post(fetchImpl, {
          consent: { remoteCoachEnabled: true },
          operation: "suggestGoalAdjustment",
          forecast,
          share: options.share(),
        });
        const parsed = parseAdjustment(payload, forecast);
        if (!parsed || providerOf(payload) !== GEMINI_PROVIDER_ID) rejectShape();
        if (parsed.proposedTargetDate !== null && parsed.proposedTargetDate !== forecast.forecastDate) rejectShape();
        return {
          provider: GEMINI_PROVIDER_ID,
          disclaimer: String((payload as { disclaimer?: unknown }).disclaimer ?? ""),
          summary: parsed.summary,
          rationale: parsed.rationale,
          proposedTargetDate: parsed.proposedTargetDate,
          requiresApproval: true,
        };
      });
    },
  };
}

async function gate<T>(consent: () => CoachConsent, demo: () => Promise<T>, remote: () => Promise<T>): Promise<T> {
  if (!consent().remoteCoachEnabled) return demo();
  try {
    return await remote();
  } catch (error) {
    if (error instanceof CoachRequestError && error.code === "invalid_model_output") throw error;
    return demo();
  }
}

async function post(fetchImpl: FetchLike, body: unknown): Promise<unknown> {
  const sanitized = sanitizeCoachRequest(body);
  if (!sanitized) throw new CoachRequestError("invalid_model_output", "The coach request was not sent because it did not match the expected shape.");
  const outbound = { consent: { remoteCoachEnabled: true as const }, ...sanitized };
  let response: Response;
  try {
    response = await fetchImpl("/api/coach", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(outbound),
    });
  } catch {
    throw new CoachRequestError("unavailable", "Gemini is unavailable, so the demo placeholder will be used.");
  }
  const payload = await response.json().catch(() => null);
  if (response.status === 422) {
    throw new CoachRequestError("invalid_model_output", "Gemini's reply was discarded because it did not match the expected shape. Nothing was saved.");
  }
  if (!response.ok || !payload) {
    throw new CoachRequestError("unavailable", "Gemini is unavailable, so the demo placeholder will be used.");
  }
  return payload;
}

function providerOf(payload: unknown): string | null {
  if (!payload || typeof payload !== "object" || !("provider" in payload)) return null;
  return (payload as { provider?: string }).provider ?? null;
}

function textField(payload: unknown, key: string): unknown {
  if (!payload || typeof payload !== "object") return null;
  return (payload as Record<string, unknown>)[key];
}

function rejectShape(): never {
  throw new CoachRequestError("invalid_model_output", "Gemini's reply was discarded because it did not match the expected shape. Nothing was saved.");
}

export function activeProviderId(consent: CoachConsent, availability: "checking" | "available" | "unavailable"): typeof GEMINI_PROVIDER_ID | typeof DEMO_PROVIDER_ID {
  return availability === "available" && consent.remoteCoachEnabled ? GEMINI_PROVIDER_ID : DEMO_PROVIDER_ID;
}
