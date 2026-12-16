import { demoGoalCoach } from "./demoAdapter";
import type { GoalCoachProvider } from "./types";

/**
 * Service boundary used by the UI.
 * Pass another GoalCoachProvider here when a real model is configured and tested.
 * The default provider is the local demo adapter and must stay labeled as a placeholder.
 */
export function createGoalCoachService(provider: GoalCoachProvider = demoGoalCoach): GoalCoachProvider {
  return {
    sendChatMessage: (input) => provider.sendChatMessage(input),
    generateGoalQuestions: (input) => provider.generateGoalQuestions(input),
    draftGoal: (input) => provider.draftGoal(input),
    explainForecast: (input) => provider.explainForecast(input),
    suggestGoalAdjustment: (input) => provider.suggestGoalAdjustment(input),
  };
}

export const goalCoach = createGoalCoachService(demoGoalCoach);
