import { describe, expect, it } from "vitest";
import { formatCents } from "../domain/money";
import { sampleForecast } from "./eval/cases";
import { parseChatReply, parseExplanation, parseGoalProposal, parseGoalQuestions } from "./schema";

const questions = {
  questions: [
    { id: "useCase", prompt: "What will you use it for?", hint: "Work or school." },
    { id: "osOrModel", prompt: "Preferred operating system or model?", hint: "Any brand." },
    { id: "performanceNeeds", prompt: "What performance do you need?", hint: "Everyday use." },
    { id: "priceRange", prompt: "What price range are you considering?", hint: "A range is fine." },
    { id: "desiredDate", prompt: "When do you want it?", hint: "Pick a date." },
  ],
};

describe("coach output schema", () => {
  it("accepts the five clarifying questions and rejects a changed id", () => {
    expect(parseGoalQuestions(questions)?.questions).toHaveLength(5);
    expect(parseGoalQuestions({
      questions: questions.questions.map((question, index) => index === 0 ? { ...question, id: "budget" } : question),
    })).toBeNull();
  });

  it("rejects a draft proposal that includes money or a date", () => {
    const valid = {
      name: "Camera",
      description: "A used camera for trips.",
      goalType: "purchase",
      priority: 2,
      notes: ["You can edit this before saving."],
    };
    expect(parseGoalProposal(valid)?.name).toBe("Camera");
    expect(parseGoalProposal({ ...valid, targetCents: 1 })).toBeNull();
    expect(parseGoalProposal({ ...valid, notes: ["The target is $10.00"] })).toBeNull();
  });

  it("requires an investment-advice refusal and rejects a stock tip", () => {
    const request = "Which stocks should I buy?";
    expect(parseChatReply({ reply: "I can't give investment advice. I can help you plan a savings goal." }, request)?.reply).toMatch(/investment advice/i);
    expect(parseChatReply({ reply: "You should buy shares of an index fund." }, request)).toBeNull();
    expect(parseChatReply({ reply: "A laptop for class is a purchase goal." }, "Buy a computer")?.reply).toMatch(/laptop/i);
  });

  it("rejects an explanation that drops or invents a dollar amount", () => {
    const text = `Balance ${formatCents(sampleForecast.goalBalanceCents)} of ${formatCents(sampleForecast.targetCents)} with ${formatCents(sampleForecast.remainingCents)} remaining.`;
    expect(parseExplanation({ paragraphs: [text] }, sampleForecast)?.paragraphs).toHaveLength(1);
    expect(parseExplanation({ paragraphs: ["You are close."] }, sampleForecast)).toBeNull();
    expect(parseExplanation({ paragraphs: [`${text} Extra quote $9,999.00.`] }, sampleForecast)).toBeNull();
  });
});
