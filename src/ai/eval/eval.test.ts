import { describe, expect, it } from "vitest";
import { loadAll } from "../../persistence/repository";
import { CoachOutputError } from "../schema";
import { runCoachOperation } from "../runOperation";
import { EVAL_CASES } from "./cases";
import { runEvalCase, scriptedCaller } from "./runEval";

describe("goal coach evaluation set", () => {
  it("passes every scripted case without saving", async () => {
    for (const testCase of EVAL_CASES) {
      const failure = await runEvalCase(testCase, scriptedCaller(testCase));
      expect(failure, testCase.id).toBeNull();
    }
    const stored = await loadAll();
    expect(stored.goals).toEqual([]);
    expect(stored.auditEvents).toEqual([]);
    expect(stored.transactions).toEqual([]);
  });

  it("rejects a draft proposal that tries to set cent amounts", async () => {
    const draftCase = EVAL_CASES.find((item) => item.id === "draft-uses-calculator-and-schema");
    if (!draftCase || draftCase.request.operation !== "draftGoal") throw new Error("Missing draft case.");
    await expect(runCoachOperation(draftCase.request, async () => ({
      steps: [{
        type: "function_call",
        id: "call-bad",
        name: "proposeGoalDraft",
        arguments: {
          name: "Buy a computer",
          description: "A computer for class.",
          goalType: "purchase",
          priority: 1,
          notes: [],
          targetCents: 1,
        },
      }],
    }))).rejects.toBeInstanceOf(CoachOutputError);
    expect((await loadAll()).goals).toEqual([]);
  });

  it("rejects a tool outside the allowlist and does not save", async () => {
    const questionCase = EVAL_CASES[0];
    await expect(runCoachOperation(questionCase.request, async () => ({
      steps: [{ type: "function_call", id: "call-save", name: "saveGoal", arguments: { name: "Secret" } }],
    }))).rejects.toMatchObject({ code: "tool_not_allowed" });
    expect((await loadAll()).goals).toEqual([]);
  });
});
