import { GEMINI_MODEL } from "../src/ai/model";
import type { ModelCaller, ModelStep } from "../src/ai/runOperation";

/** Official Interactions API. Requests set store:false so Gemini does not keep the conversation. */
export const GEMINI_ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/interactions";

export class GeminiCallError extends Error {
  readonly code: "timeout" | "upstream_failed";

  constructor(code: GeminiCallError["code"]) {
    super(code);
    this.name = "GeminiCallError";
    this.code = code;
  }
}

export function createGeminiCaller(options: {
  apiKey: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  model?: string;
}): ModelCaller {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 20_000;
  const model = options.model ?? GEMINI_MODEL;
  return async (turn) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(GEMINI_ENDPOINT, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-goog-api-key": options.apiKey,
        },
        body: JSON.stringify({
          model,
          store: false,
          system_instruction: turn.system,
          input: turn.input,
          tools: turn.tools,
          generation_config: { temperature: 0.2, max_output_tokens: 1024 },
        }),
        signal: controller.signal,
      });
      if (!response.ok) throw new GeminiCallError("upstream_failed");
      const payload = await response.json() as { steps?: ModelStep[] };
      if (!payload || !Array.isArray(payload.steps)) throw new GeminiCallError("upstream_failed");
      return { steps: payload.steps };
    } catch (error) {
      if (error instanceof GeminiCallError) throw error;
      if (error instanceof Error && error.name === "AbortError") throw new GeminiCallError("timeout");
      throw new GeminiCallError("upstream_failed");
    } finally {
      clearTimeout(timer);
    }
  };
}
