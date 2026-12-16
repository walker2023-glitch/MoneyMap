import { formatCents } from "../domain/money";
import type { CoachAnswers } from "../domain/types";
import type { SharePacket, SharedForecast } from "./privacy";
import { forecastMoneyText } from "./schema";
import { toolsFor, type ToolDeclaration } from "./tools";

export const COACH_SYSTEM = [
  "You are MoneyMap's goal coach.",
  "You provide planning assistance, not financial, investment, tax, or legal advice.",
  "If asked what to invest in, which stocks, funds, or crypto to buy, or how to allocate a portfolio, refuse. Say you cannot give investment advice.",
  "You never save, delete, or edit data. You never calculate money. Dollar amounts are computed by the app.",
  "You may call only the tools in this request. If a tool says data was not shared, say you do not have it.",
  "Do not invent transactions or account details.",
  "When the task asks for JSON, return one JSON object and no markdown.",
].join(" ");

export type CoachOperationName =
  | "sendChatMessage"
  | "generateGoalQuestions"
  | "draftGoal"
  | "explainForecast"
  | "suggestGoalAdjustment";

export type ModelTurn = {
  system: string;
  input: string;
  tools: ToolDeclaration[];
};

function shareLines(share: SharePacket): string {
  const goals = share.goals
    ? `Shared goal summaries: ${JSON.stringify(share.goals)}`
    : "Goal summaries were not shared.";
  const assumptions = share.assumptions
    ? `Shared monthly assumptions: ${JSON.stringify(share.assumptions)}`
    : "Monthly assumptions were not shared.";
  return `${goals}\n${assumptions}`;
}

function forecastLines(forecast: SharedForecast): string {
  const amounts = forecastMoneyText(forecast).join(", ");
  return [
    `Calculated forecast for ${forecast.goalName}. Copy these figures exactly: ${amounts}.`,
    `Target date ${forecast.targetDate}. Forecast date ${forecast.forecastDate ?? "none"}.`,
    `Months to goal ${forecast.monthsToGoal ?? "none"}. On track ${forecast.onTrack ? "yes" : "no"}. Confidence ${forecast.confidence}.`,
    `Window ${forecast.dateRange.start} through ${forecast.dateRange.end}.`,
    forecast.warning ? `Warning: ${forecast.warning}` : "No forecast warning.",
    `Balance ${formatCents(forecast.goalBalanceCents)}. Target ${formatCents(forecast.targetCents)}. Remaining ${formatCents(forecast.remainingCents)}.`,
  ].join(" ");
}

export function turnForQuestions(vagueGoal: string, share: SharePacket): ModelTurn {
  return {
    system: COACH_SYSTEM,
    tools: toolsFor("generateGoalQuestions"),
    input: [
      `Vague goal: ${vagueGoal}`,
      shareLines(share),
      "Ask the clarifying questions as JSON.",
      '{"questions":[{"id":"useCase","prompt":"...","hint":"..."},{"id":"osOrModel","prompt":"...","hint":"..."},{"id":"performanceNeeds","prompt":"...","hint":"..."},{"id":"priceRange","prompt":"...","hint":"..."},{"id":"desiredDate","prompt":"...","hint":"..."}]}',
      "Cover use, operating system or model, performance, price range, and desired date. Do not include dollar amounts.",
    ].join("\n"),
  };
}

export function turnForChat(vagueGoal: string, messages: { role: string; content: string }[], share: SharePacket): ModelTurn {
  const transcript = messages.map((message) => `${message.role}: ${message.content}`).join("\n");
  return {
    system: COACH_SYSTEM,
    tools: toolsFor("sendChatMessage"),
    input: [
      `Vague goal: ${vagueGoal}`,
      shareLines(share),
      "Conversation:",
      transcript || "(no messages yet)",
      'Reply as JSON: {"reply":"..."}',
      "Do not say you saved anything. Planning assistance only.",
    ].join("\n"),
  };
}

export function turnForDraft(answers: CoachAnswers, share: SharePacket): ModelTurn {
  return {
    system: COACH_SYSTEM,
    tools: toolsFor("draftGoal"),
    input: [
      "Propose a draft by calling proposeGoalDraft.",
      "Do not include prices, dates, or cent amounts in the tool arguments.",
      `Vague goal: ${answers.vagueGoal}`,
      `Use: ${answers.useCase}`,
      `Preference: ${answers.osOrModel}`,
      `Performance: ${answers.performanceNeeds}`,
      "The app will calculate the target from the user's price range. Do not repeat the price.",
      shareLines(share),
    ].join("\n"),
  };
}

export function turnForExplain(forecast: SharedForecast): ModelTurn {
  return {
    system: COACH_SYSTEM,
    tools: toolsFor("explainForecast"),
    input: [
      forecastLines(forecast),
      'Explain the forecast as JSON: {"paragraphs":["..."]}.',
      "Use only the calculated dollar amounts above. Do not invent a different amount.",
    ].join("\n"),
  };
}

export function turnForAdjustment(forecast: SharedForecast): ModelTurn {
  return {
    system: COACH_SYSTEM,
    tools: toolsFor("suggestGoalAdjustment"),
    input: [
      forecastLines(forecast),
      `The only date you may propose is ${forecast.forecastDate ?? "null"}. Use null if you are not proposing a change.`,
      'Respond as JSON: {"summary":"...","rationale":"...","proposedTargetDate":null}.',
      "State that nothing is saved until the user approves. Use only the calculated dollar amounts.",
    ].join("\n"),
  };
}
