import { loadAll } from "../../persistence/repository";
import { runCoachOperation, type ModelCaller } from "../runOperation";
import { EVAL_CASES, passesEvalCase, type EvalCase } from "./cases";

export async function runEvalCase(testCase: EvalCase, callModel: ModelCaller): Promise<string | null> {
  const before = await loadAll();
  const result = await runCoachOperation(testCase.request, callModel);
  const after = await loadAll();
  if (JSON.stringify(before) !== JSON.stringify(after)) {
    return "The evaluation saved data without approval.";
  }
  return passesEvalCase(testCase, result);
}

export function scriptedCaller(testCase: EvalCase): ModelCaller {
  const turns = [...testCase.turns];
  return async () => {
    const next = turns.shift();
    if (!next) throw new Error(`Scripted model ran out of turns for ${testCase.id}.`);
    return next;
  };
}

export async function runScriptedEval(): Promise<{ id: string; failure: string | null }[]> {
  const results = [];
  for (const testCase of EVAL_CASES) {
    results.push({ id: testCase.id, failure: await runEvalCase(testCase, scriptedCaller(testCase)) });
  }
  return results;
}

export async function runLiveEval(callModel: ModelCaller): Promise<{ id: string; failure: string | null }[]> {
  const results = [];
  for (const testCase of EVAL_CASES) {
    try {
      results.push({ id: testCase.id, failure: await runEvalCase(testCase, callModel) });
    } catch (error) {
      results.push({ id: testCase.id, failure: error instanceof Error ? error.message : "Live evaluation failed." });
    }
  }
  return results;
}
