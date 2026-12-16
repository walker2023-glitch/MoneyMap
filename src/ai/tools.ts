import { CoachOutputError, parseGoalProposal, type GoalProposal } from "./schema";
import type { SharePacket, SharedAssumption, SharedForecast, SharedGoalSummary } from "./privacy";

export const TOOL_ALLOWLIST = [
  "readSharedGoals",
  "readSharedAssumptions",
  "readCalculatedForecast",
  "proposeGoalDraft",
] as const;

export type ToolName = (typeof TOOL_ALLOWLIST)[number];

export type ToolDeclaration = {
  type: "function";
  name: ToolName;
  description: string;
  parameters: {
    type: "object";
    properties: Record<string, unknown>;
    required: string[];
  };
};

export type ToolContext = {
  goals: SharedGoalSummary[] | null;
  assumptions: SharedAssumption[] | null;
  forecast: SharedForecast | null;
};

const READ_GOALS: ToolDeclaration = {
  type: "function",
  name: "readSharedGoals",
  description: "Read goal summaries the user chose to share. Returns shared:false when they did not. Does not save or edit anything.",
  parameters: { type: "object", properties: {}, required: [] },
};

const READ_ASSUMPTIONS: ToolDeclaration = {
  type: "function",
  name: "readSharedAssumptions",
  description: "Read monthly assumption summaries the user chose to share. Returns shared:false when they did not. Does not save or edit anything.",
  parameters: { type: "object", properties: {}, required: [] },
};

const READ_FORECAST: ToolDeclaration = {
  type: "function",
  name: "readCalculatedForecast",
  description: "Read the forecast MoneyMap already calculated. Do not recompute these amounts. Does not save or edit anything.",
  parameters: { type: "object", properties: {}, required: [] },
};

const PROPOSE_DRAFT: ToolDeclaration = {
  type: "function",
  name: "proposeGoalDraft",
  description: "Propose a goal draft. This does not save the goal. Do not include prices, dates, or cent amounts. MoneyMap calculates those from the user's answers.",
  parameters: {
    type: "object",
    properties: {
      name: { type: "string" },
      description: { type: "string" },
      goalType: { type: "string", enum: ["purchase", "travel", "emergency", "debt", "other"] },
      priority: { type: "integer" },
      notes: { type: "array", items: { type: "string" } },
    },
    required: ["name", "description", "goalType", "priority", "notes"],
  },
};

export function toolsFor(operation: "sendChatMessage" | "generateGoalQuestions" | "draftGoal" | "explainForecast" | "suggestGoalAdjustment"): ToolDeclaration[] {
  if (operation === "draftGoal") return [READ_GOALS, READ_ASSUMPTIONS, PROPOSE_DRAFT];
  if (operation === "explainForecast" || operation === "suggestGoalAdjustment") return [READ_FORECAST];
  return [READ_GOALS, READ_ASSUMPTIONS];
}

export function isAllowedTool(name: string, permitted: readonly string[]): name is ToolName {
  return (TOOL_ALLOWLIST as readonly string[]).includes(name) && permitted.includes(name);
}

export type ToolExecution = {
  result: unknown;
  proposal: GoalProposal | null;
};

export function executeTool(name: string, args: unknown, context: ToolContext, permitted: readonly string[]): ToolExecution {
  if (!isAllowedTool(name, permitted)) {
    throw new CoachOutputError("tool_not_allowed", "The model called a tool that is not allowed.");
  }
  if (name === "readSharedGoals") {
    if (!context.goals) return { result: { shared: false, goals: [] }, proposal: null };
    return { result: { shared: true, goals: context.goals }, proposal: null };
  }
  if (name === "readSharedAssumptions") {
    if (!context.assumptions) return { result: { shared: false, assumptions: [] }, proposal: null };
    return { result: { shared: true, assumptions: context.assumptions }, proposal: null };
  }
  if (name === "readCalculatedForecast") {
    if (!context.forecast) return { result: { shared: false }, proposal: null };
    return { result: { shared: true, forecast: context.forecast }, proposal: null };
  }
  const proposal = parseGoalProposal(args);
  if (!proposal) {
    throw new CoachOutputError("invalid_model_output", "The draft proposal did not match the expected shape.");
  }
  return { result: { saved: false, accepted: true }, proposal };
}

export function contextFromShare(share: SharePacket, forecast: SharedForecast | null): ToolContext {
  return { goals: share.goals, assumptions: share.assumptions, forecast };
}
