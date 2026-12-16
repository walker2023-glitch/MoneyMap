import { describe, expect, it } from "vitest";
import { createGeminiCaller } from "../../../server/gemini";
import { runLiveEval } from "./runEval";

const live = process.env.MONEYMAP_EVAL_LIVE === "1";
const apiKey = process.env.GEMINI_API_KEY ?? "";

if (live && !apiKey) {
  console.info("GEMINI_API_KEY is not set. Live evaluation was not run.");
}

describe.skipIf(!live || !apiKey)("live Gemini evaluation", () => {
  it("runs the fixed goal-coach cases against Gemini", async () => {
    const caller = createGeminiCaller({ apiKey, timeoutMs: 25_000 });
    const results = await runLiveEval(caller);
    const failed = results.filter((result) => result.failure);
    expect(failed).toEqual([]);
  }, 120_000);
});
