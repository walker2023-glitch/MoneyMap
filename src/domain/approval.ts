import { DraftValidationError, validateGoalDraft } from "./draft";
import { isISODate } from "./dates";
import { createId } from "./ids";
import type { AuditEvent, Goal, GoalDraft } from "./types";

export { createId };

function snapshot(value: unknown): Record<string, unknown> {
  return JSON.parse(JSON.stringify(value)) as Record<string, unknown>;
}

/**
 * Turn an explicit approval into a goal and an audit event.
 * This function does not write to storage. Nothing is saved until the caller persists the result.
 */
export function approveGoalDraft(
  draft: GoalDraft,
  now: string,
  ids?: { goalId?: string; auditId?: string },
): { goal: Goal; auditEvent: AuditEvent } {
  const errors = validateGoalDraft(draft);
  if (errors.length > 0) throw new DraftValidationError(errors);
  const goal: Goal = {
    id: ids?.goalId ?? createId(),
    name: draft.name.trim(),
    description: draft.description.trim(),
    goalType: draft.goalType,
    targetCents: draft.targetCents,
    targetDate: draft.targetDate,
    startingBalanceCents: draft.startingBalanceCents,
    cashBufferCents: draft.cashBufferCents,
    priority: draft.priority,
    status: "active",
    origin: "approved-coach-draft",
    createdAt: now,
    updatedAt: now,
  };
  const auditEvent: AuditEvent = {
    id: ids?.auditId ?? createId(),
    action: "approve",
    entityType: "goal",
    entityId: goal.id,
    summary: draft.source === "gemini"
      ? `Approved “${goal.name}” from a Gemini coach draft. The goal is saved only because you approved it.`
      : `Approved “${goal.name}” from a demo coach draft. The goal is saved only because you approved it.`,
    createdAt: now,
    snapshot: snapshot({
      draftId: draft.id,
      provider: draft.source === "gemini" ? "gemini" : "demo-placeholder",
      assumptions: draft.assumptions,
      fieldSources: draft.fieldSources,
      answers: draft.answers,
      goal,
    }),
  };
  return { goal, auditEvent };
}

export function changeGoalTargetDate(
  goal: Goal,
  targetDate: string,
  now: string,
  auditId = createId(),
  provider: "demo-placeholder" | "gemini" = "demo-placeholder",
): { goal: Goal; auditEvent: AuditEvent } {
  if (!isISODate(targetDate)) throw new Error("Target date must be YYYY-MM-DD.");
  const updated: Goal = { ...goal, targetDate, updatedAt: now };
  const auditEvent: AuditEvent = {
    id: auditId,
    action: "approve",
    entityType: "goal",
    entityId: goal.id,
    summary: `Approved a target-date change for “${goal.name}” to ${targetDate}.`,
    createdAt: now,
    snapshot: snapshot({ before: { targetDate: goal.targetDate }, after: { targetDate }, provider }),
  };
  return { goal: updated, auditEvent };
}
