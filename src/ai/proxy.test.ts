import { describe, expect, it, vi } from "vitest";
import { GEMINI_MODEL } from "./model";
import { createGeminiCaller, GeminiCallError, GEMINI_ENDPOINT } from "../../server/gemini";
import { createRateLimiter, handleCoachHttp, MAX_BODY_BYTES } from "../../server/proxy";
import type { ModelCaller } from "./runOperation";

const key = "server-key-should-stay-hidden";

const questionSteps = {
  steps: [{
    type: "model_output",
    content: JSON.stringify({
      questions: [
        { id: "useCase", prompt: "What will you use it for?", hint: "Work or school." },
        { id: "osOrModel", prompt: "Preferred operating system or model?", hint: "Any brand." },
        { id: "performanceNeeds", prompt: "What performance do you need?", hint: "Everyday use." },
        { id: "priceRange", prompt: "What price range are you considering?", hint: "A range is fine." },
        { id: "desiredDate", prompt: "When do you want it?", hint: "Pick a date." },
      ],
    }),
  }],
};

function post(body: unknown): Request {
  return new Request("http://localhost/api/coach", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

const consentedQuestion = {
  consent: { remoteCoachEnabled: true },
  operation: "generateGoalQuestions",
  vagueGoal: "Buy a computer",
  share: { goals: null, assumptions: null },
};

describe("coach proxy", () => {
  it("reports the demo when no key is configured and does not call Gemini", async () => {
    const fetchImpl = vi.fn<typeof fetch>();
    const response = await handleCoachHttp(new Request("http://localhost/api/coach"), {
      apiKey: "  ",
      fetchImpl,
      log: () => undefined,
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ configured: false, provider: "demo-placeholder", model: null });
    const denied = await handleCoachHttp(post(consentedQuestion), { apiKey: "", fetchImpl, log: () => undefined });
    expect(denied.status).toBe(503);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("requires consent, hides the key, and does not log the prompt", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    let sawPrompt = false;
    const callModel: ModelCaller = async (turn) => {
      sawPrompt = JSON.stringify(turn).includes("SECRET_RENT_4242");
      expect(JSON.stringify(turn)).not.toContain("SECRET_LUNCH_99");
      return questionSteps;
    };
    const missingConsent = await handleCoachHttp(post({
      operation: "generateGoalQuestions",
      vagueGoal: "SECRET_RENT_4242",
      share: { goals: null, assumptions: null },
    }), { apiKey: key, callModel, log: () => undefined });
    expect(missingConsent.status).toBe(403);
    expect(sawPrompt).toBe(false);

    const response = await handleCoachHttp(post({
      ...consentedQuestion,
      vagueGoal: "SECRET_RENT_4242",
      transactions: [{ description: "SECRET_LUNCH_99" }],
    }), { apiKey: key, callModel });
    const text = await response.text();
    expect(response.status).toBe(200);
    expect(text).not.toContain(key);
    expect(text).not.toContain("SECRET_RENT_4242");
    expect(text).not.toContain("SECRET_LUNCH_99");
    expect(sawPrompt).toBe(true);
    expect(info.mock.calls.flat().join(" ")).not.toContain("SECRET_RENT_4242");
    expect(info.mock.calls.flat().join(" ")).not.toContain(key);
    expect(info.mock.calls.flat().join(" ")).toContain("generateGoalQuestions");
    info.mockRestore();
  });

  it("limits body size and request rate before calling the model", async () => {
    const callModel = vi.fn<ModelCaller>(async () => questionSteps);
    const limiter = createRateLimiter(1);
    const first = await handleCoachHttp(post(consentedQuestion), { apiKey: key, callModel, rateLimiter: limiter, log: () => undefined });
    const second = await handleCoachHttp(post(consentedQuestion), { apiKey: key, callModel, rateLimiter: limiter, log: () => undefined });
    expect(first.status).toBe(200);
    expect(second.status).toBe(429);
    expect(callModel).toHaveBeenCalledTimes(1);

    const huge = await handleCoachHttp(new Request("http://localhost/api/coach", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ consent: { remoteCoachEnabled: true }, pad: "x".repeat(MAX_BODY_BYTES) }),
    }), { apiKey: key, callModel, log: () => undefined });
    expect(huge.status).toBe(413);
    expect(callModel).toHaveBeenCalledTimes(1);
  });

  it("rejects a disallowed tool and maps timeouts without calling the network", async () => {
    const blocked = await handleCoachHttp(post(consentedQuestion), {
      apiKey: key,
      log: () => undefined,
      callModel: async () => ({ steps: [{ type: "function_call", name: "saveGoal", id: "x", arguments: {} }] }),
    });
    expect(blocked.status).toBe(422);
    expect(await blocked.json()).toEqual({ error: "tool_not_allowed" });

    const timedOut = await handleCoachHttp(post(consentedQuestion), {
      apiKey: key,
      log: () => undefined,
      callModel: async () => {
        throw new GeminiCallError("timeout");
      },
    });
    expect(timedOut.status).toBe(504);
  });

  it("calls the Interactions API with store false and the server key", async () => {
    let captured: { url: string; body: string; keyHeader: string | null } | null = null;
    const fetchImpl: typeof fetch = async (input, init) => {
      const headers = new Headers(init?.headers);
      captured = {
        url: String(input),
        body: String(init?.body),
        keyHeader: headers.get("x-goog-api-key"),
      };
      return new Response(JSON.stringify(questionSteps), { status: 200, headers: { "content-type": "application/json" } });
    };
    const response = await handleCoachHttp(post(consentedQuestion), {
      apiKey: key,
      fetchImpl,
      rateLimiter: createRateLimiter(),
      log: () => undefined,
    });
    expect(response.status).toBe(200);
    expect(captured).not.toBeNull();
    expect(captured!.url).toBe(GEMINI_ENDPOINT);
    expect(captured!.keyHeader).toBe(key);
    const sent = JSON.parse(captured!.body) as { store: boolean; model: string };
    expect(sent.store).toBe(false);
    expect(sent.model).toBe(GEMINI_MODEL);
    expect(await response.text()).not.toContain(key);

    const caller = createGeminiCaller({ apiKey: key, fetchImpl, timeoutMs: 5 });
    await expect(caller({
      system: "test",
      input: "test",
      tools: [],
    })).resolves.toEqual(questionSteps);
  });

  it("rejects a cross-origin browser request", async () => {
    const response = await handleCoachHttp(new Request("http://localhost/api/coach", {
      headers: { origin: "http://evil.test", host: "localhost" },
    }), { apiKey: key, log: () => undefined });
    expect(response.status).toBe(403);
  });
});
