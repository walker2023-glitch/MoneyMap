export type GoalType = "purchase" | "travel" | "emergency" | "debt" | "other";
export type GoalStatus = "active" | "complete";
export type GoalOrigin = "manual" | "approved-coach-draft" | "seed";

export type Goal = {
  id: string;
  name: string;
  description: string;
  goalType: GoalType;
  targetCents: number;
  targetDate: string;
  startingBalanceCents: number;
  cashBufferCents: number;
  priority: number;
  status: GoalStatus;
  origin: GoalOrigin;
  createdAt: string;
  updatedAt: string;
};

export type TransactionType = "income" | "expense" | "contribution" | "withdrawal";

export type Recurrence = {
  frequency: "weekly" | "monthly" | "yearly";
  interval: number;
};

export type Transaction = {
  id: string;
  type: TransactionType;
  amountCents: number;
  date: string;
  category: string;
  description: string;
  goalId?: string;
  recurrence?: Recurrence;
  irregular: boolean;
  expected: boolean;
  createdAt: string;
  updatedAt: string;
};

export type AssumptionKind = "income" | "category-spending" | "recurring-expense";

export type BudgetAssumption = {
  id: string;
  kind: AssumptionKind;
  label: string;
  category: string;
  monthlyAmountCents: number;
  notes: string;
  createdAt: string;
  updatedAt: string;
};

export type GoalQuestionId = "useCase" | "osOrModel" | "performanceNeeds" | "priceRange" | "desiredDate";

export type GoalQuestion = {
  id: GoalQuestionId;
  prompt: string;
  hint: string;
  input: "text" | "date";
  origin: "demo-suggestion" | "gemini-suggestion";
};

export type CoachAnswers = {
  vagueGoal: string;
  useCase: string;
  osOrModel: string;
  performanceNeeds: string;
  priceRange: string;
  desiredDate: string;
};

export type DraftField =
  | "name"
  | "description"
  | "goalType"
  | "targetCents"
  | "targetDate"
  | "startingBalanceCents"
  | "cashBufferCents"
  | "priority"
  | "assumptions";

export type FieldSource = "demo-suggestion" | "gemini-suggestion" | "calculated" | "user-edit";

/** A proposal from the coach. This is not a saved goal. */
export type GoalDraft = {
  id: string;
  source: "demo-adapter" | "gemini";
  status: "draft";
  vagueGoal: string;
  answers: CoachAnswers;
  name: string;
  description: string;
  goalType: GoalType;
  targetCents: number;
  targetDate: string;
  startingBalanceCents: number;
  cashBufferCents: number;
  priority: number;
  assumptions: string[];
  fieldSources: Record<DraftField, FieldSource>;
};

export type ChatMessage = {
  id: string;
  role: "user" | "coach" | "system";
  origin: "user" | "demo-suggestion" | "gemini-suggestion" | "system";
  content: string;
  createdAt: string;
};

export type ChatPhase = "questions" | "draft" | "approved";

export type ChatSession = {
  id: string;
  title: string;
  phase: ChatPhase;
  provider: "demo-placeholder" | "gemini";
  questions: GoalQuestion[];
  answers: CoachAnswers;
  draft: GoalDraft | null;
  approvedGoalId: string | null;
  messages: ChatMessage[];
  createdAt: string;
  updatedAt: string;
};

export type AuditAction = "create" | "update" | "delete" | "approve";
export type AuditEntityType = "goal" | "transaction" | "assumption" | "chat";

export type AuditEvent = {
  id: string;
  action: AuditAction;
  entityType: AuditEntityType;
  entityId: string;
  summary: string;
  createdAt: string;
  snapshot: Record<string, unknown>;
};

export type AppData = {
  goals: Goal[];
  transactions: Transaction[];
  assumptions: BudgetAssumption[];
  chatSessions: ChatSession[];
  auditEvents: AuditEvent[];
};

export const DEFAULT_CATEGORIES = [
  "Income",
  "Housing",
  "Groceries",
  "Dining",
  "Transport",
  "Utilities",
  "Health",
  "Savings",
  "Personal",
  "Other",
] as const;

export const GOAL_TYPES: { value: GoalType; label: string }[] = [
  { value: "purchase", label: "Purchase" },
  { value: "travel", label: "Travel" },
  { value: "emergency", label: "Emergency fund" },
  { value: "debt", label: "Debt payoff" },
  { value: "other", label: "Other" },
];

export function emptyAppData(): AppData {
  return { goals: [], transactions: [], assumptions: [], chatSessions: [], auditEvents: [] };
}

export function isDatabaseEmpty(data: AppData): boolean {
  return (
    data.goals.length === 0 &&
    data.transactions.length === 0 &&
    data.assumptions.length === 0 &&
    data.chatSessions.length === 0 &&
    data.auditEvents.length === 0
  );
}
