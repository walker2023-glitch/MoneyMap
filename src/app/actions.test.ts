import { describe, expect, it } from "vitest";
import { goalCoach } from "../ai/service";
import type { ChatSession, GoalDraft } from "../domain/types";
import { loadAll } from "../persistence/repository";
import { approveCoachDraft, approveTargetDateChange, createManualGoal, createTransaction, deleteChatMessage, deleteChatSession, deleteTransaction, saveCoachSession } from "./actions";

const answers = {
  vagueGoal: "Buy a computer",
  useCase: "Photo editing",
  osOrModel: "MacBook",
  performanceNeeds: "16 GB memory",
  priceRange: "$1,500",
  desiredDate: "2027-06-01",
};

function sessionFor(draft: GoalDraft | null, phase: ChatSession["phase"] = "draft"): ChatSession {
  return {
    id: "session-1",
    title: "Buy a computer",
    phase,
    provider: "demo-placeholder",
    questions: [],
    answers,
    draft,
    approvedGoalId: null,
    messages: [{ id: "m1", role: "user", origin: "user", content: "Buy a computer", createdAt: "2026-12-16T00:00:00.000Z" }],
    createdAt: "2026-12-16T00:00:00.000Z",
    updatedAt: "2026-12-16T00:00:00.000Z",
  };
}

describe("approval workflow", () => {
  it("does not save a goal before approval, then saves the goal and an audit event together", async () => {
    const draft = await goalCoach.draftGoal({ answers, asOf: "2026-12-16" });
    const session = sessionFor(draft);
    await saveCoachSession(session);

    const beforeApproval = await loadAll();
    expect(beforeApproval.goals).toEqual([]);
    expect(beforeApproval.auditEvents).toEqual([]);
    expect(beforeApproval.chatSessions).toHaveLength(1);
    expect(beforeApproval.chatSessions[0].draft?.id).toBe(draft.id);

    const saved = await approveCoachDraft(session, draft);
    expect(saved.goals).toHaveLength(1);
    expect(saved.goals[0]).toMatchObject({
      name: "Buy a computer",
      origin: "approved-coach-draft",
      targetCents: 150000,
      status: "active",
    });
    expect(saved.auditEvents).toHaveLength(1);
    expect(saved.auditEvents[0]).toMatchObject({ action: "approve", entityType: "goal", entityId: saved.goals[0].id });
    expect(saved.chatSessions[0]).toMatchObject({ phase: "approved", approvedGoalId: saved.goals[0].id });

    const again = await approveCoachDraft(saved.chatSessions[0], draft);
    expect(again.goals).toHaveLength(1);
    expect(again.auditEvents).toHaveLength(1);
  });

  it("does not apply a suggested target date until that change is approved", async () => {
    const created = await createManualGoal({
      name: "Camera",
      description: "Used body",
      goalType: "purchase",
      targetCents: 500000,
      targetDate: "2027-01-16",
      startingBalanceCents: 0,
      cashBufferCents: 0,
      priority: 1,
    });
    const goal = created.goals[0];
    const { forecastGoal } = await import("../domain/forecast");
    const forecast = forecastGoal({
      goal,
      transactions: [],
      assumptions: [
        { id: "pay", kind: "income", label: "Pay", category: "Income", monthlyAmountCents: 20000, notes: "", createdAt: "", updatedAt: "" },
        { id: "rent", kind: "recurring-expense", label: "Rent", category: "Housing", monthlyAmountCents: 10000, notes: "", createdAt: "", updatedAt: "" },
      ],
      asOf: "2026-12-16",
    });
    const suggestion = await goalCoach.suggestGoalAdjustment({ goalName: goal.name, targetDate: goal.targetDate, forecast });
    expect(suggestion.proposedTargetDate).toBeTruthy();
    const untouched = await loadAll();
    expect(untouched.goals[0].targetDate).toBe("2027-01-16");
    expect(untouched.auditEvents.map((event) => event.action)).toEqual(["create"]);

    const updated = await approveTargetDateChange(goal, suggestion.proposedTargetDate!);
    expect(updated.goals[0].targetDate).toBe(suggestion.proposedTargetDate);
    expect(updated.auditEvents.some((event) => event.action === "approve")).toBe(true);
  });

  it("writes an audit event when a transaction is saved and when it is deleted", async () => {
    const created = await createTransaction({
      type: "expense",
      amountCents: 1250,
      date: "2026-12-16",
      category: "Dining",
      description: "Coffee",
      irregular: false,
      expected: true,
    });
    expect(created.transactions).toHaveLength(1);
    expect(created.auditEvents.map((event) => event.action)).toEqual(["create"]);
    expect(created.auditEvents[0].summary).toBe("Saved an expense of $12.50.");
    const removed = await deleteTransaction(created.transactions[0].id);
    expect(removed.transactions).toEqual([]);
    expect(removed.auditEvents.map((event) => event.action).sort()).toEqual(["create", "delete"]);
  });

  it("deletes a chat message or a whole session without creating a goal", async () => {
    const draft = await goalCoach.draftGoal({ answers, asOf: "2026-12-16" });
    await saveCoachSession(sessionFor(draft, "questions"));
    const withoutMessage = await deleteChatMessage("session-1", "m1");
    expect(withoutMessage.chatSessions[0].messages).toEqual([]);
    expect(withoutMessage.goals).toEqual([]);
    const cleared = await deleteChatSession("session-1");
    expect(cleared.chatSessions).toEqual([]);
    expect(cleared.goals).toEqual([]);
  });
});
