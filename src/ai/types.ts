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

export type SendChatMessageResult = {
  provider: "demo-placeholder";
  disclaimer: string;
  reply: string;
};

export type GenerateGoalQuestionsInput = {
  vagueGoal: string;
};

export type GenerateGoalQuestionsResult = {
  provider: "demo-placeholder";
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
};

export type ExplainForecastResult = {
  provider: "demo-placeholder";
  disclaimer: string;
  paragraphs: string[];
};

export type SuggestGoalAdjustmentInput = {
  goalName: string;
  targetDate: string;
  forecast: ForecastResult;
};

export type GoalAdjustmentSuggestion = {
  provider: "demo-placeholder";
  disclaimer: string;
  summary: string;
  rationale: string;
  proposedTargetDate: string | null;
  requiresApproval: true;
};

export const DEMO_PROVIDER_ID = "demo-placeholder" as const;

export const DEMO_DISCLAIMER =
  "Demo placeholder. No AI provider is connected, and this was not produced by a real model.";
