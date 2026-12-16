import { describe, expect, it } from "vitest";
import type { AppData } from "../domain/types";
import { buildSharePacket, previewOutbound, readConsent, writeConsent } from "./privacy";

const stamp = "2026-12-16T00:00:00.000Z";

const data: AppData = {
  goals: [{
    id: "goal-1",
    name: "Camera",
    description: "A used camera",
    goalType: "purchase",
    targetCents: 50000,
    targetDate: "2027-04-01",
    startingBalanceCents: 0,
    cashBufferCents: 0,
    priority: 1,
    status: "active",
    origin: "manual",
    createdAt: stamp,
    updatedAt: stamp,
  }],
  transactions: [{
    id: "tx-1",
    type: "expense",
    amountCents: 2599,
    date: "2026-12-16",
    category: "Dining",
    description: "SECRET_LUNCH_99",
    irregular: false,
    expected: true,
    createdAt: stamp,
    updatedAt: stamp,
  }],
  assumptions: [{
    id: "assumption-1",
    kind: "category-spending",
    label: "Dining",
    category: "Dining",
    monthlyAmountCents: 8000,
    notes: "Meals out",
    createdAt: stamp,
    updatedAt: stamp,
  }],
  chatSessions: [],
  auditEvents: [],
};

describe("coach privacy", () => {
  it("treats missing or partial consent as off", () => {
    const memory = new Map<string, string>();
    const storage = {
      getItem: (key: string) => memory.get(key) ?? null,
      setItem: (key: string, value: string) => memory.set(key, value),
    };
    expect(readConsent(storage).remoteCoachEnabled).toBe(false);
    storage.setItem("moneymap.coachConsent.v1", JSON.stringify({ remoteCoachEnabled: "yes", shareGoalSummaries: 1 }));
    expect(readConsent(storage)).toEqual({
      remoteCoachEnabled: false,
      shareGoalSummaries: false,
      shareAssumptions: false,
    });
    writeConsent(storage, { remoteCoachEnabled: true, shareGoalSummaries: false, shareAssumptions: true });
    expect(readConsent(storage)).toEqual({
      remoteCoachEnabled: true,
      shareGoalSummaries: false,
      shareAssumptions: true,
    });
  });

  it("leaves transaction history out of the share packet and the preview", () => {
    const packet = buildSharePacket({
      remoteCoachEnabled: true,
      shareGoalSummaries: true,
      shareAssumptions: false,
    }, data);
    const encoded = JSON.stringify(packet);
    expect(encoded).not.toContain("SECRET_LUNCH_99");
    expect(encoded).not.toContain("Meals out");
    expect(packet.goals?.[0].name).toBe("Camera");
    expect(packet.assumptions).toBeNull();
    const preview = previewOutbound({
      consent: { remoteCoachEnabled: false, shareGoalSummaries: false, shareAssumptions: false },
      goals: [],
      assumptions: [],
    });
    expect(preview.excluded.join(" ")).toMatch(/transaction history/i);
    expect(preview.included.join(" ")).not.toContain("SECRET_LUNCH_99");
  });
});
