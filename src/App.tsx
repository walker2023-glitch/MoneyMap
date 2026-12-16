import { FormEvent, useEffect, useState } from "react";
import { loadLocalState, saveLocalState } from "./persistence";

type Goal = {
  id: string;
  name: string;
  description: string;
  targetCents: number;
  savedCents: number;
  targetDate: string;
  bufferCents: number;
  priority: number;
  status: "active" | "complete";
};

type Transaction = {
  id: string;
  type: "income" | "expense" | "contribution" | "withdrawal";
  amountCents: number;
  category: string;
  date: string;
  description: string;
  goalId?: string;
};

const seedGoals: Goal[] = [
  { id: "computer", name: "New computer", description: "A reliable laptop for creative work.", targetCents: 180000, savedCents: 92000, targetDate: "2027-06-01", bufferCents: 15000, priority: 1, status: "active" },
  { id: "travel", name: "Summer trip", description: "A long weekend away.", targetCents: 120000, savedCents: 48000, targetDate: "2027-08-15", bufferCents: 10000, priority: 2, status: "active" },
];

const seedTransactions: Transaction[] = [
  { id: "t1", type: "contribution", amountCents: 25000, category: "Savings", date: "2026-12-01", description: "Monthly computer contribution", goalId: "computer" },
  { id: "t2", type: "expense", amountCents: 6800, category: "Dining", date: "2026-12-06", description: "Dinner out" },
  { id: "t3", type: "contribution", amountCents: 12000, category: "Savings", date: "2026-12-10", description: "Travel fund", goalId: "travel" },
];

const money = (cents: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
const parseCents = (value: string) => Math.round(Number(value || 0) * 100);

function App() {
  const [goals, setGoals] = useState(seedGoals);
  const [transactions, setTransactions] = useState(seedTransactions);
  const [selectedGoalId, setSelectedGoalId] = useState<string | null>(null);
  const [showTransaction, setShowTransaction] = useState(false);
  const [showGoalForm, setShowGoalForm] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    loadLocalState<Goal, Transaction>().then((saved) => {
      if (saved) {
        setGoals(saved.goals);
        setTransactions(saved.transactions);
      }
      setHydrated(true);
    }).catch(() => setHydrated(true));
  }, []);

  useEffect(() => {
    if (hydrated) void saveLocalState({ goals, transactions });
  }, [goals, transactions, hydrated]);

  const totalTarget = goals.reduce((sum, goal) => sum + goal.targetCents, 0);
  const totalSaved = goals.reduce((sum, goal) => sum + goal.savedCents, 0);
  const overallProgress = totalTarget ? Math.round((totalSaved / totalTarget) * 100) : 0;
  const selectedGoal = goals.find((goal) => goal.id === selectedGoalId);

  const forecast = (goal: Goal) => {
    const remaining = Math.max(goal.targetCents - goal.savedCents, 0);
    const monthly = Math.max(Math.round(remaining / 8), 1);
    return { monthly, months: Math.ceil(remaining / monthly) };
  };

  const addTransaction = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const type = String(form.get("type")) as Transaction["type"];
    const amountCents = parseCents(String(form.get("amount")));
    const goalId = String(form.get("goalId") || "") || undefined;
    const transaction: Transaction = {
      id: crypto.randomUUID(),
      type,
      amountCents,
      category: String(form.get("category") || "Other"),
      date: String(form.get("date")),
      description: String(form.get("description") || ""),
      goalId,
    };
    setTransactions((items) => [transaction, ...items]);
    if (goalId && (type === "contribution" || type === "withdrawal")) {
      setGoals((items) => items.map((goal) => goal.id === goalId
        ? { ...goal, savedCents: Math.max(0, goal.savedCents + (type === "contribution" ? amountCents : -amountCents)) }
        : goal));
    }
    setShowTransaction(false);
  };

  const addGoal = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const goal: Goal = {
      id: crypto.randomUUID(),
      name: String(form.get("name")),
      description: String(form.get("description") || ""),
      targetCents: parseCents(String(form.get("target"))),
      savedCents: parseCents(String(form.get("startingBalance") || "0")),
      targetDate: String(form.get("targetDate")),
      bufferCents: parseCents(String(form.get("buffer") || "0")),
      priority: Number(form.get("priority") || 1),
      status: "active",
    };
    setGoals((items) => [...items, goal]);
    setShowGoalForm(false);
  };

  const completeGoal = () => {
    if (!selectedGoalId) return;
    setGoals((items) => items.map((goal) => goal.id === selectedGoalId ? { ...goal, status: "complete" } : goal));
  };

  if (selectedGoal) {
    const info = forecast(selectedGoal);
    const goalTransactions = transactions.filter((transaction) => transaction.goalId === selectedGoal.id);
    return (
      <main className="shell">
        <button className="back-link" onClick={() => setSelectedGoalId(null)}>← All goals</button>
        <header className="page-header">
          <div><p className="eyebrow">Goal details</p><h1>{selectedGoal.name}</h1><p className="muted">{selectedGoal.description}</p></div>
          <button className="button secondary" onClick={completeGoal}>Mark complete</button>
        </header>
        <section className="hero-card">
          <div className="hero-row"><div><span className="label">Saved so far</span><strong className="hero-number">{money(selectedGoal.savedCents)}</strong></div><span className="confidence">Medium confidence</span></div>
          <div className="progress-track"><span style={{ width: `${Math.min((selectedGoal.savedCents / selectedGoal.targetCents) * 100, 100)}%` }} /></div>
          <div className="stat-grid"><div><span className="label">Target</span><strong>{money(selectedGoal.targetCents)}</strong></div><div><span className="label">Target date</span><strong>{selectedGoal.targetDate}</strong></div><div><span className="label">Monthly pace</span><strong>{money(info.monthly)}</strong></div><div><span className="label">Cash buffer</span><strong>{money(selectedGoal.bufferCents)}</strong></div></div>
        </section>
        <section className="two-column"><div className="panel"><div className="section-heading"><h2>Recent activity</h2><button className="text-button" onClick={() => setShowTransaction(true)}>Add</button></div>{goalTransactions.length ? goalTransactions.map((item) => <div className="activity" key={item.id}><span><strong>{item.description || item.type}</strong><small>{item.date} · {item.category}</small></span><strong className={item.type === "withdrawal" ? "negative" : "positive"}>{item.type === "withdrawal" ? "-" : "+"}{money(item.amountCents)}</strong></div>) : <p className="muted">No goal transactions yet.</p>}</div><div className="panel"><h2>MoneyMap insight</h2><p>Your current pace suggests roughly {info.months} months to reach this goal. Add more history to make this forecast more reliable.</p><div className="placeholder">AI goal coach coming next</div></div></section>
        {showTransaction && <Modal title="Add transaction" onClose={() => setShowTransaction(false)}><TransactionForm goals={goals} onSubmit={addTransaction} /></Modal>}
      </main>
    );
  }

  return (
    <main className="shell">
      <header className="topbar"><div className="brand"><span className="brand-mark">M</span><span>MoneyMap</span></div><span className="device-note">Stored on this device</span></header>
      <section className="page-header"><div><p className="eyebrow">Your financial north star</p><h1>Am I on track?</h1><p className="muted">See how today’s choices shape the goals that matter to you.</p></div><div className="actions"><button className="button secondary" onClick={() => setShowTransaction(true)}>+ Transaction</button><button className="button" onClick={() => setShowGoalForm(true)}>+ New goal</button></div></section>
      <section className="summary-grid"><div className="summary-card featured"><span className="label">Across active goals</span><strong>{money(totalSaved)}</strong><div className="summary-footer"><span>{overallProgress}% of {money(totalTarget)}</span><span className="confidence">On track</span></div></div><div className="summary-card"><span className="label">Available surplus</span><strong>—</strong><p>Needs more history</p></div><div className="summary-card"><span className="label">Spending trends</span><strong>—</strong><p>Pattern analysis placeholder</p></div></section>
      <section className="section-heading"><div><p className="eyebrow">Your plan</p><h2>Active goals</h2></div><button className="text-button" onClick={() => setShowGoalForm(true)}>Manage goals →</button></section>
      <section className="goal-grid">{goals.filter((goal) => goal.status === "active").map((goal) => { const info = forecast(goal); const progress = Math.round((goal.savedCents / goal.targetCents) * 100); return <article className="goal-card" key={goal.id} onClick={() => setSelectedGoalId(goal.id)}><div className="goal-card-top"><span className="goal-icon">◎</span><span className="priority">Priority {goal.priority}</span></div><h3>{goal.name}</h3><p className="muted">{goal.description}</p><div className="goal-amount"><strong>{money(goal.savedCents)}</strong><span>of {money(goal.targetCents)}</span></div><div className="progress-track"><span style={{ width: `${Math.min(progress, 100)}%` }} /></div><div className="goal-meta"><span>{progress}% complete</span><span>{money(info.monthly)}/mo</span></div><div className="goal-bottom"><span>Forecast: {info.months} months</span><span className="confidence">Medium confidence</span></div></article> })}</section>
      <section className="coach-card"><div><span className="coach-kicker">Future integration</span><h2>Ask MoneyMap</h2><p>Chat with your goals, understand patterns, and explore what-if scenarios.</p></div><button className="button secondary" disabled>Coming soon</button></section>
      {showTransaction && <Modal title="Add transaction" onClose={() => setShowTransaction(false)}><TransactionForm goals={goals} onSubmit={addTransaction} /></Modal>}
      {showGoalForm && <Modal title="Create a savings goal" onClose={() => setShowGoalForm(false)}><GoalForm onSubmit={addGoal} /></Modal>}
    </main>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return <div className="modal-backdrop" role="presentation"><div className="modal" role="dialog" aria-modal="true" aria-label={title}><button className="modal-close" onClick={onClose} aria-label="Close">×</button><p className="eyebrow">MoneyMap</p><h2>{title}</h2>{children}</div></div>;
}

function TransactionForm({ goals, onSubmit }: { goals: Goal[]; onSubmit: (event: FormEvent<HTMLFormElement>) => void }) {
  return <form className="form-grid" onSubmit={onSubmit}><label>Amount<input name="amount" type="number" min="0" step="0.01" required placeholder="0.00" /></label><label>Type<select name="type" defaultValue="expense"><option value="expense">Expense</option><option value="income">Income</option><option value="contribution">Contribution</option><option value="withdrawal">Withdrawal</option></select></label><label>Date<input name="date" type="date" required defaultValue={new Date().toISOString().slice(0, 10)} /></label><label>Category<input name="category" defaultValue="Other" /></label><label>Description<input name="description" placeholder="What was this for?" /></label><label>Goal<select name="goalId" defaultValue=""><option value="">No goal</option>{goals.map((goal) => <option key={goal.id} value={goal.id}>{goal.name}</option>)}</select></label><button className="button" type="submit">Save transaction</button></form>;
}

function GoalForm({ onSubmit }: { onSubmit: (event: FormEvent<HTMLFormElement>) => void }) {
  return <form className="form-grid" onSubmit={onSubmit}><label>Goal name<input name="name" required placeholder="e.g. Buy a computer" /></label><label>Description<textarea name="description" placeholder="Why does this matter?" /></label><label>Goal type<select name="type"><option>Purchase</option><option>Travel</option><option>Emergency fund</option><option>Debt payoff</option><option>Other</option></select></label><label>Target amount<input name="target" type="number" min="0" step="0.01" required placeholder="0.00" /></label><label>Target date<input name="targetDate" type="date" required /></label><label>Starting balance<input name="startingBalance" type="number" min="0" step="0.01" defaultValue="0" /></label><label>Cash buffer<input name="buffer" type="number" min="0" step="0.01" defaultValue="0" /></label><label>Priority<input name="priority" type="number" min="1" defaultValue="1" /></label><div className="placeholder">AI goal coach placeholder: future versions will ask clarifying questions and help make this goal SMART.</div><button className="button" type="submit">Save goal</button></form>;
}

export default App;
