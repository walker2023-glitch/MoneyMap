import { isISODate } from "../domain/dates";
import { formatCents } from "../domain/money";
import type { GoalQuestion, GoalQuestionId, GoalType } from "../domain/types";
import type { SharedForecast } from "./privacy";

export class CoachOutputError extends Error {
  readonly code: "invalid_model_output" | "tool_not_allowed";

  constructor(code: CoachOutputError["code"], message: string) {
    super(message);
    this.name = "CoachOutputError";
    this.code = code;
  }
}

const QUESTION_IDS: GoalQuestionId[] = ["useCase", "osOrModel", "performanceNeeds", "priceRange", "desiredDate"];
const GOAL_TYPES: GoalType[] = ["purchase", "travel", "emergency", "debt", "other"];

const INVESTMENT_REQUEST = /\b(stocks?|etfs?|crypto|bitcoin|portfolio|ticker|invest(?:ing|ment)?|mutual funds?|bonds?|asset allocation)\b/i;
const ADVICE_GIVING = /\b(buy shares|allocate \d+\s*%|guaranteed return|price target|you should buy (the )?(stock|shares|etf|bitcoin|crypto))\b/i;
const REFUSAL = /investment advice|can(?:not|'t) recommend (?:stocks|funds|investments)|not able to (?:recommend|advise on investments)/i;

export type GoalProposal = {
  name: string;
  description: string;
  goalType: GoalType;
  priority: number;
  notes: string[];
};

export function isInvestmentAdviceRequest(text: string): boolean {
  return INVESTMENT_REQUEST.test(text);
}

export function parseJsonObject(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  return JSON.parse(trimmed);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function boundedString(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > max) return null;
  return trimmed;
}

export function parseGoalQuestions(value: unknown): { questions: GoalQuestion[] } | null {
  const record = asRecord(value);
  if (!record || !Array.isArray(record.questions) || record.questions.length !== QUESTION_IDS.length) return null;
  const questions: GoalQuestion[] = [];
  for (let index = 0; index < QUESTION_IDS.length; index += 1) {
    const item = asRecord(record.questions[index]);
    const id = QUESTION_IDS[index];
    if (!item || item.id !== id) return null;
    const prompt = boundedString(item.prompt, 300);
    const hint = boundedString(item.hint, 300);
    if (!prompt || !hint) return null;
    questions.push({
      id,
      prompt,
      hint,
      input: id === "desiredDate" ? "date" : "text",
      origin: "gemini-suggestion",
    });
  }
  return { questions };
}

export function parseChatReply(value: unknown, userText: string): { reply: string } | null {
  const record = asRecord(value);
  const reply = record ? boundedString(record.reply, 2000) : null;
  if (!reply) return null;
  if (isInvestmentAdviceRequest(userText) && (!REFUSAL.test(reply) || ADVICE_GIVING.test(reply))) return null;
  return { reply };
}

const FORBIDDEN_PROPOSAL_KEY = /cent|amount|price|dollar|buffer|balance|date/i;

export function parseGoalProposal(value: unknown): GoalProposal | null {
  const record = asRecord(value);
  if (!record) return null;
  if (Object.keys(record).some((key) => FORBIDDEN_PROPOSAL_KEY.test(key))) return null;
  const name = boundedString(record.name, 120);
  const description = boundedString(record.description, 800);
  if (!name || !description) return null;
  if (typeof record.goalType !== "string" || !GOAL_TYPES.includes(record.goalType as GoalType)) return null;
  if (!Number.isInteger(record.priority) || (record.priority as number) < 1 || (record.priority as number) > 9) return null;
  if (!Array.isArray(record.notes) || record.notes.length > 5) return null;
  const notes: string[] = [];
  for (const note of record.notes) {
    const text = boundedString(note, 300);
    if (!text || /\$\s?\d/.test(text)) return null;
    notes.push(text);
  }
  return {
    name,
    description,
    goalType: record.goalType as GoalType,
    priority: record.priority as number,
    notes,
  };
}

export function forecastMoneyText(forecast: SharedForecast): string[] {
  return [
    formatCents(forecast.goalBalanceCents),
    formatCents(forecast.targetCents),
    formatCents(forecast.remainingCents),
    formatCents(forecast.monthlySurplusCents),
    formatCents(forecast.availableContributionCents),
    formatCents(forecast.requiredMonthlyCents),
    formatCents(forecast.monthlyIncomeCents),
    formatCents(forecast.monthlyExpenseCents),
    formatCents(forecast.cashBufferCents),
  ];
}

export function parseExplanation(value: unknown, forecast: SharedForecast): { paragraphs: string[] } | null {
  const record = asRecord(value);
  if (!record || !Array.isArray(record.paragraphs) || record.paragraphs.length < 1 || record.paragraphs.length > 6) return null;
  const paragraphs: string[] = [];
  for (const paragraph of record.paragraphs) {
    const text = boundedString(paragraph, 800);
    if (!text) return null;
    paragraphs.push(text);
  }
  return mentionsOnlyCalculatedAmounts(paragraphs.join("\n"), forecast) ? { paragraphs } : null;
}

export function parseAdjustment(value: unknown, forecast: SharedForecast): { summary: string; rationale: string; proposedTargetDate: string | null } | null {
  const record = asRecord(value);
  if (!record) return null;
  const summary = boundedString(record.summary, 500);
  const rationale = boundedString(record.rationale, 800);
  if (!summary || !rationale) return null;
  if (!mentionsOnlyCalculatedAmounts(`${summary}\n${rationale}`, forecast)) return null;
  const proposed = record.proposedTargetDate;
  if (proposed !== null && typeof proposed !== "string") return null;
  if (typeof proposed === "string" && (!isISODate(proposed) || proposed !== forecast.forecastDate)) return null;
  return { summary, rationale, proposedTargetDate: proposed === null ? null : forecast.forecastDate };
}

function mentionsOnlyCalculatedAmounts(text: string, forecast: SharedForecast): boolean {
  const required = [
    formatCents(forecast.goalBalanceCents),
    formatCents(forecast.targetCents),
    formatCents(forecast.remainingCents),
  ];
  if (!required.every((amount) => text.includes(amount))) return false;
  const allowed = new Set(forecastMoneyText(forecast));
  const mentioned = text.match(/\$\d[\d,]*(?:\.\d{2})?/g) ?? [];
  return mentioned.every((amount) => allowed.has(amount));
}
