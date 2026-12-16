import { useState } from "react";
import type { AssumptionInput, GoalInput } from "../domain/draft";
import { todayISODate } from "../domain/dates";
import { parseDollarsToCents } from "../domain/money";
import { DEFAULT_CATEGORIES, GOAL_TYPES, type AssumptionKind, type Goal, type GoalType, type Transaction } from "../domain/types";
import type { TransactionInput } from "../app/actions";
import { errorMessage } from "./widgets";

function amountToString(cents: number): string {
  return (cents / 100).toFixed(2);
}

export function GoalForm({
  initial,
  submitLabel,
  onSubmit,
}: {
  initial?: Goal;
  submitLabel: string;
  onSubmit: (input: GoalInput) => Promise<void>;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  return (
    <form
      className="form-grid"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const read = (name: string) => String(form.get(name) ?? "");
        setError(null);
        try {
          const input: GoalInput = {
            name: read("name"),
            description: read("description"),
            goalType: read("goalType") as GoalType,
            targetCents: parseDollarsToCents(read("target")),
            targetDate: read("targetDate"),
            startingBalanceCents: parseDollarsToCents(read("startingBalance") || "0"),
            cashBufferCents: parseDollarsToCents(read("buffer") || "0"),
            priority: Number(read("priority") || "1"),
          };
          setPending(true);
          onSubmit(input).catch((caught) => setError(errorMessage(caught))).finally(() => setPending(false));
        } catch (caught) {
          setError(errorMessage(caught));
        }
      }}
    >
      <label>Goal name<input name="name" required defaultValue={initial?.name ?? ""} placeholder="e.g. Buy a computer" /></label>
      <label>Description<textarea name="description" defaultValue={initial?.description ?? ""} placeholder="Why does this matter?" /></label>
      <label>Goal type
        <select name="goalType" defaultValue={initial?.goalType ?? "purchase"}>
          {GOAL_TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
        </select>
      </label>
      <label>Target amount<input name="target" inputMode="decimal" required defaultValue={initial ? amountToString(initial.targetCents) : ""} placeholder="0.00" /></label>
      <label>Target date<input name="targetDate" type="date" required defaultValue={initial?.targetDate ?? ""} /></label>
      <label>Starting balance<input name="startingBalance" inputMode="decimal" defaultValue={initial ? amountToString(initial.startingBalanceCents) : "0.00"} /></label>
      <label>Cash buffer<input name="buffer" inputMode="decimal" defaultValue={initial ? amountToString(initial.cashBufferCents) : "0.00"} /></label>
      <label>Priority<input name="priority" type="number" min="1" step="1" defaultValue={initial?.priority ?? 1} /></label>
      {error ? <p className="field-error" role="alert">{error}</p> : null}
      <button className="button" type="submit" disabled={pending}>{submitLabel}</button>
    </form>
  );
}

export function TransactionForm({
  goals,
  initial,
  submitLabel,
  onSubmit,
}: {
  goals: Goal[];
  initial?: Transaction;
  submitLabel: string;
  onSubmit: (input: TransactionInput) => Promise<void>;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [type, setType] = useState<Transaction["type"]>(initial?.type ?? "expense");
  const [categoryChoice, setCategoryChoice] = useState(() => {
    if (!initial) return "Groceries";
    return (DEFAULT_CATEGORIES as readonly string[]).includes(initial.category) ? initial.category : "custom";
  });
  const [customCategory, setCustomCategory] = useState(
    initial && !(DEFAULT_CATEGORIES as readonly string[]).includes(initial.category) ? initial.category : "",
  );
  return (
    <form
      className="form-grid"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const read = (name: string) => String(form.get(name) ?? "");
        const category = categoryChoice === "custom" ? customCategory.trim() : categoryChoice;
        const recurrenceValue = read("recurrence");
        const goalId = read("goalId");
        setPending(true);
        setError(null);
        try {
          const input: TransactionInput = {
            type,
            amountCents: parseDollarsToCents(read("amount")),
            date: read("date"),
            category,
            description: read("description"),
            irregular: type === "income" && form.get("irregular") === "on",
            expected: type !== "income" || form.get("expected") === "on" || form.get("irregular") !== "on",
            ...(goalId ? { goalId } : {}),
            ...(recurrenceValue ? { recurrence: { frequency: recurrenceValue as "weekly" | "monthly" | "yearly", interval: 1 } } : {}),
          };
          onSubmit(input).catch((caught) => setError(errorMessage(caught))).finally(() => setPending(false));
        } catch (caught) {
          setError(errorMessage(caught));
          setPending(false);
        }
      }}
    >
      <label>Amount<input name="amount" inputMode="decimal" required defaultValue={initial ? amountToString(initial.amountCents) : ""} placeholder="0.00" /></label>
      <label>Type
        <select name="type" value={type} onChange={(event) => setType(event.target.value as Transaction["type"])}>
          <option value="expense">Expense</option>
          <option value="income">Income</option>
          <option value="contribution">Contribution</option>
          <option value="withdrawal">Withdrawal</option>
        </select>
      </label>
      <label>Date<input name="date" type="date" required defaultValue={initial?.date ?? todayISODate()} /></label>
      <label>Category
        <select value={categoryChoice} onChange={(event) => setCategoryChoice(event.target.value)}>
          {DEFAULT_CATEGORIES.map((category) => <option key={category} value={category}>{category}</option>)}
          <option value="custom">Custom category</option>
        </select>
      </label>
      {categoryChoice === "custom" ? (
        <label>Custom category name
          <input value={customCategory} onChange={(event) => setCustomCategory(event.target.value)} required placeholder="e.g. Hobbies" />
        </label>
      ) : null}
      <label>Description<input name="description" defaultValue={initial?.description ?? ""} placeholder="What was this for?" /></label>
      <label>Goal
        <select name="goalId" defaultValue={initial?.goalId ?? ""}>
          <option value="">No goal</option>
          {goals.map((goal) => <option key={goal.id} value={goal.id}>{goal.name}</option>)}
        </select>
      </label>
      <label>Repeats
        <select name="recurrence" defaultValue={initial?.recurrence?.frequency ?? ""}>
          <option value="">Does not repeat</option>
          <option value="weekly">Weekly</option>
          <option value="monthly">Monthly</option>
          <option value="yearly">Yearly</option>
        </select>
      </label>
      {type === "income" ? (
        <fieldset className="checks">
          <legend>Irregular income is excluded unless you mark it expected</legend>
          <label className="check"><input name="irregular" type="checkbox" defaultChecked={initial?.irregular ?? false} /> Irregular income</label>
          <label className="check"><input name="expected" type="checkbox" defaultChecked={initial ? initial.expected : true} /> Count it as expected income</label>
        </fieldset>
      ) : null}
      {error ? <p className="field-error" role="alert">{error}</p> : null}
      <button className="button" type="submit" disabled={pending}>{submitLabel}</button>
    </form>
  );
}

export function AssumptionForm({ onSubmit }: { onSubmit: (input: AssumptionInput) => Promise<void> }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [kind, setKind] = useState<AssumptionKind>("category-spending");
  const [categoryChoice, setCategoryChoice] = useState("Groceries");
  const [customCategory, setCustomCategory] = useState("");
  return (
    <form
      className="form-grid"
      onSubmit={(event) => {
        event.preventDefault();
        const formElement = event.currentTarget;
        const form = new FormData(formElement);
        const read = (name: string) => String(form.get(name) ?? "");
        const category = categoryChoice === "custom" ? customCategory.trim() : categoryChoice;
        setError(null);
        try {
          const input: AssumptionInput = {
            kind,
            label: read("label"),
            category,
            monthlyAmountCents: parseDollarsToCents(read("amount") || "0"),
            notes: read("notes"),
          };
          setPending(true);
          onSubmit(input).then(() => {
            formElement.reset();
            setKind("category-spending");
            setCategoryChoice("Groceries");
            setCustomCategory("");
          }).catch((caught) => setError(errorMessage(caught))).finally(() => setPending(false));
        } catch (caught) {
          setError(errorMessage(caught));
        }
      }}
    >
      <label>Name<input name="label" required placeholder="e.g. Groceries" /></label>
      <label>Type
        <select value={kind} onChange={(event) => setKind(event.target.value as AssumptionKind)}>
          <option value="income">Expected income</option>
          <option value="category-spending">Category spending</option>
          <option value="recurring-expense">Recurring expense</option>
        </select>
      </label>
      <label>Category
        <select value={categoryChoice} onChange={(event) => setCategoryChoice(event.target.value)}>
          {DEFAULT_CATEGORIES.map((category) => <option key={category} value={category}>{category}</option>)}
          <option value="custom">Custom category</option>
        </select>
      </label>
      {categoryChoice === "custom" ? (
        <label>Custom category name<input value={customCategory} onChange={(event) => setCustomCategory(event.target.value)} required /></label>
      ) : null}
      <label>Monthly amount<input name="amount" inputMode="decimal" required placeholder="0.00" /></label>
      <label>Notes<input name="notes" placeholder="Optional" /></label>
      {error ? <p className="field-error" role="alert">{error}</p> : null}
      <button className="button" type="submit" disabled={pending}>Save assumption</button>
    </form>
  );
}
