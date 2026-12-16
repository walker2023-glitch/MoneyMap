import { cashBufferCentsFor, inferGoalType, priceTargetCents, resolvePlanningDate } from "../domain/coachMath";
import { isISODate } from "../domain/dates";
import { createId } from "../domain/ids";
import { formatCents } from "../domain/money";
import type { CoachAnswers, DraftField, FieldSource, GoalDraft, GoalType } from "../domain/types";
import { GEMINI_DISCLAIMER, GEMINI_PROVIDER_ID, type ExplainForecastResult, type GenerateGoalQuestionsResult, type GoalAdjustmentSuggestion, type SendChatMessageResult } from "./types";
import { turnForAdjustment, turnForChat, turnForDraft, turnForExplain, turnForQuestions, type ModelTurn } from "./prompt";
import {
  CoachOutputError,
  parseAdjustment,
  parseChatReply,
  parseExplanation,
  parseGoalProposal,
  parseGoalQuestions,
  parseJsonObject,
} from "./schema";
import { contextFromShare, executeTool, isAllowedTool, type ToolDeclaration } from "./tools";
import type { SharePacket, SharedForecast } from "./privacy";

export type ModelStep = {
  type?: string;
  name?: string;
  id?: string;
  arguments?: unknown;
  content?: unknown;
  text?: string;
};

export type ModelCaller = (turn: Omit<ModelTurn, "input"> & { input: unknown }) => Promise<{ steps: ModelStep[] }>;

export type ChatMessageInput = { role: "user" | "coach"; content: string };

export type CoachOperationRequest =
  | { operation: "generateGoalQuestions"; vagueGoal: string; share: SharePacket }
  | { operation: "sendChatMessage"; vagueGoal: string; messages: ChatMessageInput[]; share: SharePacket }
  | { operation: "draftGoal"; answers: CoachAnswers; asOf: string; share: SharePacket }
  | { operation: "explainForecast"; forecast: SharedForecast; share: SharePacket }
  | { operation: "suggestGoalAdjustment"; forecast: SharedForecast; share: SharePacket };

export type CoachOperationResult =
  | GenerateGoalQuestionsResult
  | SendChatMessageResult
  | GoalDraft
  | ExplainForecastResult
  | GoalAdjustmentSuggestion;

const GEMINI_FIELDS: Record<DraftField, FieldSource> = {
  name: "gemini-suggestion",
  description: "gemini-suggestion",
  goalType: "gemini-suggestion",
  targetCents: "calculated",
  targetDate: "calculated",
  startingBalanceCents: "calculated",
  cashBufferCents: "calculated",
  priority: "gemini-suggestion",
  assumptions: "calculated",
};

export function buildGeminiDraft(proposalName: {
  name: string;
  description: string;
  goalType: GoalType;
  priority: number;
  notes: string[];
}, answers: CoachAnswers, asOf: string, id = createId()): GoalDraft {
  const price = priceTargetCents(answers.priceRange);
  const targetDate = resolvePlanningDate(answers.desiredDate, asOf);
  const targetCents = price.targetCents;
  const cashBufferCents = cashBufferCentsFor(targetCents);
  const inferred = inferGoalType(`${answers.vagueGoal} ${answers.useCase} ${proposalName.description}`);
  const goalType = proposalName.goalType;
  const priceLine = price.placeholder
    ? `No numeric price was provided, so MoneyMap's calculator used a placeholder target of ${formatCents(targetCents)}. This is not a live price.`
    : price.range
      ? `MoneyMap's calculator set the target to the top of the range you entered (${formatCents(targetCents)}). The model did not choose this amount.`
      : `MoneyMap's calculator set the target from the price you entered (${formatCents(targetCents)}). The model did not choose this amount.`;
  const dateLine = isISODate(answers.desiredDate)
    ? `Target date is the date you entered (${targetDate}).`
    : `The desired date could not be read, so MoneyMap's calculator used ${targetDate}.`;
  const assumptions = [
    priceLine,
    dateLine,
    goalType === inferred.goalType ? inferred.assumption : `Goal type is ${goalType}, checked against the allowed list.`,
    "Starting balance is $0.00 until you enter money already set aside.",
    `Cash buffer is ${formatCents(cashBufferCents)}, calculated as 10% of the target. Change it if you want a different reserve.`,
    ...proposalName.notes,
    "No live product research was done. Prices can change.",
    GEMINI_DISCLAIMER,
  ];
  return {
    id,
    source: "gemini",
    status: "draft",
    vagueGoal: answers.vagueGoal,
    answers,
    name: proposalName.name,
    description: proposalName.description,
    goalType,
    targetCents,
    targetDate,
    startingBalanceCents: 0,
    cashBufferCents,
    priority: proposalName.priority,
    assumptions,
    fieldSources: { ...GEMINI_FIELDS },
  };
}

function normalizeArgs(args: unknown): unknown {
  if (typeof args !== "string") return args;
  try {
    return JSON.parse(args) as unknown;
  } catch {
    return args;
  }
}

function textFromSteps(steps: ModelStep[]): string {
  const parts: string[] = [];
  for (const step of steps) {
    if (step.type !== "model_output" && step.type !== "text") continue;
    parts.push(contentToText(step.content ?? step.text));
  }
  return parts.join("\n").trim();
}

function contentToText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.map((part) => {
    if (typeof part === "string") return part;
    if (part && typeof part === "object" && "text" in part && typeof part.text === "string") return part.text;
    return "";
  }).join("");
}

async function complete(callModel: ModelCaller, turn: ModelTurn, context: ReturnType<typeof contextFromShare>): Promise<{ text: string; proposal: ReturnType<typeof parseGoalProposal> }> {
  const permitted = turn.tools.map((tool) => tool.name);
  let input: unknown = turn.input;
  const history: unknown[] = [{ type: "user_input", content: turn.input }];
  let proposal: ReturnType<typeof parseGoalProposal> = null;
  for (let round = 0; round < 3; round += 1) {
    const response = await callModel({ ...turn, input });
    const calls = response.steps.filter((step) => step.type === "function_call");
    if (calls.length === 0) {
      return { text: textFromSteps(response.steps), proposal };
    }
    if (calls.some((call) => !call.name || !isAllowedTool(call.name, permitted))) {
      throw new CoachOutputError("tool_not_allowed", "The model called a tool that is not allowed.");
    }
    const results: unknown[] = [];
    for (const call of calls) {
      const executed = executeTool(call.name ?? "", normalizeArgs(call.arguments), context, permitted);
      if (executed.proposal) proposal = executed.proposal;
      results.push({
        type: "function_result",
        name: call.name,
        call_id: call.id,
        result: [{ type: "text", text: JSON.stringify(executed.result) }],
      });
    }
    if (proposal) return { text: "", proposal };
    history.push(...response.steps, ...results);
    input = history;
  }
  throw new CoachOutputError("invalid_model_output", "The model did not finish within the tool limit.");
}

function userTextFor(request: CoachOperationRequest): string {
  if (request.operation === "sendChatMessage") {
    return [request.vagueGoal, ...request.messages.map((message) => message.content)].join("\n");
  }
  if (request.operation === "generateGoalQuestions" || request.operation === "draftGoal") {
    return request.operation === "draftGoal" ? request.answers.vagueGoal : request.vagueGoal;
  }
  return request.forecast.goalName;
}

export async function runCoachOperation(request: CoachOperationRequest, callModel: ModelCaller): Promise<CoachOperationResult> {
  const forecast = request.operation === "explainForecast" || request.operation === "suggestGoalAdjustment" ? request.forecast : null;
  const context = contextFromShare(request.share, forecast);
  const turn = turnFor(request);
  const completed = await complete(callModel, turn, context);
  if (request.operation === "generateGoalQuestions") {
    const parsed = parseModelJson(completed.text, parseGoalQuestions);
    return { provider: GEMINI_PROVIDER_ID, disclaimer: GEMINI_DISCLAIMER, questions: parsed.questions };
  }
  if (request.operation === "sendChatMessage") {
    const parsed = parseModelJson(completed.text, (value) => parseChatReply(value, userTextFor(request)));
    return { provider: GEMINI_PROVIDER_ID, disclaimer: GEMINI_DISCLAIMER, reply: parsed.reply };
  }
  if (request.operation === "draftGoal") {
    const proposal = completed.proposal ?? parseModelJson(completed.text, parseGoalProposal);
    return buildGeminiDraft(proposal, request.answers, request.asOf);
  }
  if (request.operation === "explainForecast") {
    const parsed = parseModelJson(completed.text, (value) => parseExplanation(value, request.forecast));
    return { provider: GEMINI_PROVIDER_ID, disclaimer: GEMINI_DISCLAIMER, paragraphs: parsed.paragraphs };
  }
  const parsed = parseModelJson(completed.text, (value) => parseAdjustment(value, request.forecast));
  return {
    provider: GEMINI_PROVIDER_ID,
    disclaimer: GEMINI_DISCLAIMER,
    summary: parsed.summary,
    rationale: parsed.rationale,
    proposedTargetDate: parsed.proposedTargetDate,
    requiresApproval: true,
  };
}

function turnFor(request: CoachOperationRequest): ModelTurn {
  if (request.operation === "generateGoalQuestions") return turnForQuestions(request.vagueGoal, request.share);
  if (request.operation === "sendChatMessage") return turnForChat(request.vagueGoal, request.messages, request.share);
  if (request.operation === "draftGoal") return turnForDraft(request.answers, request.share);
  if (request.operation === "explainForecast") return turnForExplain(request.forecast);
  return turnForAdjustment(request.forecast);
}

function parseModelJson<T>(text: string, parse: (value: unknown) => T | null): T {
  try {
    const parsed = parse(parseJsonObject(text));
    if (!parsed) throw new CoachOutputError("invalid_model_output", "The model reply did not match the expected shape.");
    return parsed;
  } catch (error) {
    if (error instanceof CoachOutputError) throw error;
    throw new CoachOutputError("invalid_model_output", "The model reply did not match the expected shape.");
  }
}

export function emptyShare(): SharePacket {
  return { goals: null, assumptions: null };
}

export type { ToolDeclaration };
