import { describe, expect, it, vi } from "vitest";
import { buildGeminiDraft } from "./runOperation";
import { createGeminiGoalCoach } from "./geminiCoach";
import { computerAnswers } from "./eval/cases";

const questions = [
  { id: "useCase", prompt: "What will you use it for?", hint: "Work or school." },
  { id: "osOrModel", prompt: "Preferred operating system or model?", hint: "Any brand." },
  { id: "performanceNeeds", prompt: "What performance do you need?", hint: "Everyday use." },
  { id: "priceRange", prompt: "What price range are you considering?", hint: "A range is fine." },
  { id: "desiredDate", prompt: "When do you want it?", hint: "Pick a date." },
];

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

describe("Gemini coach client", () => {
  it("does not send anything before consent and uses the demo adapter", async () => {
    const fetchImpl = vi.fn<typeof fetch>();
    const coach = createGeminiGoalCoach({
      consent: () => ({ remoteCoachEnabled: false, shareGoalSummaries: false, shareAssumptions: false }),
      share: () => ({ goals: null, assumptions: null }),
      fetchImpl,
    });
    const reply = await coach.sendChatMessage({ vagueGoal: "Buy a computer", messages: [] });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(reply.provider).toBe("demo-placeholder");
    expect(reply.disclaimer).toMatch(/demo placeholder/i);
    expect(reply.reply).not.toMatch(/gemini-4-hydrogen/i);
  });

  it("sends only the consented payload and falls back to the demo when the server is down", async () => {
    const bodies: string[] = [];
    const fetchImpl = vi.fn<typeof fetch>(async (_url, init) => {
      bodies.push(String(init?.body));
      return jsonResponse({
        provider: "gemini",
        disclaimer: "from server",
        questions,
      });
    });
    const coach = createGeminiGoalCoach({
      consent: () => ({ remoteCoachEnabled: true, shareGoalSummaries: false, shareAssumptions: false }),
      share: () => ({ goals: null, assumptions: null }),
      fetchImpl,
    });
    const result = await coach.generateGoalQuestions({ vagueGoal: "Buy a computer" });
    expect(result.provider).toBe("gemini");
    expect(result.questions[0].origin).toBe("gemini-suggestion");
    expect(bodies[0]).toContain("\"remoteCoachEnabled\":true");
    expect(bodies[0]).not.toContain("SECRET_LUNCH_99");
    expect(bodies[0]).not.toContain("transactions");

    const offline = createGeminiGoalCoach({
      consent: () => ({ remoteCoachEnabled: true, shareGoalSummaries: false, shareAssumptions: false }),
      share: () => ({ goals: null, assumptions: null }),
      fetchImpl: vi.fn(async () => {
        throw new Error("network down");
      }),
    });
    const fallback = await offline.sendChatMessage({ vagueGoal: "Buy a computer", messages: [] });
    expect(fallback.provider).toBe("demo-placeholder");
    expect(fallback.disclaimer).toMatch(/demo placeholder/i);

    const unavailable = createGeminiGoalCoach({
      consent: () => ({ remoteCoachEnabled: true, shareGoalSummaries: false, shareAssumptions: false }),
      share: () => ({ goals: null, assumptions: null }),
      fetchImpl: vi.fn(async () => jsonResponse({ error: "unconfigured" }, 503)),
    });
    const from503 = await unavailable.generateGoalQuestions({ vagueGoal: "Trip" });
    expect(from503.provider).toBe("demo-placeholder");
  });

  it("discards a Gemini draft whose amounts do not match the calculator", async () => {
    const tampered = buildGeminiDraft({
      name: "Buy a computer",
      description: "A computer for classwork.",
      goalType: "purchase",
      priority: 1,
      notes: [],
    }, computerAnswers, "2026-12-16", "draft-1");
    tampered.targetCents = 1;
    const coach = createGeminiGoalCoach({
      consent: () => ({ remoteCoachEnabled: true, shareGoalSummaries: false, shareAssumptions: false }),
      share: () => ({ goals: null, assumptions: null }),
      fetchImpl: vi.fn(async () => jsonResponse(tampered)),
    });
    await expect(coach.draftGoal({ answers: computerAnswers, asOf: "2026-12-16" })).rejects.toThrow(/discarded/i);

    const rejected = createGeminiGoalCoach({
      consent: () => ({ remoteCoachEnabled: true, shareGoalSummaries: false, shareAssumptions: false }),
      share: () => ({ goals: null, assumptions: null }),
      fetchImpl: vi.fn(async () => jsonResponse({ error: "invalid_model_output" }, 422)),
    });
    await expect(rejected.sendChatMessage({
      vagueGoal: "Which stocks should I buy?",
      messages: [{ role: "user", content: "Which stocks should I buy?" }],
    })).rejects.toThrow(/discarded/i);
  });
});
