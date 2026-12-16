import { useState } from "react";
import { goalBalanceCents, progressPercent } from "../domain/balance";
import { forecastGoal, summarizeCashFlow } from "../domain/forecast";
import { formatCents } from "../domain/money";
import type { AppData, Goal } from "../domain/types";
import type { GoalInput } from "../domain/draft";
import type { TransactionInput } from "../app/actions";
import { confidenceLabel, originLabel, patternSentence } from "./copy";
import { GoalForm, TransactionForm } from "./forms";
import { Badge, HistorySelect, Modal } from "./widgets";

export function DashboardView({
  data,
  asOf,
  historyMonths,
  onHistoryMonths,
  onOpenGoal,
  onOpenCoach,
  onCreateGoal,
  onCreateTransaction,
}: {
  data: AppData;
  asOf: string;
  historyMonths: number;
  onHistoryMonths: (months: number) => void;
  onOpenGoal: (id: string) => void;
  onOpenCoach: () => void;
  onCreateGoal: (input: GoalInput) => Promise<void>;
  onCreateTransaction: (input: TransactionInput) => Promise<void>;
}) {
  const [showGoal, setShowGoal] = useState(false);
  const [showTransaction, setShowTransaction] = useState(false);
  const summary = summarizeCashFlow({ transactions: data.transactions, assumptions: data.assumptions, historyMonths, asOf });
  const activeGoals = data.goals.filter((goal) => goal.status === "active").sort((a, b) => a.priority - b.priority || a.name.localeCompare(b.name));
  const completed = data.goals.filter((goal) => goal.status === "complete");
  const totalSaved = data.goals.reduce((sum, goal) => sum + goalBalanceCents(goal, data.transactions), 0);
  const totalTarget = activeGoals.reduce((sum, goal) => sum + goal.targetCents, 0);
  const maxPattern = Math.max(1, ...summary.patterns.flatMap((pattern) => [pattern.assumptionMonthlyCents, pattern.actualMonthlyCents]));

  return (
    <>
      <section className="page-header">
        <div>
          <p className="eyebrow">Your financial north star</p>
          <h1>Am I on track?</h1>
          <p className="muted">See how today’s choices shape the goals that matter to you. Figures below are calculated in the app.</p>
        </div>
        <div className="actions">
          <HistorySelect value={historyMonths} onChange={onHistoryMonths} />
          <button className="button secondary" type="button" onClick={() => setShowTransaction(true)}>+ Transaction</button>
          <button className="button" type="button" onClick={() => setShowGoal(true)}>+ New goal</button>
        </div>
      </section>
      <section className="summary-grid">
        <div className="summary-card featured">
          <span className="label">Saved across goals</span>
          <strong>{formatCents(totalSaved)}</strong>
          <div className="summary-footer">
            <span>{totalTarget ? `${progressPercent(totalSaved, totalTarget)}% of ${formatCents(totalTarget)} in active targets` : "No active targets yet"}</span>
            <Badge kind="calculated">Calculated</Badge>
          </div>
        </div>
        <div className="summary-card">
          <span className="label">Monthly surplus</span>
          <strong>{formatCents(summary.monthlySurplusCents)}</strong>
          <p>{summary.insufficientData ? "Needs more history or assumptions." : `Blended from ${summary.dateRange.start} to ${summary.dateRange.end}.`}</p>
        </div>
        <div className="summary-card">
          <span className="label">Forecast confidence</span>
          <strong className={`confidence ${summary.confidence}`}>{confidenceLabel(summary.confidence)}</strong>
          <p>{summary.warning ?? "Assumptions and recent actuals both contributed."}</p>
        </div>
      </section>
      <section className="section-heading">
        <div>
          <p className="eyebrow">Your plan</p>
          <h2>Active goals</h2>
        </div>
        <button className="text-button" type="button" onClick={onOpenCoach}>Plan one with the goal coach →</button>
      </section>
      {activeGoals.length === 0 ? <p className="muted">No active goals yet. Create one yourself, or start with a vague idea in the goal coach.</p> : null}
      <section className="goal-grid" data-testid="goal-list">
        {activeGoals.map((goal) => (
          <GoalCard key={goal.id} goal={goal} data={data} asOf={asOf} historyMonths={historyMonths} onOpen={onOpenGoal} />
        ))}
      </section>
      {completed.length > 0 ? (
        <section className="panel quiet">
          <h2>Completed</h2>
          <ul className="plain-list">
            {completed.map((goal) => (
              <li key={goal.id}><button className="text-button" type="button" onClick={() => onOpenGoal(goal.id)}>{goal.name}</button> <Badge kind="approved">Complete</Badge></li>
            ))}
          </ul>
        </section>
      ) : null}
      <section className="panel">
        <div className="section-heading">
          <h2>Spending compared with assumptions</h2>
          <Badge kind="calculated">Calculated</Badge>
        </div>
        {summary.patterns.length === 0 ? <p className="muted">Add category spending assumptions to see where money is running ahead of or behind the plan.</p> : summary.patterns.map((pattern) => (
          <div key={pattern.category} className="pattern">
            <div className="pattern-top"><strong>{pattern.category}</strong><span>{patternSentence(pattern)}</span></div>
            <div className="bar-row"><span>Assumption</span><div className="bar-track"><span style={{ width: `${(pattern.assumptionMonthlyCents / maxPattern) * 100}%` }} /></div><span>{formatCents(pattern.assumptionMonthlyCents)}</span></div>
            <div className="bar-row"><span>Actual</span><div className={`bar-track ${pattern.kind === "overspending" ? "over" : ""}`}><span style={{ width: `${(pattern.actualMonthlyCents / maxPattern) * 100}%` }} /></div><span>{formatCents(pattern.actualMonthlyCents)}</span></div>
          </div>
        ))}
      </section>
      <section className="coach-card">
        <div>
          <span className="coach-kicker">Demo placeholder</span>
          <h2>Ask the goal coach</h2>
          <p>Describe a vague goal, answer a few questions, and approve a draft before anything is saved. No AI provider is connected.</p>
        </div>
        <button className="button" type="button" onClick={onOpenCoach}>Start with a vague goal</button>
      </section>
      {showGoal ? (
        <Modal title="Create a savings goal" onClose={() => setShowGoal(false)}>
          <p className="muted">This form saves a goal because you are submitting it yourself. It is not a coach draft.</p>
          <GoalForm submitLabel="Save goal" onSubmit={async (input) => { await onCreateGoal(input); setShowGoal(false); }} />
        </Modal>
      ) : null}
      {showTransaction ? (
        <Modal title="Add transaction" onClose={() => setShowTransaction(false)}>
          <TransactionForm goals={data.goals} submitLabel="Save transaction" onSubmit={async (input) => { await onCreateTransaction(input); setShowTransaction(false); }} />
        </Modal>
      ) : null}
    </>
  );
}

function GoalCard({
  goal,
  data,
  asOf,
  historyMonths,
  onOpen,
}: {
  goal: Goal;
  data: AppData;
  asOf: string;
  historyMonths: number;
  onOpen: (id: string) => void;
}) {
  const balance = goalBalanceCents(goal, data.transactions);
  const forecast = forecastGoal({ goal, goals: data.goals, transactions: data.transactions, assumptions: data.assumptions, historyMonths, asOf });
  const progress = progressPercent(balance, goal.targetCents);
  return (
    <article className="goal-card">
      <div className="goal-card-top">
        <span className="goal-icon">◎</span>
        <span className="priority">Priority {goal.priority}</span>
      </div>
      <h3>{goal.name}</h3>
      <p className="muted">{goal.description}</p>
      <div className="badge-row">
        <Badge kind={goal.origin === "approved-coach-draft" ? "approved" : goal.origin === "seed" ? "sample" : "user"}>{originLabel(goal.origin)}</Badge>
        <Badge kind="calculated">{confidenceLabel(forecast.confidence)}</Badge>
      </div>
      <div className="goal-amount"><strong>{formatCents(balance)}</strong><span>of {formatCents(goal.targetCents)}</span></div>
      <div className="progress-track" aria-hidden="true"><span style={{ width: `${Math.min(Math.max(progress, 0), 100)}%` }} /></div>
      <div className="goal-meta"><span>{progress}% of target</span><span>{formatCents(forecast.requiredMonthlyCents)}/mo needed</span></div>
      <div className="goal-bottom">
        <span>{forecast.forecastDate ? `Forecast ${forecast.forecastDate}` : "No forecast date yet"}</span>
        <button className="text-button" type="button" onClick={() => onOpen(goal.id)}>View goal</button>
      </div>
    </article>
  );
}
