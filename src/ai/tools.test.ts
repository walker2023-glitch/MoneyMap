import { describe, expect, it } from "vitest";
import { executeTool, TOOL_ALLOWLIST, toolsFor } from "./tools";

describe("coach tool allowlist", () => {
  it("only exposes read and draft tools, never a write", () => {
    expect(TOOL_ALLOWLIST).toEqual([
      "readSharedGoals",
      "readSharedAssumptions",
      "readCalculatedForecast",
      "proposeGoalDraft",
    ]);
    const names = toolsFor("sendChatMessage").map((tool) => tool.name);
    expect(names).not.toContain("proposeGoalDraft");
    expect(names).not.toContain("saveGoal");
    expect(toolsFor("draftGoal").map((tool) => tool.name)).toContain("proposeGoalDraft");
    const declared = toolsFor("explainForecast").map((tool) => tool.name);
    expect(declared).toEqual(["readCalculatedForecast"]);
    expect(declared.join(" ")).not.toMatch(/save|delete|update|write/);
  });

  it("refuses a tool outside the operation and does not save a proposal", () => {
    const context = { goals: null, assumptions: null, forecast: null };
    expect(() => executeTool("saveGoal", {}, context, ["readSharedGoals"])).toThrow(/not allowed/i);
    expect(() => executeTool("proposeGoalDraft", { name: "Trip" }, context, ["readSharedGoals"])).toThrow(/not allowed/i);
    const hidden = executeTool("readSharedGoals", {}, context, ["readSharedGoals"]);
    expect(hidden.result).toEqual({ shared: false, goals: [] });
    const proposal = executeTool("proposeGoalDraft", {
      name: "Camera",
      description: "A used camera.",
      goalType: "purchase",
      priority: 1,
      notes: [],
    }, context, ["proposeGoalDraft"]);
    expect(proposal.result).toEqual({ saved: false, accepted: true });
    expect(proposal.proposal?.name).toBe("Camera");
    expect(() => executeTool("proposeGoalDraft", {
      name: "Camera",
      description: "A used camera.",
      goalType: "purchase",
      priority: 1,
      notes: [],
      targetCents: 1,
    }, context, ["proposeGoalDraft"])).toThrow(/expected shape/i);
  });
});
