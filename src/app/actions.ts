import { formatCents } from "../domain/money";
import { changeGoalTargetDate, createId } from "../domain/approval";
import { approveGoalDraft } from "../domain/approval";
import {
  DraftValidationError,
  validateAssumption,
  validateGoalInput,
  validateTransaction,
  type AssumptionInput,
  type GoalInput,
} from "../domain/draft";
import type {
  AppData,
  AuditEvent,
  BudgetAssumption,
  ChatSession,
  Goal,
  GoalDraft,
  GoalStatus,
  Transaction,
} from "../domain/types";
import { loadAll, writeAtomically } from "../persistence/repository";

function nowIso(): string {
  return new Date().toISOString();
}

function describeTransaction(type: Transaction["type"]): string {
  const article = type === "expense" || type === "income" ? "an" : "a";
  return `${article} ${type}`;
}

function audit(partial: Omit<AuditEvent, "id" | "createdAt"> & { id?: string; createdAt?: string }, now: string): AuditEvent {
  return {
    id: partial.id ?? createId(),
    createdAt: partial.createdAt ?? now,
    action: partial.action,
    entityType: partial.entityType,
    entityId: partial.entityId,
    summary: partial.summary,
    snapshot: partial.snapshot,
  };
}

export async function saveCoachSession(session: ChatSession): Promise<AppData> {
  await writeAtomically([{ type: "put", store: "chatSessions", value: session }]);
  return loadAll();
}

export async function approveCoachDraft(session: ChatSession, draft: GoalDraft): Promise<AppData> {
  const existing = await loadAll();
  const alreadyApproved = existing.auditEvents.some((event) => event.snapshot.draftId === draft.id);
  if ((session.phase === "approved" && session.approvedGoalId) || alreadyApproved) return existing;

  const now = nowIso();
  const { goal, auditEvent } = approveGoalDraft(draft, now);
  const updatedSession: ChatSession = {
    ...session,
    draft,
    phase: "approved",
    approvedGoalId: goal.id,
    updatedAt: now,
    messages: [
      ...session.messages,
      {
        id: createId(),
        role: "system",
        origin: "system",
        content: `You approved “${goal.name}”. It is now saved on this device, and an audit event was recorded.`,
        createdAt: now,
      },
    ],
  };
  await writeAtomically([
    { type: "put", store: "goals", value: goal },
    { type: "put", store: "auditEvents", value: auditEvent },
    { type: "put", store: "chatSessions", value: updatedSession },
  ]);
  return loadAll();
}

export async function createManualGoal(input: GoalInput): Promise<AppData> {
  const errors = validateGoalInput(input);
  if (errors.length > 0) throw new DraftValidationError(errors);
  const now = nowIso();
  const goal: Goal = {
    id: createId(),
    name: input.name.trim(),
    description: input.description.trim(),
    goalType: input.goalType,
    targetCents: input.targetCents,
    targetDate: input.targetDate,
    startingBalanceCents: input.startingBalanceCents,
    cashBufferCents: input.cashBufferCents,
    priority: input.priority,
    status: "active",
    origin: "manual",
    createdAt: now,
    updatedAt: now,
  };
  const event = audit({
    action: "create",
    entityType: "goal",
    entityId: goal.id,
    summary: `Saved “${goal.name}” from the goal form.`,
    snapshot: { goal },
  }, now);
  await writeAtomically([
    { type: "put", store: "goals", value: goal },
    { type: "put", store: "auditEvents", value: event },
  ]);
  return loadAll();
}

export async function updateGoal(goal: Goal, patch: Partial<GoalInput> & { status?: GoalStatus }): Promise<AppData> {
  const nextInput: GoalInput = {
    name: patch.name ?? goal.name,
    description: patch.description ?? goal.description,
    goalType: patch.goalType ?? goal.goalType,
    targetCents: patch.targetCents ?? goal.targetCents,
    targetDate: patch.targetDate ?? goal.targetDate,
    startingBalanceCents: patch.startingBalanceCents ?? goal.startingBalanceCents,
    cashBufferCents: patch.cashBufferCents ?? goal.cashBufferCents,
    priority: patch.priority ?? goal.priority,
  };
  const errors = validateGoalInput(nextInput);
  if (errors.length > 0) throw new DraftValidationError(errors);
  const now = nowIso();
  const updated: Goal = {
    ...goal,
    ...nextInput,
    description: nextInput.description,
    status: patch.status ?? goal.status,
    updatedAt: now,
  };
  const event = audit({
    action: "update",
    entityType: "goal",
    entityId: goal.id,
    summary: `Updated “${updated.name}”.`,
    snapshot: { before: goal, after: updated },
  }, now);
  await writeAtomically([
    { type: "put", store: "goals", value: updated },
    { type: "put", store: "auditEvents", value: event },
  ]);
  return loadAll();
}

export async function approveTargetDateChange(
  goal: Goal,
  targetDate: string,
  provider: "demo-placeholder" | "gemini" = "demo-placeholder",
): Promise<AppData> {
  const now = nowIso();
  const result = changeGoalTargetDate(goal, targetDate, now, undefined, provider);
  await writeAtomically([
    { type: "put", store: "goals", value: result.goal },
    { type: "put", store: "auditEvents", value: result.auditEvent },
  ]);
  return loadAll();
}

export async function deleteGoal(goalId: string): Promise<AppData> {
  const data = await loadAll();
  const goal = data.goals.find((item) => item.id === goalId);
  if (!goal) return data;
  const now = nowIso();
  const event = audit({
    action: "delete",
    entityType: "goal",
    entityId: goalId,
    summary: `Deleted “${goal.name}”.`,
    snapshot: { goal },
  }, now);
  await writeAtomically([
    { type: "delete", store: "goals", id: goalId },
    { type: "put", store: "auditEvents", value: event },
  ]);
  return loadAll();
}

export type TransactionInput = {
  type: Transaction["type"];
  amountCents: number;
  date: string;
  category: string;
  description: string;
  goalId?: string;
  irregular: boolean;
  expected: boolean;
  recurrence?: Transaction["recurrence"];
};

function toTransaction(input: TransactionInput, id: string, createdAt: string, updatedAt: string): Transaction {
  const errors = validateTransaction({ ...input, goalId: input.goalId });
  if (errors.length > 0) throw new DraftValidationError(errors);
  const transaction: Transaction = {
    id,
    type: input.type,
    amountCents: input.amountCents,
    date: input.date,
    category: input.category.trim() || "Savings",
    description: input.description.trim(),
    irregular: input.irregular,
    expected: input.expected,
    createdAt,
    updatedAt,
  };
  if (input.goalId) transaction.goalId = input.goalId;
  if (input.recurrence) transaction.recurrence = input.recurrence;
  return transaction;
}

export async function createTransaction(input: TransactionInput): Promise<AppData> {
  const now = nowIso();
  const transaction = toTransaction(input, createId(), now, now);
  const event = audit({
    action: "create",
    entityType: "transaction",
    entityId: transaction.id,
    summary: `Saved ${describeTransaction(transaction.type)} of ${formatCents(transaction.amountCents)}.`,
    snapshot: { transaction },
  }, now);
  await writeAtomically([
    { type: "put", store: "transactions", value: transaction },
    { type: "put", store: "auditEvents", value: event },
  ]);
  return loadAll();
}

export async function updateTransaction(transactionId: string, input: TransactionInput): Promise<AppData> {
  const data = await loadAll();
  const current = data.transactions.find((item) => item.id === transactionId);
  if (!current) throw new DraftValidationError(["That transaction is no longer on this device."]);
  const now = nowIso();
  const transaction = toTransaction(input, current.id, current.createdAt, now);
  const event = audit({
    action: "update",
    entityType: "transaction",
    entityId: transaction.id,
    summary: `Updated ${describeTransaction(transaction.type)} to ${formatCents(transaction.amountCents)}.`,
    snapshot: { before: current, after: transaction },
  }, now);
  await writeAtomically([
    { type: "put", store: "transactions", value: transaction },
    { type: "put", store: "auditEvents", value: event },
  ]);
  return loadAll();
}

export async function deleteTransaction(transactionId: string): Promise<AppData> {
  const data = await loadAll();
  const transaction = data.transactions.find((item) => item.id === transactionId);
  if (!transaction) return data;
  const now = nowIso();
  const event = audit({
    action: "delete",
    entityType: "transaction",
    entityId: transactionId,
    summary: `Deleted ${describeTransaction(transaction.type)} of ${formatCents(transaction.amountCents)}.`,
    snapshot: { transaction },
  }, now);
  await writeAtomically([
    { type: "delete", store: "transactions", id: transactionId },
    { type: "put", store: "auditEvents", value: event },
  ]);
  return loadAll();
}

export async function createAssumption(input: AssumptionInput): Promise<AppData> {
  const errors = validateAssumption(input);
  if (errors.length > 0) throw new DraftValidationError(errors);
  const now = nowIso();
  const assumption: BudgetAssumption = {
    id: createId(),
    kind: input.kind,
    label: input.label.trim(),
    category: input.category.trim(),
    monthlyAmountCents: input.monthlyAmountCents,
    notes: input.notes.trim(),
    createdAt: now,
    updatedAt: now,
  };
  const event = audit({
    action: "create",
    entityType: "assumption",
    entityId: assumption.id,
    summary: `Saved the “${assumption.label}” assumption.`,
    snapshot: { assumption },
  }, now);
  await writeAtomically([
    { type: "put", store: "assumptions", value: assumption },
    { type: "put", store: "auditEvents", value: event },
  ]);
  return loadAll();
}

export async function deleteAssumption(assumptionId: string): Promise<AppData> {
  const data = await loadAll();
  const assumption = data.assumptions.find((item) => item.id === assumptionId);
  if (!assumption) return data;
  const now = nowIso();
  const event = audit({
    action: "delete",
    entityType: "assumption",
    entityId: assumptionId,
    summary: `Deleted the “${assumption.label}” assumption.`,
    snapshot: { assumption },
  }, now);
  await writeAtomically([
    { type: "delete", store: "assumptions", id: assumptionId },
    { type: "put", store: "auditEvents", value: event },
  ]);
  return loadAll();
}

export async function deleteChatSession(sessionId: string): Promise<AppData> {
  await writeAtomically([{ type: "delete", store: "chatSessions", id: sessionId }]);
  return loadAll();
}

export async function deleteChatMessage(sessionId: string, messageId: string): Promise<AppData> {
  const data = await loadAll();
  const session = data.chatSessions.find((item) => item.id === sessionId);
  if (!session) return data;
  const updated: ChatSession = {
    ...session,
    messages: session.messages.filter((message) => message.id !== messageId),
    updatedAt: nowIso(),
  };
  await writeAtomically([{ type: "put", store: "chatSessions", value: updated }]);
  return loadAll();
}

export async function deleteAllChatSessions(): Promise<AppData> {
  const data = await loadAll();
  await writeAtomically(data.chatSessions.map((session) => ({ type: "delete" as const, store: "chatSessions" as const, id: session.id })));
  return loadAll();
}
