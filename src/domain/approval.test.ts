import { describe, expect, it } from "vitest";
import { goalCoach } from "../ai/service";
import { loadAll } from "../persistence/repository";
import { approveGoalDraft } from "./approval";
import { DraftValidationError } from "./draft";

const answers = {
  vagueGoal: "Buy a computer",
  useCase: "Photo editing",
  osOrModel: "MacBook",
  performanceNeeds: "Quiet fans",
  priceRange: "1800",
  desiredDate: "2027-06-01",
};

describe("approval", () => {
  it("creates a goal and an audit event without writing them", async () => {
    const draft = await goalCoach.draftGoal({ answers, asOf: "2026-12-16" });
    expect((await loadAll()).goals).toEqual([]);
    expect((await loadAll()).auditEvents).toEqual([]);

    const approved = approveGoalDraft(draft, "2026-12-16T12:00:00.000Z", { goalId: "goal-new", auditId: "audit-new" });
    expect(approved.goal).toMatchObject({
      id: "goal-new",
      name: "Buy a computer",
      goalType: "purchase",
      targetCents: 180000,
      targetDate: "2027-06-01",
      startingBalanceCents: 0,
      cashBufferCents: 18000,
      priority: 1,
      origin: "approved-coach-draft",
      status: "active",
    });
    expect(approved.auditEvent).toMatchObject({
      id: "audit-new",
      action: "approve",
      entityType: "goal",
      entityId: "goal-new",
    });
    expect(approved.auditEvent.snapshot).toMatchObject({ draftId: draft.id, assumptions: draft.assumptions });
    expect((await loadAll()).goals).toEqual([]);
    expect((await loadAll()).auditEvents).toEqual([]);
  });

  it("refuses an invalid draft and still saves nothing", async () => {
    const draft = await goalCoach.draftGoal({ answers, asOf: "2026-12-16" });
    expect(() => approveGoalDraft({ ...draft, name: "" }, "2026-12-16T12:00:00.000Z")).toThrow(DraftValidationError);
    expect((await loadAll()).goals).toEqual([]);
  });
});
