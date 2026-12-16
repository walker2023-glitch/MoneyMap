import type { ForecastResult } from "../domain/forecast";
import type { CoachAnswers, GoalDraft, GoalQuestion } from "../domain/types";

/**
 * Provider-neutral goal coach.
 * The UI depends on this interface. A future provider implements the same five methods.
 * The demo adapter must identify itself as a placeholder and must not claim a real model is connected.
 */
export interface GoalCoachProvider {
  sendChatMessage(input: SendChatMessageInput): Promise<SendChatMessageResult>;
  generateGoalQuestions(input: GenerateGoalQuestionsInput): Promise<GenerateGoalQuestionsResult>;
  draftGoal(input: DraftGoalInput): Promise<GoalDraft>;
  explainForecast(input: ExplainForecastInput): Promise<ExplainForecastResult>;
  suggestGoalAdjustment(input: SuggestGoalAdjustmentInput): Promise<GoalAdjustmentSuggestion>;
}

export type ChatTurn = { role: "user" | "coach"; content: string };

export type SendChatMessageInput = {
  vagueGoal: string;
  messages: ChatTurn[];
};

export type ProviderId = "demo-placeholder" | "gemini";

export type SendChatMessageResult = {
  provider: ProviderId;
  disclaimer: string;
  reply: string;
};

export type GenerateGoalQuestionsInput = {
  vagueGoal: string;
};

export type GenerateGoalQuestionsResult = {
  provider: ProviderId;
  disclaimer: string;
  questions: GoalQuestion[];
};

export type DraftGoalInput = {
  answers: CoachAnswers;
  asOf: string;
};

export type ExplainForecastInput = {
  goalName: string;
  forecast: ForecastResult;
  targetDate?: string;
  cashBufferCents?: number;
};

export type ExplainForecastResult = {
  provider: ProviderId;
  disclaimer: string;
  paragraphs: string[];
};

export type SuggestGoalAdjustmentInput = {
  goalName: string;
  targetDate: string;
  forecast: ForecastResult;
  cashBufferCents?: number;
};

export type GoalAdjustmentSuggestion = {
  provider: ProviderId;
  disclaimer: string;
  summary: string;
  rationale: string;
  proposedTargetDate: string | null;
  requiresApproval: true;
};

export const DEMO_PROVIDER_ID = "demo-placeholder" as const;
export const GEMINI_PROVIDER_ID = "gemini" as const;

export const DEMO_DISCLAIMER =
  "Demo placeholder. No AI provider is connected, and this was not produced by a real model.";

export const GEMINI_DISCLAIMER =
  "Gemini suggestion from gemini-4-hydrogen. Planning assistance, not financial or investment advice. Nothing was saved. Amounts come from MoneyMap's calculator, not from the model.";
